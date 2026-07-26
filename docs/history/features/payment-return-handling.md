# Payment Return Handling

**Source:** `ui-payment.md §2` (CustomerPortal section)  
**Status:** ✅ Implemented

When the user is redirected back from the payment flow (Stripe Checkout or MockCheckout), the URL carries `?payment=success` or `?payment=cancelled`. The CustomerPortal consumes these flags exactly once, then strips them from the address bar.

## Implementation

### CustomerPortal.tsx
- `useSearchParams()` reads `?payment` param on mount
- Green success banner or neutral cancellation banner shown for 5 seconds
- `window.history.replaceState()` strips the query param immediately — no duplicate on refresh
- Auto-dismiss after 5 seconds via `setTimeout`
- `refetch()` called on success to refresh balances

### Key Behaviours
| Scenario | Behaviour |
|---|---|
| First arrival with `?payment=success` | Green banner appears, refetch fires, params stripped |
| Manual refresh (F5) on bare `/w/:uuid` | No banner, no stale param |
| Browser back/forward | URL already cleaned by replaceState |
| `?payment=cancelled` return | Info banner, no balance change, params stripped |
