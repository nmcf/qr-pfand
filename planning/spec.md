# QR-Pfand — Specification

_What the system is and the behaviour it must have. Reconciled against the code as of 2026-07-26; where the original V1 spec and the implementation diverged, this describes the **implementation**. History lives in `docs/history/`; current backlog/status is in `tasks.md`; current architecture is in `ai-context/ai-state.md`._

## 1. Overview

QR-Pfand is a closed-loop deposit-return + cashless-payment system for events. Each attendee wears a wristband printed with a QR code that resolves to a unique UUID. That wristband carries **two balances**:

- **Pfand balance (€)** — credit earned by returning reusable cups/cans at drop-off stations. Spendable at vendors during the event; **forfeited when the event ends** (never paid out in cash).
- **Cash balance (€)** — funds the attendee tops up via card/wallet. Spendable at vendors, and **refundable** to a bank account after the event.

Purchases at vendors draw **Pfand first, then Cash**. All money movement is logged as immutable transactions attributed to the acting staff member. Currency is strictly EUR.

## 2. Roles

| Role | Auth | Can do |
|---|---|---|
| **Customer** | none (public UUID) | View a wristband's balances/activity at `/w/:uuid`; top up cash; request a post-event cash refund. The UUID (on the printed QR) is the only identifier. |
| **Operator** | JWT | Credit Pfand for returned items at drop-off stations. |
| **Vendor** | JWT (must be `ACTIVE` + associated with the event) | Debit purchases (Pfand-then-Cash). Actions tracked per vendor. |
| **Admin** | JWT | Create/configure events, generate & export wristband codes, view stats/transactions/wristbands, manage vendors, and settle refunds. |

Staff accounts are created by an Admin. Customers never authenticate.

## 3. Event lifecycle

`DRAFT → ACTIVE → ENDED` (set by an Admin).

- **DRAFT** — event configured; wristbands generated & printed.
- **ACTIVE** — top-ups, credits, and debits are live.
- **ENDED** — all balance mutations freeze; the customer portal switches to the refund-request form; Pfand is forfeited; cash becomes refundable.

Two per-event feature flags gate functionality independently of status:
- `featuresTopUpEnabled` — customer cash top-ups allowed.
- `featuresPaymentsEnabled` — vendor debits allowed.

## 4. Core flows

**4.1 Event setup (Admin).** Create event → set `pfandValuePerItem` and `minTopupAmount` → generate a batch of UUID wristbands → export CSV of QR URLs (`/w/<uuid>`) for the printer.

**4.2 Top-up (Customer).** Open `/w/:uuid` on a phone → enter amount + **email** → pay. In production this is a Stripe Checkout redirect; in non-production a sandbox mock-checkout stands in. On success the **cash balance** is credited and, on the **first** top-up, the payer's email is bound to the wristband (used later to authorise refunds).

**4.3 Item return (Operator).** Scan wristband → enter item count and type (`CUP`/`CAN`) → Pfand balance increases by `pfandValuePerItem × count`, logged under the operator.

**4.4 Purchase (Vendor).** Enter total → scan wristband → system draws **Pfand first, then Cash** within a row-locked transaction; rejects on insufficient funds; logs `PFAND_DEBIT` / `CASH_DEBIT` under the vendor.

**4.5 Post-event cash refund (Customer + Admin).**
1. Event is `ENDED`. Customer opens `/w/:uuid`, submits Full Name + IBAN + BIC + the **email used at top-up**.
2. The request is accepted only if the email matches the one on file (proof of ownership), the band is still `ACTIVE`, and there is a **cash** balance (Pfand is not refundable). Bank details are encrypted at rest; status → `REFUND_REQUESTED` (first-write-wins).
3. Admin reviews pending requests, exports a **SEPA CSV** (payout amount = cash balance only), transfers the money out-of-band, and marks each `REFUND_PAID` — which zeroes the cash balance and records a `REFUND_PAYOUT`.

## 5. Domain model (current)

- **User** — `role` (`ADMIN`/`OPERATOR`/`VENDOR`), `status` (`ACTIVE`/`INACTIVE`/`PENDING`), optional `eventId` (vendors only), timestamps.
- **Event** — `status`, `pfandValuePerItem`, `minTopupAmount`, `featuresPaymentsEnabled`, `featuresTopUpEnabled`, timestamps.
- **VendorEvent** — many-to-many vendor↔event association.
- **Wristband** — `uuid` (PK), `eventId`, `pfandBalance`, `cashBalance`, `status` (`ACTIVE`/`REFUND_REQUESTED`/`REFUND_PAID`), `email` (ownership), encrypted `refundName`/`refundIban`/`refundBic`, timestamps.
- **Transaction** — `type` (`PFAND_CREDIT`/`PFAND_DEBIT`/`CASH_DEBIT`/`TOPUP`/`TOPUP_REVERSAL`/`REFUND_PAYOUT`), `amount` (`Prisma.Decimal`), `operatorId` (FK → User), `deviceId`, unique `paymentReference`, `eventId`, `createdAt`.

All monetary values use `Decimal` (no floats).

## 6. API surface (current)

- **Auth:** `POST /auth/login`, `GET /auth/me`, `GET /auth/users` (Admin), `POST /auth/users` (Admin).
- **Events (Admin):** `POST /events`, `GET /events`, `GET /events/:id`, `POST /events/:id/codes/generate`, `GET /events/:id/codes/export` (CSV), `GET /events/:id/stats`, `GET /events/:id/transactions`, `GET /events/:id/wristbands`, `GET /events/:id/refunds`, `GET /events/:id/refunds/export` (SEPA CSV), `PATCH /events/:id` (feature flags), `PATCH /events/:id/status`.
- **Wristbands (`/codes`):** `GET /:uuid` (public), `POST /:uuid/credit` (Operator/Vendor/Admin), `POST /:uuid/debit` (Vendor/Admin), `POST /:uuid/topup/intent` (rate-limited), `POST /:uuid/refund-request` (rate-limited, email-verified), `POST /:uuid/mark-refunded` (Admin).
- **Payments:** `POST /payments/mock/confirm` (non-production only).
- **Webhooks:** `POST /webhooks/stripe` (signature-verified, idempotent) — credits on `payment_intent.succeeded`; reconciles the cash balance down on `charge.refunded` / `charge.dispute.created` (records a `TOPUP_REVERSAL`, clamped at a zero balance).
- **Vendors (Admin):** `GET /vendors`, `GET /vendors/:id`, `PATCH /vendors/:id`, `GET /vendors/:id/transactions`.
- **Health:** `GET /health`.

## 7. Money-safety invariants (must always hold)

1. **Pfand is never converted to cash** — refund payout and SEPA export use the cash balance only; Pfand is forfeited at event end.
2. **No double-spend** — debits/credits/top-ups mutate a wristband inside `SELECT … FOR UPDATE`; concurrent debits serialise.
3. **Idempotent top-ups** — a payment reference is credited at most once (unique constraint + in-transaction check); the Stripe webhook verifies its signature.
4. **Refund ownership** — a refund request must present the email captured at top-up; first request wins and locks the payout destination.
5. **Payouts are gated** — `mark-refunded` requires Admin and an `ENDED` event.
6. **PII at rest is encrypted** — refund name/IBAN/BIC (AES-256-GCM); decrypted only for the admin refund list and SEPA export.

## 8. Configuration & defaults

| Setting | Default | Notes |
|---|---|---|
| `pfandValuePerItem` | €0.25 (UI default) | € per returned item |
| `minTopupAmount` | €5.00 | minimum top-up |
| item types | `CUP`, `CAN` | credited at `pfandValuePerItem` each |
| currency | EUR | system-wide |

Required env: `DATABASE_URL`, `JWT_SECRET` (always), `PII_ENCRYPTION_KEY` + `STRIPE_WEBHOOK_SECRET` (production), `STRIPE_SECRET_KEY` (real top-ups), optional `CORS_ORIGIN` / `JWT_EXPIRES_IN`.

## 9. Scanner & connectivity

- Continuous connectivity is assumed; no offline mode.
- Wristband input works via: **hardware keyboard-wedge scanners**, **manual UUID entry**, and the **`html5-qrcode`** camera path.
- **Known limitation:** the in-browser camera scanner decodes on laptops but **not reliably on mobile browsers** (multiple libraries tried). Keyboard-wedge and manual entry are the dependable paths on all devices. See `docs/history/scanner-bug.md`.

## 10. Deployment

Single-command stack via Docker Compose: `db` (Postgres) → `migrate` (one-shot `prisma migrate deploy`) → `server` (Fastify API) → `client` (nginx serving the built SPA and reverse-proxying `/api` → server). See `ai-context/ai-state.md` for topology and `README.md` for the quickstart.
