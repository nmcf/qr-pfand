# QR-Pfand — Architecture & Implementation Review

---

## 1. System Architecture

### 1.1 Route Map

All client-side routes are defined in `client/src/App.tsx`:

| Route | Component | Auth Guard | Description |
|---|---|---|---|
| `/staff/login` | `StaffLogin` | None | Email/password JWT login |
| `/staff/vendor` | `VendorTerminal` | `VENDOR | ADMIN` | POS terminal — scan wristband, debit/credit pfand |
| `/staff/operator` | `OperatorTerminal` | `OPERATOR | ADMIN` | Quick pfand-credit buttons for return stations |
| `/staff/admin` | `AdminPanel` | `ADMIN` only | Manage vendors, events, transactions, wristbands |
| `/w/:uuid` | `CustomerPortal` | None (public) | Wristband holder views balance, tops up, requests refund |
| `/payment/mock-checkout` | `MockCheckout` | None (public) | Sandbox Stripe checkout for dev/test |

The `<ProtectedRoute>` wrapper (`client/src/components/ProtectedRoute.tsx`) checks `isAuthenticated` and `user.role` from `AuthContext`. Unauthenticated users are redirected to `/staff/login`; authorized users without the required role also land on login.

Server-side route registration in `server/src/app.ts`:

```ts
app.register(authRoutes, { prefix: '/auth' });
app.register(eventRoutes, { prefix: '/events' });
app.register(wristbandRoutes, { prefix: '/codes' });
app.register(paymentRoutes, { prefix: '/payments' });
app.register(webhookRoutes, { prefix: '/webhooks' });
app.register(vendorRoutes, { prefix: '/vendors' });
```

### 1.2 VendorEvent Join Table & eventId Mirroring

**Schema** (`server/prisma/schema.prisma`):

```prisma
enum VendorStatus {
  ACTIVE
  INACTIVE
  PENDING
}

model User {
  id           String        @id @default(uuid()) @db.Uuid
  email        String        @unique
  name         String
  role         Role
  passwordHash String
  eventId      String?       @db.Uuid          // legacy denormalized column
  status       VendorStatus  @default(ACTIVE)
  events       VendorEvent[]                    // many-to-many join
}

model VendorEvent {
  id       String @id @default(uuid()) @db.Uuid
  vendorId String @db.Uuid
  eventId  String @db.Uuid
  vendor   User   @relation(fields: [vendorId], references: [id])
  event    Event  @relation(fields: [eventId], references: [id])

  @@unique([vendorId, eventId])
}
```

**Why two representations?** The legacy `User.eventId` column stores a single "primary" event for quick JWT claims lookup without a join. The `VendorEvent` join table supports the many-to-many reality — a vendor can work multiple events.

**Mirroring logic** (in `VendorService.updateVendor`, `server/src/modules/vendors/vendors.service.ts`):

```ts
// Inside $transaction:
await tx.vendorEvent.deleteMany({ where: { vendorId } });
if (data.eventIds.length > 0) {
  await tx.vendorEvent.createMany({
    data: data.eventIds.map((eventId) => ({ vendorId, eventId })),
  });
}
await tx.user.update({
  where: { id: vendorId },
  data: { eventId: data.eventIds[0] ?? null },  // first event → legacy column
});
```

Whenever the admin updates a vendor's event assignments, the transaction:
1. Wipes all `VendorEvent` rows for that vendor.
2. Re-creates rows for each selected `eventId`.
3. Sets `User.eventId` to `eventIds[0]` (or `null` if none).

The same mirroring happens at user creation (`POST /auth/users` in `auth.routes.ts`):

```ts
const user = await prisma.user.create({
  data: {
    ...,
    eventId: data.eventId,
    ...(data.role === 'VENDOR' && data.eventId ? {
      events: { create: { eventId: data.eventId } },
    } : {}),
  }
});
```

Only `VENDOR`-role users get a `VendorEvent` row; `OPERATOR` and `ADMIN` users set only the legacy column.

---

## 2. Security & Middleware

### 2.1 requireActiveVendor Guard

**File:** `server/src/lib/vendor-guard.ts`

```ts
export async function requireActiveVendor(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }
  if (request.user.role !== 'VENDOR') {
    return;  // skip check for OPERATOR/ADMIN
  }
  const user = await prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { status: true },
  });
  if (!user || user.status !== 'ACTIVE') {
    return reply.code(403).send({ error: 'VENDOR_NOT_ACTIVE' });
  }
}
```

Key behavior:
- **Skips non-`VENDOR` roles entirely** — `OPERATOR` and `ADMIN` pass through without a DB lookup.
- **Reads DB on every request** — no cached/token-based status. This means an admin can deactivate a vendor and the change applies immediately, even on an already-issued JWT.
- **Returns `403 VENDOR_NOT_ACTIVE`** — a specific error code the client recognises.

### 2.2 Middleware Placement

| Endpoint | File | Middleware Chain |
|---|---|---|
| `POST /codes/:uuid/debit` | `wristbands.routes.ts:33` | `authenticate` → `requireRole('VENDOR', 'ADMIN')` → `requireActiveVendor` |
| `POST /codes/:uuid/credit` | `wristbands.routes.ts:21` | `authenticate` → `requireRole('VENDOR', 'OPERATOR', 'ADMIN')` → `requireActiveVendor` |
| `POST /payments/mock/confirm` | `payments.routes.ts:13` | `authenticate` → `requireRole('VENDOR', 'ADMIN')` → `requireActiveVendor` |

The debit route allows `VENDOR | ADMIN`; the credit route also allows `OPERATOR` so return stations can credit without a vendor login. The public `GET /codes/:uuid` (wristband lookup) has no guard at all.

### 2.3 Client-Side Lockout Chain

**File:** `client/src/api/vendorErrors.ts`

```ts
export function handleVendorApiError(err: unknown, onLockout: () => void): string {
  const msg =
    (err as any)?.response?.data?.error || (err as Error).message || 'UNKNOWN_ERROR';
  if (msg === 'VENDOR_NOT_ACTIVE') {
    onLockout();
    return 'VENDOR_NOT_ACTIVE';
  }
  return msg;
}
```

**Call sites:**

| Component | Function | onLockout callback | Effect |
|---|---|---|---|
| `VendorTerminal` | `handleDebit` | `lockout` → `setLockedOut(true)` | Full-screen overlay, only action is `purgeSession()` |
| `PfandCounter` | `handleConfirm` | `onLockout` (passed from `VendorTerminal` → `lockout`) | Same lockout overlay |

**Lockout overlay** (`VendorTerminal.tsx:136-148`):

```tsx
if (lockedOut) {
  return (
    <div className="staff-terminal">
      <div className="vendor-lockout-overlay">
        <h2>VENDOR ACCOUNT LOCKED</h2>
        <p>Your vendor account is not active.</p>
        <button onClick={purgeSession}>Purge Session / Reset Cache</button>
      </div>
    </div>
  );
}
```

`purgeSession` (from `AuthContext`) clears the JWT token from `localStorage`, which forces the next `<ProtectedRoute>` check to redirect to `/staff/login`. This is a **hard logout** — the only way back is to re-authenticate.

**Error-filtering rules in VendorTerminal:**

```tsx
// Renders when debit amount > wristband balance
{error === 'INSUFFICIENT_FUNDS' && (
  <div className="staff-error-overlay">
    <h2>Insufficient Funds</h2>
    <p>Collect Cash</p>
  </div>
)}

// Renders for all other errors EXCEPT VENDOR_NOT_ACTIVE (which is handled by lockout)
{error && error !== 'INSUFFICIENT_FUNDS' && error !== 'VENDOR_NOT_ACTIVE' && (
  <div className="staff-error-overlay">
    <h2>Error</h2>
    <p>{error}</p>
  </div>
)}
```

---

## 3. Hardware & State Engines

### 3.1 useScannerListener Hook

**File:** `client/src/hooks/useScannerListener.ts`

This hook detects USB/Bluetooth HID barcode scanners by their characteristic high-speed keyboard emulation.

#### Timing Constants

```ts
const SCANNER_CHAR_GAP    = 40;    // max ms between scanner keystrokes
const SCANNER_FLUSH_TIMEOUT = 1000; // clear buffer if scanner pauses
```

- **40ms burst window:** Characters arriving within 40ms of each other are considered part of a scanner burst. Budget HID scanners emit chars at 15-35ms intervals.
- **100ms human-typing auto-flush:** If the gap between successive printable keystrokes exceeds 100ms, the accumulated buffer is discarded immediately. This prevents partial human input from matching a UUID.

#### Core Algorithm

```ts
const handleKeyDown = (e: KeyboardEvent) => {
  // 1. Focus isolation — ignore keystrokes inside text inputs
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

  // 2. Enter key — flush and dispatch
  if (e.key === 'Enter') {
    e.preventDefault();

    const full = bufferRef.current;
    bufferRef.current = '';
    lastCharTimeRef.current = 0;
    clearTimeout(charTimerRef.current);
    clearTimeout(flushTimerRef.current);

    const cleaned = full.replace(/[^0-9a-f-]/gi, '');
    if (uuidRegex.test(cleaned)) {
      onScanRef.current(cleaned.toLowerCase());
    }
    return;
  }

  // 3. Single character
  if (e.key.length === 1) {
    e.preventDefault();

    const now = Date.now();

    // Human-typing flush: gap > 100ms → discard buffer
    if (lastCharTimeRef.current > 0 && now - lastCharTimeRef.current > 100) {
      bufferRef.current = '';
    }
    lastCharTimeRef.current = now;

    bufferRef.current += e.key;

    // Reset the 1-second flush timer
    clearTimeout(flushTimerRef.current);
    flushTimerRef.current = setTimeout(() => {
      bufferRef.current = '';
      lastCharTimeRef.current = 0;
    }, SCANNER_FLUSH_TIMEOUT);
  }
};
```

#### Key Design Points

| Rule | Rationale |
|---|---|
| `e.preventDefault()` on all captured keys | Prevents scanner output leaking into focused elements or triggering browser shortcuts |
| `e.target instanceof HTMLInputElement ... return` | Manual UUID input field is not interfered with |
| `100ms human-typing isolation` | If key gap > 100ms, treat as human typing, flush buffer |
| `1s aggregate timeout` | Full UUID arrives in <1s from a scanner; reset if scanner pauses |
| Trailing `Enter` required | Never fire on partial input — only on carriage return |
| `replace(/[^0-9a-f-]/gi, '')` | Strip non-hex/dash chars before regex test |
| `onScanRef` pattern | Ref always holds the latest `handleScan` callback from VendorTerminal, avoiding stale closures |

### 3.2 VendorTerminal State Machine

**File:** `client/src/components/VendorTerminal.tsx`

#### States

```
idle → actionSelect → debit → idle
                    → credit → idle
```

| State | Renders | User Action |
|---|---|---|
| `idle` | `<Scanner>` (camera) + Manual UUID input | Scan QR code, type UUID, or click Apply |
| `actionSelect` | `<ActionSelector>` overlay (Debit / Credit / Cancel) | Choose Sale or Return |
| `debit` | Numpad + amount + Charge button | Enter amount, confirm debit |
| `credit` | `<PfandCounter>` counter | Adjust quantity, confirm credit |

#### State Transition Details

**Camera scan / manual submit → `handleScan`:**

```ts
const handleScan = useCallback(async (uuid: string) => {
  const cleaned = uuid.trim().toLowerCase();
  if (!uuidRegex.test(cleaned)) return;

  setWristbandUuid(cleaned);
  setError(null);
  setSuccess(null);
  setAmount('');

  try {
    const data = await fetchWristband(cleaned);
    setWristbandData(data);
    setState('actionSelect');           // success → action selector
  } catch {
    const msg = 'Wristband not found. Check the UUID and try again.';
    setError(msg);
    setTimeout(() => setError(prev => prev === msg ? null : prev), 3000);  // auto-dismiss
    // state stays 'idle' — camera keeps running
  }
}, []);
```

- On fetch success: transition to `actionSelect`, pass wristband data.
- On fetch failure: show error with 3-second auto-dismiss, **keep camera running**.
- `useCallback([], [])` ensures stable reference so Scanner's `useEffect` doesn't restart the camera on every render.

**Debit flow (`handleDebit`):**

```ts
const handleDebit = async () => {
  if (!wristbandUuid || !amount || !token) return;
  const parsed = parseFloat(amount);
  if (isNaN(parsed) || parsed <= 0) return;

  setLoading(true);
  setError(null);
  setSuccess(null);

  try {
    await debitWristband(wristbandUuid, parsed, token);
    setSuccess(`Charged €${parsed.toFixed(2)}`);
    setAmount('');
    setTimeout(() => {
      setSuccess(null);
      setWristbandUuid(null);
      setWristbandData(null);
      setState('idle');                // auto-return to idle after 2s
    }, 2000);
  } catch (err: any) {
    const msg = handleVendorApiError(err, lockout);
    if (msg === 'INSUFFICIENT_FUNDS') {
      setError('INSUFFICIENT_FUNDS');
    } else if (msg !== 'VENDOR_NOT_ACTIVE') {
      setError(msg);
    }
  } finally {
    setLoading(false);
  }
};
```

**Credit success (`handleCreditSuccess`):**

```ts
const handleCreditSuccess = () => {
  setSuccess('Pfand credited successfully');
  setTimeout(() => {
    setSuccess(null);
    setWristbandUuid(null);
    setWristbandData(null);
    setState('idle');
  }, 2000);
};
```

### 3.3 PfandCounter Double-Submit Safety

**File:** `client/src/components/PfandCounter.tsx`

#### Guards

```ts
const handleConfirm = async () => {
  if (quantity === 0 || isSubmitting || !token) return;
  setIsSubmitting(true);
  // ...
};
```

| Guard | Prevents |
|---|---|
| `quantity === 0` | Confirm with zero items — button is also `disabled` via `!canSubmit` |
| `isSubmitting` | Double-submit while request is in-flight |
| `!token` | Unauthenticated state (shouldn't happen behind ProtectedRoute) |

The Confirm button states:

```tsx
<button disabled={!canSubmit} onClick={handleConfirm}>
  {isSubmitting ? (
    <span>⏳ Processing…</span>
  ) : (
    <span>✅ Confirm & Credit Wristband</span>
  )}
</button>
```

Where `canSubmit = quantity > 0 && !isSubmitting`. The button is `disabled` when quantity is 0 or when submitting, and `[+]`/`[−]` buttons are also disabled during submit:

```ts
const canIncrement = quantity < MAX_ITEMS && !isSubmitting;
const canDecrement = quantity > 0 && !isSubmitting;
```

#### Long-Press Acceleration

- **500ms initial delay** before repeat starts.
- **150ms repeat interval** after the initial delay.
- Uses `onMouseDown`/`onMouseUp`/`onMouseLeave` for desktop and `onTouchStart`/`onTouchEnd` for mobile.
- `stopLongPress()` is called on both `mouseup` and `mouseleave` to prevent runaway intervals.

```ts
const startLongPress = (fn: () => void, canContinue: () => boolean) => {
  if (!canContinue()) return;
  fn();  // immediately fire once
  const delayTimer = setTimeout(() => {
    repeatTimerRef.current = setInterval(() => {
      if (!canContinue()) { stopLongPress(); return; }
      fn();
    }, REPEAT_INTERVAL);
  }, LONG_PRESS_DELAY);
  repeatTimerRef.current = delayTimer as any;
};

const stopLongPress = () => {
  if (repeatTimerRef.current) {
    clearInterval(repeatTimerRef.current);
    repeatTimerRef.current = null;
  }
};
```

---

## 4. Local LAN Development Environment

### 4.1 Vite HTTPS Configuration

**File:** `client/vite.config.ts`

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    basicSsl(),
    VitePWA({ ... }),
  ],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
```

**Why this is needed:** The browser's `getUserMedia` API (used by `html5-qrcode` for camera access) requires a **Secure Context**. `localhost` is treated as secure by the W3C spec, but `192.168.x.x` (the LAN IP when testing on mobile) is **not**. Without HTTPS, `html5-qrcode` throws `"Camera streaming not supported by the browser"` — a wrapped `DOMException` from the denied `getUserMedia` call.

**How it works:**

| Element | Role |
|---|---|
| `@vitejs/plugin-basic-ssl@1.2.0` | Auto-generates a self-signed certificate at dev server startup |
| `basicSsl()` | Injects the HTTPS server in Vite's dev server |
| `host: true` | Binds to `0.0.0.0`, making the server reachable on the LAN |
| `port: 5173` | Explicit port (default for Vite) |

**Launch target:**

```
https://localhost:5173     (laptop browser)
https://192.168.x.x:5173   (mobile browser on same LAN)
```

**Self-signed certificate warning:** Browsers show a "Not Secure" warning for self-signed certs. On mobile, navigate to `https://192.168.x.x:5173`, click **Advanced → Proceed to site** (or the Brave equivalent) to access the page.

### 4.2 API Proxy

The Vite proxy rewrites `/api/*` → `http://localhost:3000/*` (the Fastify backend), stripping the `/api` prefix:

```
Browser → https://localhost:5173/api/codes/:uuid
       ↓ (proxy rewrite)
       →  http://localhost:3000/codes/:uuid
```

The backend does **not** need HTTPS because it only listens on `localhost` (not exposed to the LAN directly). All mobile traffic goes through the Vite HTTPS server.

---

## 5. Camera Error Handling

**File:** `client/src/components/Scanner.tsx`

`html5-qrcode` v2.3.8 wraps `getUserMedia` errors into its own messages. The error categorisation:

```ts
scanner.start(...)
  .then(() => setCameraStatus('active'))
  .catch((err: any) => {
    const name = err?.name ?? '';
    const msg  = err?.message ?? String(err ?? '');

    if (name === 'NotAllowedError')
      // Permission denied (user denied prompt)
    else if (name === 'NotFoundError')
      // No camera hardware
    else if (name === 'NotReadableError')
      // Camera busy (another app using it)
    else if (name === 'SecurityError' || msg matches /not supported|secure|HTTP|http|insecure/)
      // Insecure context (HTTP) — the library wraps this as 'not supported'
    else
      // Fallback — show the raw message
  })
```

On HTTPS (local or LAN), `NotReadableError` or `NotFoundError` are the likely errors for real device issues. On plain HTTP, the `SecurityError`/message check catches the wrapped error and shows "Camera unavailable over HTTP."

---

## 6. Summary of Key Files

| File | Purpose |
|---|---|
| `client/src/App.tsx` | Route definitions, auth wrappers |
| `client/src/components/ProtectedRoute.tsx` | Role-based route guard |
| `client/src/components/VendorTerminal.tsx` | POS state machine (idle → action → debit/credit) |
| `client/src/components/Scanner.tsx` | Camera QR decoder with error handling |
| `client/src/components/ActionSelector.tsx` | Post-scan debit/credit choice overlay |
| `client/src/components/PfandCounter.tsx` | Quantity counter with long-press and double-submit protection |
| `client/src/hooks/useScannerListener.ts` | HID barcode scanner keyboard hook |
| `client/src/api/vendorErrors.ts` | Shared 403 VENDOR_NOT_ACTIVE → lockout chain |
| `client/src/api/wristbands.ts` | API client for wristband CRUD + debit/credit |
| `client/vite.config.ts` | HTTPS via basic-ssl, LAN host, API proxy |
| `server/src/app.ts` | Fastify app bootstrap, route registration |
| `server/src/lib/vendor-guard.ts` | requireActiveVendor middleware |
| `server/src/modules/wristbands/wristbands.routes.ts` | Debit/credit/topup/refund endpoints |
| `server/src/modules/auth/auth.routes.ts` | Login, user creation with VendorEvent |
| `server/src/modules/vendors/vendors.service.ts` | Vendor listing, update with eventId mirroring |
| `server/prisma/schema.prisma` | VendorStatus, VendorEvent join table |
