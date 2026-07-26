# AS-IS State — QR-Pfand

_A point-in-time map of the **implemented** system so an agent can edit it safely. No history here (see `ai-log.md`); no forward plans (see `../planning/tasks.md`); intended behaviour is in `../planning/spec.md`. Last verified 2026-07-26._

## Stack

- **Monorepo:** pnpm workspaces — `client` (`qr-pfand-client`) and `server` (`qr-pfand-server`). Node 22, pnpm 11.8 (CI/Docker).
- **Server:** Fastify 4 + TypeScript, Prisma 5.22 → PostgreSQL, Zod 4 validation, `@fastify/jwt`, `argon2`, `@fastify/rate-limit`, `stripe`. Built with `tsup`; run with `tsx` in dev.
- **Client:** React 18 + Vite 5, TanStack Query 5, React Router 6, `html5-qrcode`, `qrcode.react`, `axios`, PWA plugin.
- **Tooling:** ESLint (flat) + Prettier, Husky + lint-staged, Vitest (server v4, client v2 + RTL/jsdom), GitHub Actions CI.

## Repository layout

```
client/                 Vite SPA (see client/src below)
server/                 Fastify API
  src/
    app.ts              buildApp(): CORS, rate-limit, auth plugin, route registration, error handler, PII-key assert
    index.ts            listen on PORT (0.0.0.0)
    lib/                prisma.ts, stripe.ts (lazy getStripe), vendor-guard.ts (requireActiveVendor), pii.ts (AES-256-GCM)
    plugins/auth.ts     @fastify/jwt + `authenticate` / `requireRole` decorators
    modules/            auth, events, payments, webhooks, vendors, wristbands  (each: *.routes.ts, *.service.ts, *.schema.ts)
    tests/              auth, wristbands, concurrency, refunds, webhooks  (Vitest + supertest; run SERIALLY)
  prisma/               schema.prisma, migrations/, (planned) seed.ts
client/src/
  api/                  adminHooks.ts (TanStack Query for admin), events.ts, vendors.ts, wristbands.ts, vendorErrors.ts
  components/           terminals + portal; components/admin/ = EventsDashboard, VendorsView, EventDetail
  context/AuthContext   JWT/session
  hooks/                useScannerListener (keyboard-wedge)
  lib/                  device.ts, uuid.ts (isUuid/extractUuid), transactionFormat.ts
  App.tsx / main.tsx    routes + QueryClientProvider/Router
planning/               spec.md, tasks.md          docs/history/  frozen snapshots
```

## Server API (route prefixes registered in `app.ts`)

`/auth` · `/events` · `/codes` (wristbands) · `/payments` · `/webhooks` · `/vendors` · `GET /health`.
Full endpoint list is in `../planning/spec.md` §6. Key guards:
- `fastify.authenticate` (JWT) + `fastify.requireRole(...)` decorators (`plugins/auth.ts`).
- `requireActiveVendor` (`lib/vendor-guard.ts`) — for VENDOR tokens, checks the user is `ACTIVE`; ADMIN bypasses.
- Global error handler: Zod → 400 `VALIDATION_FAILED`; explicit <500 relayed; else logged + generic `INTERNAL_SERVER_ERROR`.
- `buildApp()` calls `assertPiiKey()` when `NODE_ENV=production` (fail-fast).

## Client routes (`App.tsx`)

`/w/:uuid` (CustomerPortal, public) · `/payment/mock-checkout` (sandbox) · `/staff/login` · `/staff/operator` · `/staff/vendor` · `/staff/admin`. Staff routes wrapped in `ProtectedRoute` (role-gated). `QueryClientProvider` + `AuthProvider` wrap the app.

## Data model (Prisma → Postgres)

`User`, `Event`, `VendorEvent`, `Wristband`, `Transaction` — fields per `spec.md` §5. DB-level facts:
- `Transaction.paymentReference` **unique** (top-up idempotency backstop).
- Indexes: `Wristband(eventId)`, `Transaction(eventId)`, `Transaction(wristbandUuid, createdAt)`.
- `Transaction.operatorId` → `User.id` FK (`onDelete: SetNull`).
- `Wristband.refundName/refundIban/refundBic` hold **ciphertext** (`v1:iv:tag:ct`).
- Money columns are `Decimal`. Migrations are the source of truth — **never `prisma db push`**.

## Critical flows (how the money moves)

- **Debit (purchase):** `wristbands.service.debitPurchase` — `SELECT … FOR UPDATE` the wristband, verify status/event/funds, draw **Pfand then Cash**, write `PFAND_DEBIT`/`CASH_DEBIT`. Route also checks `featuresPaymentsEnabled`.
- **Credit (return):** `creditPfand` — FOR UPDATE, `pfandBalance += pfandValuePerItem × count`, write `PFAND_CREDIT`.
- **Top-up:** `POST /codes/:uuid/topup/intent` (Zod requires `amount` + `email`, rate-limited) → prod: Stripe Checkout (`customer_email` + `metadata.email`); non-prod: in-memory sandbox intent → `POST /payments/mock/confirm`. Cash credited + **email bound on first top-up only** in the webhook / `confirmSandboxIntent`.
- **Webhook (`/webhooks/stripe`):** route verifies the signature, then hands the event to `webhooks.service.ts` (`processStripeEvent`). `payment_intent.succeeded` → credit (FOR UPDATE + `event ACTIVE` + `featuresTopUpEnabled` + idempotency on `paymentReference`). `charge.refunded` / `charge.dispute.created` → `applyTopupReversal`: reverse the cash balance (idempotent per refund/dispute id), record a `TOPUP_REVERSAL`, **clamp at zero** and log any shortfall. Logic is in the service so it's unit-tested (`tests/webhooks.test.ts`) without Stripe signing.
- **Refund request:** `requestRefund` — FOR UPDATE, event `ENDED`, band `ACTIVE`, **email matches the one on file** (generic `EMAIL_VERIFICATION_FAILED` on mismatch/absent), cash > 0, encrypt + store bank details, status → `REFUND_REQUESTED` (first-write-wins).
- **Refund payout:** Admin `mark-refunded` — FOR UPDATE, band `REFUND_REQUESTED`, event `ENDED`; payout = **cash only**, zero cash, write `REFUND_PAYOUT`. SEPA CSV export (`/events/:id/refunds/export`) decrypts + sanitises, Amount = cash only.

## Deployment

`docker compose up --build` → `db` (Postgres, healthchecked) → `migrate` (one-shot `prisma migrate deploy`, `service_completed_successfully` gate) → `server` (Fastify :3000) → `client` (nginx :8080, serves the built SPA, reverse-proxies `/api/*` → `server:3000` stripping `/api`). Server image: `node:22-alpine` + openssl, `pnpm deploy` self-contained bundle with the Prisma client generated in.

## Known limitations

- In-browser **camera** QR decode is unreliable on mobile; keyboard-wedge + manual UUID entry are the dependable paths (`docs/history/scanner-bug.md`).
- Refund PII is encrypted but has no retention/deletion or key-rotation tooling yet.
- Client test coverage is a starter set (~15%).
