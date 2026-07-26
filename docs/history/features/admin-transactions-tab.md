# Admin — Transactions Tab

**Source:** `ui-admin.md §1`  
**Status:** ✅ Implemented

Paginated, filterable master ledger of every financial movement across an event. Each row exposes the payment gateway reference (Stripe Session ID, PaymentIntent ID, or Sandbox Intent ID) for downstream matching and refunds.

## Backend

- **Schema:** `Transaction.paymentReference` (renamed from `stripePaymentIntentId`)
- **Route:** `GET /events/:id/transactions` with page/pageSize/type/search query params
- **Service:** `EventService.getEventTransactions()` — UUID-aware search (exact match on `wristbandUuid`, ILIKE on `paymentReference`)
- **Schema:** `TransactionQuerySchema` in `events.schema.ts`

## Frontend

- **Component:** `TransactionsTab.tsx` — data table with type filter dropdown, search input, pagination
- **API:** `fetchEventTransactions()` in `events.ts`
- **Types:** `TransactionRow`, `PaginatedTransactions`
- **Tab bar:** AdminPanel renders "Transactions" button when an event is selected

## Key Decisions

- UUID partial search is impossible on `@db.Uuid` columns — only full 36-char UUIDs match
- Dual-state debounce (300ms) for search input to avoid excessive API calls
- Type badges with colour coding: TOPUP (green), PFAND_CREDIT (blue), PFAND_DEBIT (orange), CASH_DEBIT (red), REFUND_PAYOUT (neutral)
- Amount colouring: positive amounts get `+€` green, negative get `−€` red
