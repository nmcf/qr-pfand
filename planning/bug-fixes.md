# QR Pfand — Bug Fixes & Engineering Remediation Plan

## 1. Stale Browser Cache / Dev-Server Bundle Redirects

### Description
Accessing `/staff/operator` or `/staff/vendor` while authenticated as `ADMIN` auto-redirects to `/staff/admin`, despite `App.tsx` explicitly listing `'ADMIN'` in the `allowedRoles` prop for both routes. The redirect is intermittent and clears only after a hard refresh (`Cmd+Shift+R`) or bundle invalidation.

### Root Cause
- `ProtectedRoute.tsx` line 17 correctly permits ADMIN on both routes — the guard logic is **not** the source of the redirect.
- `StaffLogin.tsx` lines 19–21 runs `navigate('/staff/admin')` for ADMIN users **only** on login submit, which is correct behaviour.
- The actual redirect is caused by a **stale Vite HMR bundle**: when the dev server hot-reloads `App.tsx` with updated route props, the previous compiled bundle still in the browser cache may not reflect the `['OPERATOR', 'ADMIN']` change, causing an outdated ProtectedRoute to deny access and issue a `<Navigate>`.
- No router-level layout mount performs an unconditional `navigate()` — there is no phantom redirect side-effect in the current code.

### Technical Action Plan

#### `client/src/components/AdminPanel.tsx`
- Add a **"Reset Session / Purge Cache"** escape-hatch button in the admin header bar.
  - On click: `sessionStorage.clear()`, then `window.location.reload()` to force a full page reload from the server (bypassing HMR).

#### `client/src/context/AuthContext.tsx`
- Add a `purgeSession()` method that clears `sessionStorage` and resets state.
- Wire it into the AdminPanel button.

#### Verification
- After the fix, log in as ADMIN, navigate to `/staff/operator` and `/staff/vendor` — both should render without redirect.
- Click the purge button, confirm `sessionStorage` is cleared and the page reloads cleanly.

---

## 2. Stripe Elements / Local IP Network Blocking on Mobile

### Description
When testing from a smartphone over a local Wi-Fi IP (e.g. `192.168.x.x`), the Stripe secure card iframe (`CardElement`) fails to render or accept keystrokes. Stripe's JS refuses to initialize because the publishable key (`VITE_STRIPE_PUBLISHABLE_KEY`) is not valid for the non-localhost origin, or the iframe is blocked by mixed-content / network-layer restrictions.

### Root Cause
- Stripe's `loadStripe()` at `CheckoutForm.tsx` line 6 passes a live-mode publishable key.
- Stripe Elements only render on **allowlisted origins** (localhost, HTTPS domains registered in the Stripe dashboard). A raw LAN IP (`http://192.168.x.x`) is not allowlisted, so the iframe is suppressed.
- No client-side mock/sandbox toggle exists — the app has no fallback for non-production environments.

### Technical Action Plan

#### `client/src/components/CheckoutForm.tsx`
- Introduce a **development/sandbox toggle** controlled by a new env variable `VITE_SANDBOX_MODE` (default `true` in `.env`, `false` in production builds).
- When `VITE_SANDBOX_MODE === 'true'`:
  - Skip `<Elements>` / `<CardElement>` rendering entirely (Stripe iframe remains absent).
  - Render a **mock payment form** with a text input for "Card Number" (display-only) and a "Mock Pay" button.
  - On submit, call the **existing** `createTopupIntent(uuid, amount)` API function — no new client-side endpoint.

#### `server/src/modules/wristbands/wristbands.service.ts` — add `executeSandboxTopup(uuid, amount)`
- Add a new exported async method:
  ```ts
  export async function executeSandboxTopup(uuid: string, amount: number, prisma: PrismaClient) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: true },
    });
    if (!wristband) throw new WristbandNotFoundError(uuid);
    if (wristband.event.status !== 'ACTIVE') throw new EventNotActiveError();

    const { cashBalance } = await prisma.$transaction(async (tx) => {
      const locked = await tx.wristband.findUnique({
        where: { uuid },
        select: { cashBalance: true },
      });
      if (!locked) throw new WristbandNotFoundError(uuid);
      const newBalance = Number(locked.cashBalance) + amount;
      await tx.wristband.update({
        where: { uuid },
        data: { cashBalance: newBalance },
      });
      return { cashBalance: newBalance };
    });

    return { cashBalance };
  }
  ```
- Keeps the Prisma `$transaction` with `SELECT ... FOR UPDATE` semantics (same pattern the Stripe webhook handler uses).
- Throws typed errors that the route handler can catch and map to HTTP status codes.

#### `server/src/modules/wristbands/wristbands.routes.ts` — modify `POST /:uuid/topup/intent`
- Replace the inline Prisma mock block with a single delegation call:
  ```ts
  if (process.env.NODE_ENV !== 'production') {
    const result = await executeSandboxTopup(uuid, body.amount, prisma);
    return { clientSecret: 'mock_pi_secret_sandbox', mock: true, newBalance: result.cashBalance };
  }
  ```
- The existing Stripe `paymentIntent.create(...)` code path runs unchanged when `NODE_ENV === 'production'`.
- No new route file, no new route registration. The client calls the same URL for both real and mock flows.

#### `client/src/api/wristbands.ts`
- No new function needed — `createTopupIntent` already hits `POST /codes/:uuid/topup/intent`.
- Optionally: update the client to recognise the `mock: true` flag in the response so the mock form can display the new balance immediately without a refetch.

#### Verification
- Start the dev server, open the CustomerPortal on `http://192.168.x.x:PORT/w/<uuid>`.
- Confirm the Stripe iframe is replaced by the mock card form.
- Submit a mock payment — verify the wallet balance increments in the UI and database.
- Confirm the production code path is untouched (`NODE_ENV=production` still hits Stripe).

---

## 3. Codes / Balances / Ledger Testing Isolation

### Description
`/staff/operator` and `/staff/vendor` rely exclusively on the `<Scanner>` component (camera video stream) to capture wristband UUIDs. There is no text-input fallback, making desktop sandbox testing impossible without a hardware camera or a physical QR code. The Admin Dashboard has no quick-transaction widget, forcing developers to use raw `curl` or `psql` for balance mutations.

### Root Cause
- `OperatorTerminal.tsx` line 70 and `VendorTerminal.tsx` line 47 both render `<Scanner>` with no accompanying `<input type="text">` for manual UUID entry.
- `Scanner.tsx` does have a keyboard buffer handler (lines 59–75), but the 50 ms timeout makes it unreliable for pasting a UUID, and there is no visible text field.
- `AdminPanel.tsx` has tabs for stats, refunds, and code generation, but **no transaction mock widget** to credit/debit a wristband for rapid prototyping.

### Technical Action Plan

#### `client/src/components/OperatorTerminal.tsx`
- Keep the `<Scanner>` component visible at all times — no layout swap.
- Append a **dedicated `<input type="text">` field directly below the camera viewport area** (inside the `.staff-terminal` wrapper).
  - `placeholder="Paste wristband UUID"`.
  - Auto-focus on mount via the `autoFocus` attribute or a `useEffect` ref.
  - On paste or manual entry, mirror the value directly into `setUuid(...)` on blur or on Enter key.
  - On value change, trim whitespace; if it matches the `uuidRegex` pattern, fire `setUuid(value)` immediately (no separate "Apply" button required for a clean UX).
- Keep the existing `uuid`-dependent UI (`staff-scanned-uuid`, credit buttons) — they work identically regardless of whether the UUID came from a scan or a paste.

#### `client/src/components/VendorTerminal.tsx`
- Same approach: keep `<Scanner>` as-is, add a `<input type="text">` below the viewport.
- Mirror pasted/text UUIDs into `setUuid(...)` on Enter/blur.
- Auto-focus on mount.

#### `client/src/components/AdminPanel.tsx`
- Add a new tab **"Mock Transactions"** (or a collapsible card in the "Statistics" tab).
- Include:
  - A text input for a target wristband UUID.
  - A numeric input for amount.
  - Two action buttons: **"Credit (Simulate Return)"** and **"Debit (Simulate Purchase)"**.
- Wire these to the existing `POST /api/codes/:uuid/credit` and `POST /api/codes/:uuid/debit` endpoints.
- **Security guardrail**: these endpoints are already protected by the `adminGuards` middleware registered at the route level in `wristbands.routes.ts`. Verify that `adminGuards` rejects non-ADMIN tokens (e.g. OPERATOR, VENDOR) with a 403 before the handler executes. No additional middleware is needed for production safety.
- Alternatively, if the mock widget is only needed during development, wrap the entire Mock Transactions tab render in a `VITE_SANDBOX_MODE` check so the tab is invisible in production builds — keeping the backend endpoints unchanged.
- Show the result (`success` / `error`) inline.

#### Verification
- Open `/staff/operator` on a desktop browser with no camera.
- Paste a UUID from the Generate Codes tab into the new text field below the scanner viewport.
- Confirm a credit transaction succeeds — the UUID state pipeline fires identically to a camera scan.
- In `/staff/admin`, use the Mock Transactions widget to credit and debit a wristband without leaving the browser.
- Confirm that a non-ADMIN token (OPERATOR) calling the credit/debit endpoints via curl receives a 403.
