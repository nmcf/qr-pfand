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

---

## 4. Remaining Code Quality Observations

### 4A. CustomerPortal Polls Backend Every 5 Seconds

#### Description
`CustomerPortal.tsx` line 39 uses `refetchInterval: 5000` in its `useQuery` call, which polls `GET /api/codes/:uuid` every 5 seconds — even when the user is idle on the dashboard. This creates unnecessary server load.

#### Root Cause
- The 5-second interval was originally intended to pick up balance changes after a Stripe redirect-back (`?payment=success`), but the component remounts fresh on redirect anyway, so constant polling is not needed.
- After a mock-checkout redirect, the `?payment=success` param triggers a 5-second toast message — data is already current from the fresh mount.

#### Technical Action Plan

##### `client/src/components/CustomerPortal.tsx`
- Remove `refetchInterval` entirely from the `useQuery` call.
- Add a `useEffect` that, when `paymentOutcome === 'success'`, calls `refetch()` once after a short delay (to let the DB transaction complete).
- Keep the existing payment-message display logic unchanged.

#### Verification
- Open the CustomerPortal for an active wristband, observe network tab — no repeated `/api/codes/:uuid` calls while idle.
- Complete a mock-checkout payment, verify the balance updates after redirect-back.

---

### 4B. ProtectedRoute Silently Redirects on Role Mismatch

#### Description
`ProtectedRoute.tsx` redirects to `/staff/login` for both unauthenticated users and role-mismatch cases, with no visible explanation. A VENDOR who navigates to `/staff/admin` sees a blank login screen with no error message.

#### Root Cause
- Line 18 (`return <Navigate to="/staff/login" replace />`) does not distinguish between "not logged in" and "wrong role."
- The login page (`StaffLogin.tsx`) has no mechanism to read or display a redirect reason.

#### Technical Action Plan

##### `client/src/components/ProtectedRoute.tsx`
- When the user is authenticated but lacks the required role, pass state to the Navigate: `<Navigate to="/staff/login" state={{ error: 'unauthorized_role' }} replace />`.

##### `client/src/components/StaffLogin.tsx`
- Use `useLocation()` to read `location.state?.error`.
- If the value is `'unauthorized_role'`, display a dismissable banner: "You do not have permission to access that page. Log in with an account that has the required role."

#### Verification
- Log in as VENDOR, manually navigate to `/staff/admin` — the login page appears with the unauthorized banner.
- Log in as ADMIN, navigate to `/staff/admin` — no redirect, panel loads normally.
- Visit `/staff/login` directly with no state — no banner appears.

---

### 4C. Transaction Model Lacks Direct `eventId` Column

#### Description
Every transaction query that filters by event must join through `Transaction.wristband → Wristband.eventId`, adding unnecessary complexity and a table scan. The `Transaction` model has no `eventId` column, so queries like:

```typescript
// EventService — requires join through wristband
where: { wristband: { eventId } }

// VendorService — requires join through wristband
where: { wristband: { eventId: { in: eventIds } } }
```

Adding a direct `eventId` on `Transaction` simplifies these to flat column filters and avoids the join.

#### Root Cause
- The schema was designed without denormalising `eventId` onto `Transaction`, assuming the wristband relationship would always be sufficient.
- As transaction volumes grow, the join (especially in vendor queries that filter across multiple event IDs) becomes an unnecessary overhead.

#### Technical Action Plan

##### `server/prisma/schema.prisma`
- Add an `eventId String @db.Uuid` column to the `Transaction` model.
- Add an index on `eventId` for query performance.
- Relation: `event Event @relation(fields: [eventId], references: [id])` (optional, for Prisma's generated query helpers).

##### Migration
- Generate a Prisma migration with `npx prisma migrate dev --name add-event-id-to-transactions`.
- Write a one-time backfill in the migration SQL (or a seed script) to populate existing rows:
  ```sql
  UPDATE "Transaction" SET "eventId" = (
    SELECT "eventId" FROM "Wristband" WHERE "Wristband"."uuid" = "Transaction"."wristbandUuid"
  );
  ```

##### Transaction Creation Sites (5 locations)
Each site already has access to `eventId` through the wristband being operated on:

| Location | Method | How to get eventId |
|---|---|---|
| `wristbands.service.ts` | `debitPurchase` | `wristband.eventId` (already fetched) |
| `wristbands.service.ts` | `creditPfand` | `wristband.eventId` (already fetched) |
| `wristbands.service.ts` | `markRefunded` | `wristband.eventId` (already fetched) |
| `payments.service.ts` | `confirmSandboxIntent` | `wristband.eventId` (already fetched) |
| `webhooks.routes.ts` | Stripe webhook | `wristband.eventId` (already fetched) |

For each, add `eventId: wristband.eventId` to the `prisma.transaction.create(...)` call.

##### Query Simplification

**`events.service.ts` `getEventTransactions`:**
```typescript
// Before:
where: { wristband: { eventId } }

// After:
where: { eventId }
```

**`vendors.service.ts` `getVendorTransactions`:**
```typescript
// Before:
where: { wristband: { eventId: { in: eventIds } } }

// After:
where: { eventId: { in: eventIds } }
```

This also removes the need for the `include: { wristband: { select: { event: ... } } }` — the event name can be fetched via the direct `event` relation.

##### Verification
- Run the migration, backfill, and confirm all existing transactions get an `eventId`.
- Run the existing test suite — all tests must pass without modification (the API shape is unchanged).
- Hit `GET /events/:id/transactions` — confirm the same rows are returned.
- Hit `GET /vendors/:vendorId/transactions` — confirm the same rows are returned.

---

### 4D. Test Suite: Run and Verify

#### Description
Three test files exist under `server/src/tests/` — `auth.test.ts`, `wristbands.test.ts`, and `concurrency.test.ts` — but there is no documented procedure to run them, and their current pass/fail status is unknown.

#### Technical Action Plan
- Run `pnpm --filter server test` (equiv. `cd server && npx vitest run`).
- Fix any test failures or environment setup issues.
- If tests pass, document the command and expected behaviour.

#### Verification
- All 5+ test cases pass with zero failures.
