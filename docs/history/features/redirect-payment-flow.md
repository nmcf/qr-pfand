# Redirect Payment Flow

**Source:** `ui-payment.md §1-3`  
**Status:** ✅ Implemented

Replace the inline Stripe/mock card form in `CheckoutForm.tsx` with a pure amount-capture form that redirects to a dedicated payment page (mock checkout sandbox or Stripe Checkout production).

## Frontend

### CheckoutForm.tsx (rewritten)
- Stripped all card fields, masks, processing overlay, Stripe imports
- Pure amount input + submit → `POST /codes/:uuid/topup/intent` → receives `{ url }` → `window.location.href = url`
- Props: `uuid`, `onSuccess`, `onCancel`

### MockCheckout.tsx (new)
- Route: `/payment/mock-checkout`
- Reads `intentId`, `amount`, `returnUrl` from query params
- Full card form (Name, Card Number, Expiry, CVC) with format masks
- Processing overlay on submit
- On success: redirects back to `/w/:uuid?payment=success`
- Edge cases: missing params (error state), expired intent (error message), double-submit guard

### App.tsx
- Route added: `<Route path="/payment/mock-checkout" element={<MockCheckout />} />`

## Backend

### Wristband routes (`/codes/:uuid/topup/intent`)
- Sandbox mode: creates in-memory intent, returns internal redirect URL (`/payment/mock-checkout?intentId=...`)
- Production: creates Stripe Checkout Session, returns `session.url`
- Rate-limited: 5 requests/minute

### Payments service (new: `payments.service.ts`)
- In-memory `Map<string, SandboxIntent>` — no database needed
- `createSandboxIntent(uuid, amount)` — generates `sandbox_intent_${timestamp}_${counter}`
- `confirmSandboxIntent(id)` — validates, executes topup in transaction, returns new balance
- `getSandboxIntent(id)` — accessor for guard lookups
- TTL: 30 minutes (expired intents are cleaned on access)

### Payments routes (new: `payments.routes.ts`)
- `POST /payments/mock/confirm` — auth-guarded, calls `confirmSandboxIntent`

## Key Decisions

- Full-page redirect (not SPA navigation) — Stripe Checkout requires a real browser navigation
- Client no longer needs Stripe JS SDK — `@stripe/react-stripe-js` and `@stripe/stripe-js` removed from client deps
- Sandbox intents are in-memory only — no schema migration needed for the mock flow
- Backend returns `{ url }` consistently for both sandbox and production paths
