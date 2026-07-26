# QR Pfand — Admin Panel: Transactions & Wristbands Tabs

## Current State

- `AdminPanel.tsx` (692 lines) implements tabs: `dashboard`, `stats`, `refunds`, `generate`, `mock`, `vendors`.
- The Transaction model in `schema.prisma` has a `stripePaymentIntentId` column (stores `pi_...` for live Stripe PaymentIntents; `NULL` for sandbox TOPUPs, PFAND_CREDITs, CASH_DEBITs, etc.).
- The `GET /events/:id/stats` endpoint returns aggregated balances, but there is **no** `GET /events/:id/transactions` or `GET /events/:id/wristbands` endpoint.
- `generate` is a standalone tab with a count-input + "Generate Wristband Codes" button; there is no consolidated wristbands overview.
- The current `stripePaymentIntentId` column is too narrow: Checkout Sessions produce a Session ID (`cs_...`) whereas the PaymentIntent ID (`pi_...`) arrives via the webhook. Sandbox mock-confirm currently writes no reference at all.

---

## 1. Transactions Tab

### Objective

Provide a paginated, filterable master ledger of every financial movement across an event. Each row must expose the **payment gateway reference** (Stripe Session ID, PaymentIntent ID, or Sandbox Intent ID) needed for down-stream automated matching and refunds.

### Backend — Prisma Schema Migration

Rename/adjust the `stripePaymentIntentId` column to hold any payment reference type:

```prisma
model Transaction {
  id                    String          @id @default(uuid()) @db.Uuid
  wristbandUuid         String          @db.Uuid
  wristband             Wristband       @relation(fields: [wristbandUuid], references: [uuid])
  type                  TransactionType
  amount                Decimal
  operatorId            String?         @db.Uuid
  paymentReference      String?         // renamed from stripePaymentIntentId; stores pi_..., cs_..., or sandbox_intent_...
  createdAt             DateTime        @default(now())
}
```

Steps:
1. Create a migration (`prisma migrate dev --name rename_payment_reference`) that renames the column.
2. Update the Prisma client import references.
3. Update the webhook handler (`webhooks.routes.ts`) to write `paymentReference` instead of `stripePaymentIntentId`.
4. Update `payments.service.ts` `confirmSandboxIntent` to write `paymentReference` with the sandbox intent ID on the TOPUP transaction.

### Backend — `server/src/modules/events/events.schema.ts`

```ts
export const TransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  type: z.nativeEnum(TransactionType).optional(),
  search: z.string().max(100).optional(),
});
```

### Backend — `server/src/modules/events/events.service.ts`

Add a `getEventTransactions` method. **Critical**: `wristbandUuid` is a native `@db.Uuid` column — PostgreSQL rejects partial-string `ILIKE` (`contains`) queries on it. The search must first validate whether the input is a well-formed UUID; if it is, perform an exact match on `wristbandUuid`. Otherwise, search only the `paymentReference` text column.

```ts
async getEventTransactions(
  eventId: string,
  opts: { page: number; pageSize: number; type?: string; search?: string },
) {
  const skip = (opts.page - 1) * opts.pageSize;

  const where: any = { wristband: { eventId } };
  if (opts.type) where.type = opts.type;
  if (opts.search) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.search);

    where.OR = [
      { paymentReference: { contains: opts.search, mode: 'insensitive' } },
    ];

    if (isUuid) {
      where.OR.push({ wristbandUuid: opts.search });
    }
  }

  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: opts.pageSize,
      select: {
        id: true,
        wristbandUuid: true,
        type: true,
        amount: true,
        operatorId: true,
        paymentReference: true,
        createdAt: true,
      },
    }),
    prisma.transaction.count({ where }),
  ]);

  return { rows, total, page: opts.page, pageSize: opts.pageSize };
}
```

### Backend — `server/src/modules/events/events.routes.ts`

Add a new route **before** the `/:id` wildcard catch-all to prevent route-ordering conflicts:

```ts
fastify.get('/:id/transactions', adminGuards, async (request, reply) => {
  const { id } = request.params as { id: string };
  const query = TransactionQuerySchema.parse(request.query);
  try {
    return await eventService.getEventTransactions(id, query);
  } catch (err: any) {
    return reply.code(400).send({ error: err.message });
  }
});
```

**Route-ordering note**: `/transactions` is a static segment, not a parameter, so it won't collide with `/:id`. Place it after `/:id/codes/...` and `/:id/stats` (which are also static after `/:id`). Fastify matches static segments before wildcards.

### Frontend — `client/src/api/events.ts`

New interface and API function:

```ts
export interface TransactionRow {
  id: string;
  wristbandUuid: string;
  type: 'PFAND_CREDIT' | 'CASH_DEBIT' | 'PFAND_DEBIT' | 'TOPUP' | 'REFUND_PAYOUT';
  amount: number;
  operatorId: string | null;
  paymentReference: string | null;
  createdAt: string;
}

export interface PaginatedTransactions {
  rows: TransactionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchEventTransactions(
  token: string,
  eventId: string,
  params: { page?: number; pageSize?: number; type?: string; search?: string },
): Promise<PaginatedTransactions> {
  const { data } = await axios.get<PaginatedTransactions>(
    `${API_BASE}/events/${eventId}/transactions`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}
```

### Frontend — `client/src/components/TransactionsTab.tsx` (new component)

Render a paginated data table at the event-scoped tab level. The component receives `eventId` and `token` as props.

```
┌──────────────────────────────────────────────────────────────────────┐
│ [Filter by Type ▾]  [Search Wristband/Payment Ref...]  [Search btn] │
├──────────────────────────────────────────────────────────────────────┤
│ Timestamp          Wristband ID      Type       Amount      Ref     │
│ 2026-06-24 14:02   550e8400-e29b...  TOPUP     +€25.00    cs_test_… │
│ 2026-06-24 13:45   a1b2c3d4-e5f6...  PFAND_CR  +€0.25     —        │
│ ...                                                                 │
├──────────────────────────────────────────────────────────────────────┤
│ « prev  1 2 3 … 12  next »    Showing 1–50 of 589                   │
└──────────────────────────────────────────────────────────────────────┘
```

Implementation details:

- **Date formatting**: Use `Intl.DateTimeFormat` with `{ dateStyle: 'short', timeStyle: 'short' }` for locale-aware timestamps.
- **Wristband ID**: Render the full UUID in a `<code>`/`<span>` element. Add a "copy" icon/button that calls `navigator.clipboard.writeText(uuid)`. Optionally show a truncated version like `550e8400…` with the full UUID in a `title` tooltip.
- **Type badges**: Map each `TransactionType` to a labelled badge:
  ```ts
  const typeLabels: Record<string, { label: string; cls: string }> = {
    TOPUP:        { label: 'Top-Up',         cls: 'badge-success' },
    PFAND_CREDIT: { label: 'Pfand Credit',   cls: 'badge-info' },
    PFAND_DEBIT:  { label: 'Pfand Debit',    cls: 'badge-warning' },
    CASH_DEBIT:   { label: 'Cash Debit',     cls: 'badge-danger' },
    REFUND_PAYOUT: { label: 'Refund Payout', cls: 'badge-neutral' },
  };
  ```
- **Amount colouring**: Positive amounts (`TOPUP`, `PFAND_CREDIT`) render in green with a `+` prefix; negative amounts (`PFAND_DEBIT`, `CASH_DEBIT`) render in red with a `−` prefix. `REFUND_PAYOUT` is neutral.
- **Payment/Stripe Code Reference**: Display the `paymentReference` value if non-null (e.g., `cs_test_a1b2c3`, `sandbox_intent_171923...`). For `PFAND_CREDIT` / `PFAND_DEBIT` / `CASH_DEBIT` rows (which happen through operator/vendor terminals), this column shows `—` since those are cash-based in-person actions.
- **Pagination**: Two `<select>` dropdowns or `<button>` groups: page-size selector (25/50/100/200) and page-number navigation. Preserve filter state across page changes via `useState`.
- **Search & filters**:
  - `type` filter: `<select>` with options `All`, `TOPUP`, `PFAND_CREDIT`, `PFAND_DEBIT`, `CASH_DEBIT`, `REFUND_PAYOUT`.
  - `search` text input: performs a `CONTAINS` (ILIKE) search on `paymentReference` only. If the input matches the full 8-4-4-4-12 UUID format, it also performs an **exact match** on `wristbandUuid`. Partial UUID fragments are ignored for the UUID column because PostgreSQL's native `@db.Uuid` type rejects ILIKE queries.
  - **Dual-state debounce** (see pattern below): a local `searchTerm` state tracks the raw input; a `debouncedSearch` state is updated 300ms after the user stops typing via a `useEffect` + `setTimeout`. The API call reads `debouncedSearch`, not `searchTerm`.
  - The frontend should show a hint or tooltip explaining that UUID searches require the full 36-character string for wristband lookups.
- **Empty state**: "No transactions found for this event" with a suggestion to adjust filters.
- **Loading state**: Show a skeleton or a spinner while the fetch is in-flight.

### Frontend — Dual-State Debounce Pattern (applied in both TransactionsTab and WristbandsTab)

Each search-capable component maintains **two** state variables and commits the API call only when the debounced value changes:

```tsx
const [searchTerm, setSearchTerm] = useState('');
const [debouncedSearch, setDebouncedSearch] = useState('');

useEffect(() => {
  const timer = setTimeout(() => {
    setDebouncedSearch(searchTerm);
  }, 300);
  return () => clearTimeout(timer);
}, [searchTerm]);
```

The `useEffect` that triggers the data fetch keys off `debouncedSearch` (and `page`, `pageSize`, `type`):

```tsx
useEffect(() => {
  fetchData({ page, pageSize, type, search: debouncedSearch || undefined });
}, [page, pageSize, type, debouncedSearch]);
```

The `<input>` writes to `searchTerm` on every keystroke; the API fires at most once per 300ms pause. This pattern is duplicated independently in `TransactionsTab.tsx` and `WristbandsTab.tsx` — each component manages its own pair of states and its own debounce timer, preventing cross-talk between the two search fields.

### Frontend — `AdminPanel.tsx` changes

1. Add `'transactions'` to the `AdminTab` union type.
2. Add a new tab button "Transactions" alongside "Statistics", "Refund Requests", "Generate Codes" in the event-scoped button bar.
3. When `tab === 'transactions'`, render the new `<TransactionsTab eventId={eventId} token={token!} />` component.
4. Remove the `mock` tab permanently (the mock checkout flow is now a full page, not an admin panel feature).

---

## 2. Wristbands Tab

### Objective

Replace the standalone "Generate Codes" tab with a full, paginated wristbands-management view: a searchable table listing every provisioned wristband with live balances, plus the bulk-generation tool moved into a collapsible section or modal.

### Backend — `server/src/modules/events/events.schema.ts`

Add a parallel query schema for the wristbands endpoint:

```ts
export const WristbandQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});
```

### Backend — `server/src/modules/events/events.service.ts`

Replace the flat `getEventWristbands` with a paginated version. **Same UUID constraint**: `Wristband.uuid` is `@db.Uuid`, so partial ILIKE is impossible — use exact-match on full UUID, or text-search on a string-cast alternative.

```ts
async getEventWristbands(
  eventId: string,
  opts: { page: number; pageSize: number; search?: string },
) {
  const skip = (opts.page - 1) * opts.pageSize;

  const where: any = { eventId };
  if (opts.search) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.search);

    if (isUuid) {
      where.uuid = opts.search;
    } else {
      // Avoid database evaluation if string is not a well-formed UUID
      return { rows: [], total: 0, page: opts.page, pageSize: opts.pageSize };
    }
  }

  const [rows, total] = await Promise.all([
    prisma.wristband.findMany({
      where,
      orderBy: { uuid: 'asc' },
      skip,
      take: opts.pageSize,
      select: {
        uuid: true,
        cashBalance: true,
        pfandBalance: true,
        status: true,
      },
    }),
    prisma.wristband.count({ where }),
  ]);

  return { rows, total, page: opts.page, pageSize: opts.pageSize };
}
```

### Backend — `server/src/modules/events/events.routes.ts`

Replace the flat route with a query-parameter-aware handler:

```ts
fastify.get('/:id/wristbands', adminGuards, async (request, reply) => {
  const { id } = request.params as { id: string };
  const query = WristbandQuerySchema.parse(request.query);
  try {
    return await eventService.getEventWristbands(id, query);
  } catch (err: any) {
    return reply.code(400).send({ error: err.message });
  }
});
```

### Frontend — `client/src/api/events.ts`

Replace the flat types and function with paginated equivalents:

```ts
export interface WristbandRow {
  uuid: string;
  cashBalance: number;
  pfandBalance: number;
  status: 'ACTIVE' | 'REFUND_REQUESTED' | 'REFUND_PAID';
}

export interface PaginatedWristbands {
  rows: WristbandRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchEventWristbands(
  token: string,
  eventId: string,
  params: { page?: number; pageSize?: number; search?: string },
): Promise<PaginatedWristbands> {
  const { data } = await axios.get<PaginatedWristbands>(
    `${API_BASE}/events/${eventId}/wristbands`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}
```

### Frontend — `client/src/components/WristbandsTab.tsx` (new component)

Two sections stacked vertically:

**a) Wristbands Overview Table (top, primary)**

```
┌──────────────────────────────────────────────────────────────────────┐
│ [Search by full UUID...                       ]                      │
├──────────────────────────────────────────────────────────────────────┤
│ Wristband UUID                          Cash     Pfand    Status     │
│ 550e8400-e29b-41d4-a716-446655440000   €12.50   €2.25    ACTIVE     │
│ a1b2c3d4-e5f6-7890-abcd-ef1234567890   €0.00    €0.75    ACTIVE     │
│ ...                                                                  │
├──────────────────────────────────────────────────────────────────────┤
│ « prev  1 2 3 … 7  next »    Showing 1–50 of 342                    │
└──────────────────────────────────────────────────────────────────────┘
```

Implementation details:

- **Search input**: Identical dual-state pattern to TransactionsTab: a local `searchTerm` string updating immediately on change to keep typing fluid, and a `debouncedSearchTerm` updated via a 300ms debounce loop that drives the data fetch. Each component manages its own independent pair — no cross-talk. The search only matches on a complete 36-character UUID; non-UUID strings return zero results (the server short-circuits). Add a placeholder like "Search by full UUID…" and a tooltip explaining the exact-match requirement.
- **UUID rows**: Render the full UUID in a monospace font. Clicking a UUID row either:
  - Navigates to the CustomerPortal link `/w/{uuid}` (opens in a new tab via `window.open`), OR
  - Copies the UUID to clipboard and shows a brief "Copied!" tooltip.
- **Balances**: Right-aligned, fixed-decimal with `€` prefix.
- **Status badge**: Use the existing `status-badge` CSS classes (`active` → green, `refund-requested` → yellow, `refund-paid` → grey).
- **Row striping** for scannability.
- **Pagination**: Page-size selector (25/50/100/200) and page-number navigation. Resets to page 1 when search changes.
- **Empty state**: "No wristbands have been generated for this event yet." with a prompt to use the generation tool below.
- **Loading state**: Skeleton or spinner while fetch is in-flight.

**b) Generate Wristband Codes (collapsible, below the table)**

Move the existing generation UI from `AdminPanel.tsx` into this component:

- A `<details>` / `<summary>` disclosure or a toggle button that reveals the generation form.
- Input: number of codes (1–5000).
- Action button: "Generate Wristband Codes".
- On success: show the list of generated UUIDs (with copy-on-click) **and** automatically refetch the wristbands table above so the new rows appear immediately.
- Replace the current manual `fetchStats()` call with a callback prop `onBalanceChanged` so the parent can also refresh the Statistics tab stats if needed.

### Frontend — `AdminPanel.tsx` changes

1. Replace the `'generate'` tab with `'wristbands'`.
2. Add "Wristbands" tab button in place of "Generate Codes".
3. Remove the old `generate` tab rendering block entirely (the inline `<div>` with count input + generated UUIDs list).
4. When `tab === 'wristbands'`, render `<WristbandsTab eventId={eventId} token={token!} />`.
5. The `mock` tab is also removed (as per Section 1).

**Final tab bar** (visible when an event is selected):

| Statistics | Transactions | Refund Requests | Wristbands | Vendors |

(The Vendors tab is still system-level, not event-scoped, and appears only when no event is selected — same as current behaviour.)

---

## 3. Additional Backend Fixes

### 3a. Checkout Session Metadata Propagation

The `createStripeCheckoutSession` in `wristbands.service.ts` currently passes `metadata: { wristbandUuid: uuid }` on the Session. **Stripe does not propagate Session metadata to the PaymentIntent automatically.** The webhook handler listens for `payment_intent.succeeded`, which will receive a PaymentIntent without the `wristbandUuid` metadata.

Fix: Use `payment_intent_data.metadata` when creating the Checkout Session:

```ts
const session = await stripe.checkout.sessions.create({
  mode: 'payment',
  line_items: [/* ... */],
  payment_intent_data: {
    metadata: { wristbandUuid: uuid },
  },
  success_url: `...`,
  cancel_url: `...`,
});
```

This ensures the PaymentIntent created by Checkout carries the wristband UUID metadata, which the webhook handler can read from `paymentIntent.metadata.wristbandUuid`.

### 3b. Sandbox Confirm — Write Payment Reference

Update `payments.service.ts` `confirmSandboxIntent` to store the sandbox intent ID on the TOPUP transaction so the Transactions Tab can display it:

```ts
await tx.transaction.create({
  data: {
    wristbandUuid: intent.uuid,
    type: 'TOPUP',
    amount: new Decimal(intent.amount),
    paymentReference: intentId,  // stores sandbox_intent_...
  },
});
```

---

## 4. Vendor Management Re-engineering

### Current State

- `AdminPanel.tsx` renders a flat vendor list under the `vendors` tab: a `<table>` of users filtered client-side to `role === 'VENDOR'`, each row showing name, email, role badge, and assigned event name.
- A "Create Vendor" form sits below the list with fields for name, email, password, and an optional event assignment dropdown.
- No "Manage" button exists — vendors cannot be edited after creation.
- The `User` model in `schema.prisma` has a single nullable `eventId` foreign key; there is no vendor-specific status field, no many-to-many event association, and no dedicated vendor routes.
- The only user-related endpoints are `GET /auth/users` (list all users) and `POST /auth/users` (create user), both in `auth.routes.ts`.
- There is no way to view a vendor's transaction history.

### Objective

Upgrade the vendor management surface to mirror the event-management pattern: a filterable master list with per-row "Manage" drill-down, a dedicated detail panel for editing status and event mappings (many-to-many), and an inline paginated transaction ledger scoped to the vendor.

---

### 4.1. Backend — Prisma Schema Migration

Add a `VendorStatus` enum, a `status` column on `User`, and a many-to-many join table:

```prisma
enum VendorStatus {
  ACTIVE
  PENDING
  INACTIVE
}

model User {
  id           String        @id @default(uuid()) @db.Uuid
  email        String        @unique
  name         String
  role         Role
  passwordHash String
  eventId      String?       @db.Uuid       // kept for backward compat; new code uses VendorEvent
  status       VendorStatus  @default(ACTIVE)
  vendorEvents VendorEvent[]
}

model VendorEvent {
  vendorId String @db.Uuid
  eventId  String @db.Uuid
  vendor   User   @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  event    Event  @relation(fields: [eventId], references: [id], onDelete: Cascade)

  @@id([vendorId, eventId])
}
```

Steps:
1. Create a migration (`prisma migrate dev --name vendor_status_and_events`).
2. Update the Prisma client.
3. Backfill existing VENDOR rows with `status = 'ACTIVE'`.
4. For existing VENDOR rows that have a non-null `eventId`, insert a corresponding `VendorEvent` row.

---

### 4.2. Backend — `server/src/modules/vendors/vendors.schema.ts`

```ts
import { z } from 'zod';
import { VendorStatus } from '@prisma/client';

export const VendorQuerySchema = z.object({
  eventId: z.string().uuid().optional(),
});

export const UpdateVendorSchema = z.object({
  status: z.nativeEnum(VendorStatus).optional(),
  eventIds: z.array(z.string().uuid()).optional(),
});

export type UpdateVendorInput = z.infer<typeof UpdateVendorSchema>;

export const VendorTransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export type VendorTransactionQueryInput = z.infer<typeof VendorTransactionQuerySchema>;
```

---

### 4.3. Backend — `server/src/modules/vendors/vendors.service.ts`

```ts
import { prisma } from '../../lib/prisma';

export class VendorService {
  async listVendors(eventId?: string) {
    const where: any = { role: 'VENDOR' };
    if (eventId) {
      where.vendorEvents = { some: { eventId } };
    }

    const vendors = await prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        eventId: true,
        vendorEvents: {
          select: { eventId: true, event: { select: { name: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });

    return vendors.map((v) => ({
      id: v.id,
      email: v.email,
      name: v.name,
      status: v.status,
      eventId: v.eventId,
      events: v.vendorEvents.map((ve) => ({
        id: ve.eventId,
        name: ve.event.name,
      })),
    }));
  }

  async getVendor(id: string) {
    const vendor = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        eventId: true,
        vendorEvents: {
          select: { eventId: true, event: { select: { name: true } } },
        },
      },
    });
    if (!vendor || vendor.role !== 'VENDOR') throw new Error('VENDOR_NOT_FOUND');

    return {
      id: vendor.id,
      email: vendor.email,
      name: vendor.name,
      status: vendor.status,
      eventId: vendor.eventId,
      events: vendor.vendorEvents.map((ve) => ({
        id: ve.eventId,
        name: ve.event.name,
      })),
    };
  }

  async updateVendor(id: string, data: { status?: string; eventIds?: string[] }) {
    const vendor = await prisma.user.findUnique({ where: { id } });
    if (!vendor || vendor.role !== 'VENDOR') throw new Error('VENDOR_NOT_FOUND');

    return await prisma.$transaction(async (tx) => {
      if (data.status) {
        await tx.user.update({
          where: { id },
          data: { status: data.status as any },
        });
      }

      if (data.eventIds !== undefined) {
        // Rebuild the VendorEvent join table from the submitted array
        await tx.vendorEvent.deleteMany({ where: { vendorId: id } });
        if (data.eventIds.length > 0) {
          await tx.vendorEvent.createMany({
            data: data.eventIds.map((eventId) => ({ vendorId: id, eventId })),
          });
        }

        // Backward-compatibility: mirror the first event ID into the legacy
        // User.eventId column so pre-migration analytics and join queries
        // continue to work. Set to null if no events remain.
        await tx.user.update({
          where: { id },
          data: { eventId: data.eventIds[0] ?? null },
        });
      }

      return this.getVendor(id);
    });
  }

  async getVendorTransactions(
    vendorId: string,
    opts: { page: number; pageSize: number; search?: string },
  ) {
    const vendor = await prisma.user.findUnique({ where: { id: vendorId } });
    if (!vendor || vendor.role !== 'VENDOR') throw new Error('VENDOR_NOT_FOUND');

    const skip = (opts.page - 1) * opts.pageSize;

    const where: any = { operatorId: vendorId };
    if (opts.search) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.search);

      where.OR = [
        { paymentReference: { contains: opts.search, mode: 'insensitive' } },
      ];

      if (isUuid) {
        where.OR.push({ wristbandUuid: opts.search });
      }
    }

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: opts.pageSize,
        select: {
          id: true,
          wristbandUuid: true,
          type: true,
          amount: true,
          paymentReference: true,
          createdAt: true,
          wristband: {
            select: {
              event: { select: { name: true } },
            },
          },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      rows: rows.map((r) => ({
        id: r.id,
        wristbandUuid: r.wristbandUuid,
        type: r.type,
        amount: r.amount,
        paymentReference: r.paymentReference,
        createdAt: r.createdAt,
        eventName: r.wristband.event.name,
      })),
      total,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }
}
```

---

### 4.4. Backend — `server/src/modules/vendors/vendors.routes.ts`

```ts
import { FastifyInstance } from 'fastify';
import { VendorService } from './vendors.service';
import { VendorQuerySchema, UpdateVendorSchema, VendorTransactionQuerySchema } from './vendors.schema';

export default async function (fastify: FastifyInstance) {
  const vendorService = new VendorService();
  const adminGuards = { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] };

  fastify.get('/', adminGuards, async (request) => {
    const query = VendorQuerySchema.parse(request.query);
    return await vendorService.listVendors(query.eventId);
  });

  fastify.get('/:vendorId', adminGuards, async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    try {
      return await vendorService.getVendor(vendorId);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.patch('/:vendorId', adminGuards, async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const body = UpdateVendorSchema.parse(request.body);
    try {
      return await vendorService.updateVendor(vendorId, body);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.get('/:vendorId/transactions', adminGuards, async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const query = VendorTransactionQuerySchema.parse(request.query);
    try {
      return await vendorService.getVendorTransactions(vendorId, query);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
}
```

Register the module in the main Fastify app:

```ts
fastify.register(import('./modules/vendors/vendors.routes'), { prefix: '/api/vendors' });
```

#### 4.4a. Runtime Security Enforcement — Inactive Status Block

All vendor-scoped operational endpoints (credit, debit, topup, purchase, wristband scanning, refund processing) must validate the acting vendor's `status` before executing any business logic. This is **not** handled by the vendor management routes above (which are admin-only); it applies to the existing production routes in `wristbands.routes.ts` and `payments.service.ts`.

Implementation:

1. **Add a reusable guard** in a shared location (e.g. `server/src/lib/vendor-guard.ts`):
   ```ts
   import { prisma } from './prisma';

   export async function requireActiveVendor(userId: string) {
     const user = await prisma.user.findUnique({
       where: { id: userId },
       select: { role: true, status: true },
     });
     if (!user || user.role !== 'VENDOR') {
       throw new Error('VENDOR_NOT_FOUND');
     }
     if (user.status !== 'ACTIVE') {
       throw new Error('VENDOR_NOT_ACTIVE');
     }
   }
   ```

2. **Integrate into each protected route** — before any wristband read/write, call `requireActiveVendor(request.user.sub)`.

3. **Error mapping** — the Fastify error handler or the route should translate `VENDOR_NOT_ACTIVE` to an HTTP `403 Forbidden` response:
   ```ts
   catch (err: any) {
     if (err.message === 'VENDOR_NOT_ACTIVE') {
       return reply.code(403).send({ error: 'VENDOR_NOT_ACTIVE' });
     }
     throw err;
   }
   ```

Routes that must enforce this check:

| Route | Module | Action |
|-------|--------|--------|
| `POST /codes/:uuid/credit` | `wristbands.routes.ts` | Pfand credit (return) |
| `POST /codes/:uuid/debit` | `wristbands.routes.ts` | Cash/Pfand debit (purchase) |
| `POST /codes/:uuid/topup/checkout` | `wristbands.routes.ts` | Stripe Checkout session creation |
| `POST /codes/:uuid/topup/sandbox/confirm` | `payments.routes.ts` | Sandbox topup confirmation |
| `POST /codes/:uuid/refund` | `wristbands.routes.ts` | Refund request initiation |

The `requireActiveVendor` check should fire **immediately** after authentication, before any balance lookups or transaction writes. Routes accessible to `ADMIN` role (like the vendor management panel endpoints in §4.4) bypass this check — admins can always manage vendors regardless of vendor status.

---

### 4.5. Frontend — `client/src/api/vendors.ts` (new file)

```ts
import axios from 'axios';

const API_BASE = '/api';

export interface VendorEventAssociation {
  id: string;
  name: string;
}

export interface VendorRow {
  id: string;
  email: string;
  name: string;
  status: 'ACTIVE' | 'PENDING' | 'INACTIVE';
  eventId: string | null;
  events: VendorEventAssociation[];
}

export interface VendorDetail extends VendorRow {}

export interface VendorTransactionRow {
  id: string;
  wristbandUuid: string;
  type: string;
  amount: number;
  paymentReference: string | null;
  createdAt: string;
  eventName: string;
}

export interface PaginatedVendorTransactions {
  rows: VendorTransactionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchVendors(
  token: string,
  params?: { eventId?: string },
): Promise<VendorRow[]> {
  const { data } = await axios.get<VendorRow[]>(`${API_BASE}/vendors`, {
    headers: { Authorization: `Bearer ${token}` },
    params,
  });
  return data;
}

export async function fetchVendor(
  token: string,
  vendorId: string,
): Promise<VendorDetail> {
  const { data } = await axios.get<VendorDetail>(
    `${API_BASE}/vendors/${vendorId}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export async function updateVendor(
  token: string,
  vendorId: string,
  payload: { status?: string; eventIds?: string[] },
): Promise<VendorDetail> {
  const { data } = await axios.patch<VendorDetail>(
    `${API_BASE}/vendors/${vendorId}`,
    payload,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export async function fetchVendorTransactions(
  token: string,
  vendorId: string,
  params: { page?: number; pageSize?: number; search?: string },
): Promise<PaginatedVendorTransactions> {
  const { data } = await axios.get<PaginatedVendorTransactions>(
    `${API_BASE}/vendors/${vendorId}/transactions`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}
```

---

### 4.6. Frontend — `client/src/components/VendorTransactionLedger.tsx` (new component)

A self-contained paginated transactions table for a single vendor. Inherits the dense header schema from `TransactionsTab` but adds an **Event Name** column as the first data column.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [Search by UUID or Payment Ref...                     ]                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ Timestamp          Event Name     Wristband ID      Type        Amount  Ref │
│ 2026-06-24 14:02   Summer Fest    550e8400-…        TOPUP     +€25.00  pi_… │
│ 2026-06-24 13:45   Spring Gala    a1b2c3d4-…        PFAND_CR  +€0.25   —    │
│ …                                                                           │
├──────────────────────────────────────────────────────────────────────────────┤
│ « prev  1 2 3 … 5  next »    Showing 1–50 of 234                            │
└──────────────────────────────────────────────────────────────────────────────┘
```

Implementation details:

- **Props**: `vendorId: string`, `token: string`
- **Columns** (in order):
  1. **Timestamp** — `Intl.DateTimeFormat` with `{ dateStyle: 'short', timeStyle: 'short' }`.
  2. **Event Name** — plain text from `row.eventName`. This is the crucial disambiguation field telling the admin which event the vendor was operating in.
  3. **Wristband ID** — truncated with `…`, full UUID in `title`, copy-on-click.
  4. **Type** — badge mapping identical to `TransactionsTab` (success/info/warning/danger/neutral).
  5. **Amount** — `+€` green for TOPUP/PFAND_CREDIT, `−€` red for debit types, neutral for REFUND_PAYOUT.
  6. **Payment Reference** — raw `paymentReference` value or `—`.
- **Dual-state debounce search**: Identical 300ms pattern from §1. Searches across `paymentReference` (ILIKE) and `wristbandUuid` (exact UUID match).
- **Pagination**: Page-size selector (25/50/100/200) with prev/next buttons and row count.
- **Empty state**: "No transactions found for this vendor."
- **Loading state**: Text indicator while fetch is in-flight.

---

### 4.7. Frontend — `client/src/components/VendorDetail.tsx` (new component)

Full vendor management panel rendered when an admin clicks "Manage" on a vendor row. Uses a **split-panel layout** — left pane for profile/configuration, right pane for the transaction ledger.

```
┌──────────────────────────────────────────────────────────────────┐
│ ← Back to Vendors List                        [Vendor Name]     │
├────────────────────────────────┬─────────────────────────────────┤
│  LEFT PANEL (1/3 width)        │  RIGHT PANEL (2/3 width)        │
│                                │                                 │
│  ┌─ Vendor Profile ────────┐   │  ┌─ Transaction Ledger ──────┐ │
│  │ Name: Bob's Burgers     │   │  │ [Search...]               │ │
│  │ Email: bob@example.com  │   │  ├───────────────────────────┤ │
│  │ Status: [ACTIVE    ▾]   │   │  │ Timestmp  Event    Wrist… │ │
│  │                         │   │  │ 2026-06…  Summer   550e… │ │
│  │  (saves on change)      │   │  │ 2026-06…  Spring   a1b2… │ │
│  └─────────────────────────┘   │  │ …                         │ │
│                                │  ├───────────────────────────┤ │
│  ┌─ Event Assignments ──────┐  │  │ « prev  1 2 3 … 5  next »│ │
│  │ ☑ Summer Festival        │  │  └───────────────────────────┘ │
│  │ ☐ Spring Gala            │  │                                 │
│  │ ☑ Oktoberfest            │  │                                 │
│  │ ☐ Winter Market          │  │                                 │
│  │ (scrollable grid,        │  │                                 │
│  │  max-height: 250px)      │  │                                 │
│  │                          │  │                                 │
│  │ [Save Event Mappings]    │  │                                 │
│  └──────────────────────────┘  │                                 │
└────────────────────────────────┴─────────────────────────────────┘
```

**Top Bar:**
- A prominent "← Back to Vendors List" breadcrumb link at the top-left returns to the master vendor list, clearing `selectedVendorId` in the parent. The vendor name is displayed on the right as a header.

**Left Panel (1/3 width) — Profile & Configuration:**

- **Vendor Metadata**: Read-only display of the vendor's name and email.
- **Status Configuration**: A `<select>` dropdown to toggle the vendor's active operating status between `ACTIVE`, `PENDING`, and `INACTIVE`. On change, immediately calls `PATCH /api/vendors/:vendorId` with `{ status }`. The dropdown reflects the current value from the loaded vendor detail and shows a saving indicator (disabled + spinner text) during the request.
- **Event Assignments (checkbox grid)**: A dedicated scrollable container (`max-height: 250px`, `overflow-y: auto`) listing all system events. Each row is a checkbox + event name pair.
  - If the vendor is currently associated with an event, its checkbox is pre-checked.
  - The legacy single `eventId` field is also pre-selected if present.
  - A **"Save Event Mappings"** button below the grid commits the full set of checked event IDs via `PATCH /api/vendors/:vendorId` with `{ eventIds: [...] }`. On success, the vendor detail is refreshed via `fetchVendor`.
  - Checkboxes are disabled and the button shows a saving indicator while the save is in-flight.
  - Empty state: "No events available in the system." if the events list is empty.

**Right Panel (2/3 width) — Transaction Ledger:**

- Renders the `<VendorTransactionLedger vendorId={vendor.id} token={token} />` component (described in §4.6).
- This is always visible — no sub-tab switching required. The ledger is an inherent part of the vendor detail view, not a separate sub-tab.

---

### 4.8. Frontend — `AdminPanel.tsx` changes

1. **Import new components and API module:**
   ```ts
   import { fetchVendors, updateVendor, fetchVendor, fetchVendorTransactions } from '../api/vendors';
   import type { VendorRow, VendorDetail } from '../api/vendors';
   import VendorDetail from './VendorDetail';
   ```

2. **Add state for vendor management:**
   ```ts
   const [vendors, setVendors] = useState<VendorRow[]>([]);
   const [vendorsLoading, setVendorsLoading] = useState(false);
   const [vendorEventFilter, setVendorEventFilter] = useState('');
   const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
   ```

3. **Replace the flat vendor list** with an upgraded view containing:
   - **Event Filter dropdown** at the top: `<select>` populated from `events` state with an "All Events" default option. Changing the filter triggers a re-fetch of `GET /api/vendors?eventId=...`.
   - **Vendor table** with columns: Name, Email, Status (badge), Assigned Events (comma-separated event names), and a **"Manage"** button in each row.
   - When `selectedVendorId` is set, hide the list and render `<VendorDetail vendorId={selectedVendorId} token={token!} onBack={() => setSelectedVendorId(null)} />`.
   - Keep the existing "Create Vendor" form below the table (or move it into the detail panel — design choice).

4. **Data loading**: A new `loadVendors` callback fetches the vendor list using `fetchVendors(token, vendorEventFilter ? { eventId: vendorEventFilter } : undefined)`, triggered on mount and when `vendorEventFilter` changes.

5. **Tab behaviour**: The `vendors` tab now supports two internal states — list view (default) and detail view (when a vendor is selected). The back button in `VendorDetail` returns to the list view without changing the top-level tab.

---

## 5. Vendor Layout Summary (After Changes)

```
No event selected:
┌──────────────────────────────────────────┐
│ [All Events]  [Vendors]                  │
├──────────────────────────────────────────┤
│ Vendors tab content:                     │
│ ┌──────────────────────────────────────┐ │
│ │ [Filter by Event ▾]                  │ │
│ ├──────────────────────────────────────┤ │
│ │ Name     Email     Status    Events  │ │
│ │ Bob’s…   bob@…     ACTIVE    Sum…   │ │
│ │ …                               [M] │ │
│ ├──────────────────────────────────────┤ │
│ │ Create Vendor form                   │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘

After clicking [M]anage (split-panel detail view):
┌──────────────────────────────────────────────────────────────────┐
│ ← Back to Vendors List                        [Vendor Name]     │
├────────────────────────────────┬─────────────────────────────────┤
│  Vendor Profile                │  Transaction Ledger              │
│  ─────────────                 │  ─────────────────               │
│  Name: Bob's Burgers           │  [Search...                   ] │
│  Email: bob@example.com        │  Timestamp   Event    Wristb…  │
│  Status: [ACTIVE ▾]            │  2026-06-24  Summer  550e84…   │
│                                │  2026-06-23  Spring  a1b2c3…   │
│  Event Assignments             │  …                              │
│  ────────────────              │  « prev 1 2 3 … 5  next »      │
│  ☑ Summer Festival             │                                 │
│  ☐ Spring Gala                 │                                 │
│  ☑ Oktoberfest                 │                                 │
│  [Save Event Mappings]         │                                 │
└────────────────────────────────┴─────────────────────────────────┘
```

The **Vendors** tab remains system-level (accessible when no event is selected). The event-scoped tab bar is unchanged.

---

## 6. Vendor Status Legend

| Status | Label in UI | Colour | Meaning |
|--------|------------|--------|---------|
| `ACTIVE` | Active | Green (`.badge-success` / `.active`) | Vendor can log in and process transactions |
| `PENDING` | Pending | Yellow (`.badge-warning` / `.draft`) | Vendor created but not yet activated |
| `INACTIVE` | Inactive | Grey (`.badge-neutral` / `.ended`) | Vendor deactivated, cannot log in |

---

## 7. Implementation Order

| Step | What | Files |
|------|------|-------|
| 1 | Add `VendorStatus` enum, `status` column on `User`, `VendorEvent` join table + migration | `schema.prisma`, migration |
| 2 | Create `vendors.schema.ts` with `VendorQuerySchema`, `UpdateVendorSchema`, `VendorTransactionQuerySchema` | `server/src/modules/vendors/vendors.schema.ts` (new) |
| 3 | Create `vendors.service.ts` with `listVendors`, `getVendor`, `updateVendor`, `getVendorTransactions` | `server/src/modules/vendors/vendors.service.ts` (new) |
| 4 | Create `vendors.routes.ts`: `GET /`, `GET /:vendorId`, `PATCH /:vendorId`, `GET /:vendorId/transactions`; register under `/api/vendors` prefix | `server/src/modules/vendors/vendors.routes.ts` (new) + app entry |
| 5 | Add `fetchVendors`, `fetchVendor`, `updateVendor`, `fetchVendorTransactions` and all interfaces to client API | `client/src/api/vendors.ts` (new) |
| 6 | Create `VendorTransactionLedger.tsx` — paginated table with Event Name column + dual-state debounce | `client/src/components/VendorTransactionLedger.tsx` (new) |
| 7 | Create `VendorDetail.tsx` — status dropdown, event multi-select, Info/Transactions sub-tabs | `client/src/components/VendorDetail.tsx` (new) |
| 8 | Update `AdminPanel.tsx`: event filter dropdown, Manage button, selected vendor drill-down, wire new components | `AdminPanel.tsx` |

---

## 8. Verification Matrix — Vendor Management

| # | Step | Expected Result |
|---|------|----------------|
| 1 | Run `prisma migrate dev` after adding `VendorStatus` and `VendorEvent` | New enum, column, and join table created; existing VENDOR rows backfilled with `ACTIVE` status and `VendorEvent` rows |
| 2 | Open the Vendors tab with no event filter | All vendors listed with Name, Email, Status badge, and associated Events |
| 3 | Select an event from the filter dropdown | List narrows to vendors associated with that event only |
| 4 | Click "Manage" on a vendor | VendorDetail panel opens with Info tab by default |
| 5 | Change vendor status from ACTIVE to PENDING | PATCH succeeds; status badge updates immediately; dropdown reflects new value |
| 6 | Check/uncheck events in the multi-select and click "Save Event Mappings" | PATCH sends `eventIds` array; vendor detail refreshes with updated associations |
| 7 | Switch to the Transactions sub-tab | Paginated ledger loads with all columns (Timestamp, Event Name, Wristband ID, Type, Amount, Reference) |
| 8 | Type a full UUID into the transactions search | Matching rows returned (exact match on `wristbandUuid`) |
| 9 | Navigate to page 2 of vendor transactions | Next batch of rows loads |
| 10 | Change page size to 100 on vendor transactions | Table re-fetches with 100 rows per page |
| 11 | Click "← Vendor List" button | Returns to the filtered vendor master list |
| 12 | `PATCH /api/vendors/:id` with invalid status string | 400 `VALIDATION_FAILED` from Zod |
| 13 | `GET /api/vendors/:id/transactions` with `pageSize=500` | 400 `VALIDATION_FAILED` from Zod |
| 14 | `PATCH /api/vendors/:id` with non-existent vendor UUID | 404 `VENDOR_NOT_FOUND` |
| 15 | Inactive vendor (`status = INACTIVE`) attempts to credit a wristband via `POST /codes/:uuid/credit` | 403 `VENDOR_NOT_ACTIVE`; no balance mutation occurs |
| 16 | Pending vendor (`status = PENDING`) attempts to debit via `POST /codes/:uuid/debit` | 403 `VENDOR_NOT_ACTIVE`; transaction rejected before any DB write |
| 17 | Admin opens VendorDetail after clicking Manage | Split-panel layout renders: left 1/3 (profile + status dropdown + event checkbox grid), right 2/3 (paginated transaction ledger) |
| 18 | Admin checks/unchecks events in the checkbox grid and clicks "Save Event Mappings" | PATCH sends `eventIds` array; detail refreshes with updated associations |
| 19 | Active vendor performs a topup through the CustomerPortal | Operation proceeds normally (requireActiveVendor passes) |

---

## 9. Transaction Type Legend

| Type | Label in UI | Colour | Direction | Example Reference |
|------|-------------|--------|-----------|-------------------|
| `TOPUP` | Top-Up | Green | +€ | `cs_test_…` / `sandbox_intent_…` |
| `PFAND_CREDIT` | Pfand Credit | Blue | +€ | — (terminal) |
| `PFAND_DEBIT` | Pfand Debit | Orange | −€ | — (terminal) |
| `CASH_DEBIT` | Cash Debit | Red | −€ | — (terminal) |
| `REFUND_PAYOUT` | Refund Payout | Neutral | −€ | — (admin action) |

---

## 10. Implementation Order

| Step | What | Files |
|------|------|-------|
| 1 | Rename `stripePaymentIntentId` → `paymentReference` in Prisma schema + migration | `schema.prisma`, migration |
| 2 | Update `webhooks.routes.ts` to write `paymentReference` | `webhooks.routes.ts` |
| 3 | Update `payments.service.ts` to write sandbox intent ID as `paymentReference` | `payments.service.ts` |
| 4 | Fix Checkout Session `payment_intent_data.metadata` | `wristbands.service.ts` |
| 5 | Add `TransactionQuerySchema` + `WristbandQuerySchema` to events schema | `events.schema.ts` |
| 6 | Add `getEventTransactions` to `events.service.ts` | `events.service.ts` |
| 7 | Add `GET /:id/transactions` route | `events.routes.ts` |
| 8 | Add paginated `getEventWristbands` to `events.service.ts` | `events.service.ts` |
| 9 | Add `GET /:id/wristbands` route (parses `WristbandQuerySchema`) | `events.routes.ts` |
| 10 | Add `fetchEventTransactions`, `PaginatedTransactions`, `fetchEventWristbands`, `PaginatedWristbands` to API client | `client/src/api/events.ts` |
| 11 | Create `TransactionsTab.tsx` (pagination, type filter, dual-state debounce search, type badges, amount colouring) | `client/src/components/TransactionsTab.tsx` (new) |
| 12 | Create `WristbandsTab.tsx` (paginated table + dual-state debounce search + embedded generation tool) | `client/src/components/WristbandsTab.tsx` (new) |
| 13 | Update `AdminPanel.tsx`: replace `generate`/`mock` with `transactions`/`wristbands` tabs, wire new components | `AdminPanel.tsx` |

## 11. Verification Matrix

| # | Step | Expected Result |
|---|------|----------------|
| 1 | Run `prisma migrate dev` | Column renamed, existing data preserved |
| 2 | Perform a live Stripe top-up via CustomerPortal | Transaction created with `paymentReference` = `pi_…` |
| 3 | Perform a sandbox top-up via CustomerPortal → MockCheckout | Transaction created with `paymentReference` = `sandbox_intent_…` |
| 4 | Open Transactions tab for an event | Paginated table loads with all columns populated |
| 5 | Filter by type `TOPUP` | Only top-up rows shown |
| 6 | Paste a complete valid UUID into the search box | Matching rows returned (exact match on `wristbandUuid`) |
| 7 | Type a partial UUID (e.g. `550e`) into the search box | No wristbandUuid match attempted (safe); only `paymentReference` ILIKE runs |
| 8 | Navigate to page 2 of transactions | Next batch of 50 rows loads |
| 9 | Open Wristbands tab | Paginated table loads with balances; shows first 50 rows; page-size selector (25/50/100/200) and page-number buttons render |
| 10 | Paste a full wristband UUID into the wristbands search | Matching wristband row returned |
| 11 | Navigate to page 2 of wristbands | Next batch of 50 rows loads; page number updates |
| 12 | Change page size to 100 on wristbands | Table re-fetches with 100 rows per page |
| 13 | Type a non-UUID string into wristbands search | Empty results returned (server short-circuits) |
| 14 | Click a UUID row | UUID copied to clipboard |
| 15 | Expand "Generate Codes", generate 5 wristbands | 5 new rows appear in the table, generation list shows UUIDs |
| 16 | Change event status to ENDED via status dropdown | Badge flips, downstream operations blocked |
| 17 | `GET /events/:id/transactions` with invalid page param | 400 `VALIDATION_FAILED` from Zod |
| 18 | `GET /events/:id/wristbands` with invalid pageSize (>200) | 400 `VALIDATION_FAILED` from Zod |
