# Vendor Lockout / Operational Protection

**Source:** `ui-vendor.md §4`  
**Status:** ✅ Implemented

When the backend returns `403 VENDOR_NOT_ACTIVE` (from `requireActiveVendor` guard), the frontend immediately locks the vendor session and displays a terminal warning that cannot be dismissed via normal UI interactions.

## Implementation

### Error Helper (`vendorErrors.ts`)
```ts
handleVendorApiError(err, onLockout): string
```
- Intercepts `VENDOR_NOT_ACTIVE` → calls `onLockout()`, returns the error code
- Also handles `FEATURE_DISABLED` (returns descriptive message, no lockout)

### Lockout Overlay (`VendorTerminal.tsx`)
- `lockedOut: boolean` state — when `true`, renders only the lockout overlay
- Hides all content: scanner, nav, panels
- Message: "Your vendor account is not active. Please contact an administrator."
- Only actionable button: "Purge Session / Reset Cache" which calls `purgeSession()`

### Guards
- `requireActiveVendor(userId)` in `vendor-guard.ts` checks `User.status !== 'ACTIVE'`
- Applied on: debit, credit, topup routes
- Admin routes bypass the guard

## Key Decisions
- Lockout is component state (resets on full page reload) — no persistence across navigation
- `VENDOR_NOT_ACTIVE` is a hard lockout (403), not a soft error
- `FEATURE_DISABLED` is a soft error (400) — vendor can continue working on other events
