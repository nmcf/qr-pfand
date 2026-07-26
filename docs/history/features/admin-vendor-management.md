# Admin — Vendor Management

**Source:** `ui-admin.md §4`  
**Status:** ✅ Implemented

Upgraded vendor management: filterable master list with per-row "Manage" drill-down, dedicated detail panel for editing status and event mappings (many-to-many), and inline paginated transaction ledger.

## Backend

### Schema (Prisma migration)
- `VendorStatus` enum: `ACTIVE`, `PENDING`, `INACTIVE`
- `User.status` column (default `ACTIVE`)
- `VendorEvent` join table (`vendorId` + `eventId` composite PK)

### Routes (`vendors.routes.ts`, prefix `/api/vendors`)
- `GET /` — list vendors, optional `eventId` filter
- `GET /:vendorId` — single vendor detail
- `PATCH /:vendorId` — update status + event assignments
- `GET /:vendorId/transactions` — paginated vendor-scoped transaction ledger

### Service (`vendors.service.ts`)
- `listVendors()`, `getVendor()`, `updateVendor()`, `getVendorTransactions()`
- `updateVendor` uses a transaction: rebuilds `VendorEvent` join table, mirrors first event ID into legacy `User.eventId` column

### Runtime Guard (`vendor-guard.ts`)
- `requireActiveVendor(userId)` — called on debit, credit, topup routes
- Returns `403 VENDOR_NOT_ACTIVE` if vendor status is not `ACTIVE`

## Frontend

### API (`vendors.ts`)
- `fetchVendors()`, `fetchVendor()`, `updateVendor()`, `fetchVendorTransactions()`
- Types: `VendorRow`, `VendorDetail`, `VendorTransactionRow`, `PaginatedVendorTransactions`

### Components
- `VendorDetail.tsx` — split-panel: left 1/3 (profile, status dropdown, event checkbox grid), right 2/3 (transaction ledger)
- `VendorTransactionLedger.tsx` — paginated table with Event Name column + dual-state debounce
- `AdminPanel.tsx` — event filter dropdown, Manage button, selected vendor drill-down

### Vendor List Layout

```
┌─────────────────────────────────────────────────┐
│  Vendors (12)                    [+ New Vendor] │
├─────────────────────────────────────────────────┤
│  Filter by Event: [All events ▾]                │
├─────────────────────────────────────────────────┤
│  Name     Email        Status    Events    [M]  │
│  Bob's…   bob@…        ACTIVE    Summer     M   │
│  Alice…   alice@…      PENDING   Spring     M   │
│  …                                             │
├─────────────────────────────────────────────────┤
│  « prev  1 2 3  next »                         │
└─────────────────────────────────────────────────┘
```

### Create Vendor Flow

The "Create Vendor" form is hidden by default. Clicking "+ New Vendor" reveals it as a card below the vendor table. A "Cancel" button in the form header dismisses it without creating.

1. **State**: `showCreateVendor: boolean` (default `false`)
2. **Button**: "+ New Vendor" in the vendors header row
3. **Form**: Conditionally rendered (`{showCreateVendor && (...)}`) with Name, Email, Password, Assigned Event fields
4. **Cancel**: Resets `showCreateVendor` to `false`, clears error/success messages
5. **On success**: Calls `setShowCreateVendor(false)`, refreshes vendor list
6. **Error/success banners**: Only rendered when `showCreateVendor` is `true`

## Key Decisions

- Vendors tab is system-level (visible when no event is selected)
- Backward-compatible: legacy `User.eventId` column is mirrored from the first `VendorEvent` entry
- `VENDOR_NOT_ACTIVE` triggers lockout overlay on vendor terminals (see vendor-lockout.md)
- Admin routes bypass the vendor guard — admins can always manage vendors
