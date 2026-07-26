# Per-Event Feature Flags

**Source:** `ui-payment.md §4`  
**Status:** ✅ Implemented

Two per-event boolean flags — `featuresPaymentsEnabled` and `featuresTopUpEnabled` — that let an Administrator transform any event into a pure deposit-return utility.

## Layers

### Schema (`schema.prisma`)
- `Event.featuresPaymentsEnabled Boolean @default(true)`
- `Event.featuresTopUpEnabled Boolean @default(true)`
- No backfill needed (default `true` matches existing behaviour)

### Admin API
- `PATCH /events/:id` accepts `UpdateEventSchema` with optional boolean fields
- `EventService.updateEvent()` — simple Prisma update
- `listAllEvents()` returns flag fields in response
- `getEventSummary()` includes flags automatically (full Prisma event object)

### Admin UI (`AdminPanel.tsx`)
- Two checkbox toggles in event header card (after status selector)
- `updateEventFeatures()` API function in `events.ts`
- Toggle fires `PATCH /events/:id` and reloads event list

### Backend Guards
- `POST /codes/:uuid/debit` — checks `event.featuresPaymentsEnabled` → `400 FEATURE_DISABLED`
- `POST /codes/:uuid/topup/intent` — checks `event.featuresTopUpEnabled` → `400 FEATURE_DISABLED`
- `POST /payments/mock/confirm` — checks `event.featuresTopUpEnabled` via `intent.wristbandUuid` → `400 FEATURE_DISABLED`
- `POST /codes/:uuid/credit` — no guard (always allowed)

### Customer Portal (`CustomerPortal.tsx`)
- Cash balance card hidden when `featuresTopUpEnabled === false`
- Top-up button and `<CheckoutForm>` hidden (hard unmount, not CSS)
- Transaction ledger filters out `TOPUP`/`CASH_DEBIT` entries
- Pfand balance + QR code always visible

### Vendor Terminal (`VendorTerminal.tsx`)
- `handleScan` auto-skips to `credit` state when `featuresPaymentsEnabled === false`
- ActionSelector renders without debit button when payments are disabled
- When both flags are `false`, ActionSelector is skipped entirely (direct to credit)

### Error Handling (`vendorErrors.ts`)
- `FEATURE_DISABLED` recognised and returns descriptive message (no lockout)
