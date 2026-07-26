# QR-Pfand — Tasks & Status

_The single backlog: what's shipped and what's next. Behaviour is specified in `spec.md`; the current architecture is in `ai-context/as-state.md`; the detailed history of the June audit and its remediation is frozen in `docs/history/`._

Legend: ✅ done · 🔜 next · 🧭 optional/later

---

## ✅ Done

### Product (V1 build)
- ✅ Backend: Fastify + TypeScript + Prisma (PostgreSQL); JWT auth; roles `ADMIN`/`OPERATOR`/`VENDOR`.
- ✅ Data model: `User`, `Event`, `VendorEvent`, `Wristband`, `Transaction`.
- ✅ Event setup: create event, configure `pfandValuePerItem` / `minTopupAmount`, generate wristband batches, **CSV export** of QR URLs.
- ✅ Dual-wallet ledger: Pfand + Cash; **debit draws Pfand-then-Cash**; row-locked (`SELECT … FOR UPDATE`) double-spend protection.
- ✅ Item return (Operator): credit Pfand by item count/type (`CUP`/`CAN`).
- ✅ Cash top-up: Stripe Checkout (prod) + sandbox mock-checkout (non-prod); webhook credits cash.
- ✅ Customer portal (`/w/:uuid`): balances, recent activity, top-up, refund request.
- ✅ Staff terminals: Operator return terminal, Vendor checkout terminal, Admin panel.
- ✅ Wristband scanning: hardware keyboard-wedge, manual UUID entry, `html5-qrcode` camera.
- ✅ Event lifecycle `DRAFT/ACTIVE/ENDED` + per-event feature flags (`featuresTopUpEnabled`, `featuresPaymentsEnabled`).
- ✅ Admin: event stats, paginated transactions & wristbands, vendor management, refunds list + **SEPA CSV export**, mark-refunded.

### Security & correctness remediation (June audit → PR #1)
- ✅ Scoped the Stripe JSON body parser (was globally breaking all POST/PUT/PATCH).
- ✅ Removed hardcoded JWT fallback secret; fail-fast if `JWT_SECRET` missing.
- ✅ Webhook: signature-verified, event-`ACTIVE`/top-up-enabled checks, TOCTOU double-credit closed (`FOR UPDATE` + unique `paymentReference`).
- ✅ Sandbox top-up double-credit race closed; mock-confirm disabled in production.
- ✅ CSV injection sanitised in the SEPA export.
- ✅ **Refund correctness:** payout is **cash-only** (Pfand forfeited); `markRefunded` requires `ENDED`; `requestRefund` TOCTOU closed.
- ✅ **Refund auth:** email captured at top-up and required (matched) at refund time; rate-limited; first-write-wins.
- ✅ Vendor `eventId` validated on user create; login timing-oracle closed; JWT expiry; CORS allowlist; error handler no longer leaks internals; IBAN/BIC format validation; password policy `min(8)`.
- ✅ **PII encrypted at rest** (AES-256-GCM) for refund name/IBAN/BIC.

### Data model hardening (PR #1)
- ✅ Unique constraint on `Transaction.paymentReference`; timestamps on all models; indexes (`Wristband.eventId`, `Transaction[wristbandUuid, createdAt]`); `operatorId` FK.
- ✅ Reconcile migration for prior `db push` drift (`Event` feature flags, `Transaction.eventId`) so a fresh `migrate deploy` matches the schema.

### Deploy / infra (PR #1 + #2)
- ✅ Working `server/Dockerfile` (self-contained bundle, Prisma client generated in, `node:22-alpine` + openssl).
- ✅ `client/Dockerfile` + nginx (SPA + `/api` reverse proxy).
- ✅ Full `docker-compose.yml` (db → migrate → server → client) + `.env.example`; verified boots end-to-end.
- ✅ Compose passes `PII_ENCRYPTION_KEY`/`CORS_ORIGIN` to the server (PR #2).

### Tooling / CI (PR #1)
- ✅ ESLint (flat config) + Prettier + `eslint-config-prettier`; `--max-warnings 0` enforced.
- ✅ Husky + lint-staged pre-commit; Vitest coverage.
- ✅ CI: install → prisma generate → lint → format:check → typecheck → build → client tests → migrate → server tests (Node 22 / pnpm 11.8).

### Client architecture (PR #1)
- ✅ Standardised the client on **TanStack Query**; split the 1173-line `AdminPanel` into focused components; migrated all admin tabs off hand-rolled fetching (removes swallowed errors + stale-response races).
- ✅ Deduped helpers (`lib/transactionFormat`, `lib/uuid`); fixed `OperatorTerminal` auto-clear timeout race.

### Tests (PR #1 + #2)
- ✅ Server: auth, wristband ledger, concurrency, full refund flow (24 tests); shared-DB isolation fixed (scoped cleanup + serial run).
- ✅ Client: Vitest + RTL + jsdom starter suite (device, uuid, scanner listener, api client, CheckoutForm, EventsDashboard, TransactionsTab).

---

## 🔜 Next — repository hygiene & documentation (this cleanup effort)

Tracked in detail in `review.md` (being retired into this file). Phase 1 (this doc + `spec.md`; retiring transcripts to `docs/history/`) is **in progress**.

- 🔜 **Phase 2 — `ai-context/`:** write `as-state.md` (current architecture), `agents.md` (operating manual + money-safety invariants + "read these first"), and seed `ai-log.md` (dated entries for PRs #1/#2). Optionally mirror `agents.md` as a root `AGENTS.md`/`CLAUDE.md`.
- 🔜 **Phase 3 — README truth-up:** replace the stale "39 open issues" section with a Project-status pointer to this file; refresh the Technical Pillars (cash-only + email-verified refunds, PII at rest, compose deploy); link `ai-context/` for contributors.
- 🔜 **Phase 4 — server scripts:** consolidate `seed-*.ts` into `server/prisma/seed.ts` (`prisma db seed`) + a `db:seed` script; delete/relocate the dead `server/test-purchase.ts`; decide on `opencode.json`.
- 🧭 **Phase 5 — layout (optional):** move `client/`+`server/` under `apps/` per monorepo convention (touches workspace file, Dockerfiles, compose, CI).

## 🔜 Standing follow-ups (product / ops)

- 🔜 **PII lifecycle:** GDPR retention/deletion policy for refund bank details after payout; `PII_ENCRYPTION_KEY` rotation tooling (the `v1:` ciphertext prefix is the hook for a `v2:`).
- 🔜 **Client test coverage:** grow beyond the starter suite (esp. `EventDetail`, `VendorsView`, `CustomerPortal`); optionally add a coverage upload (e.g. Codecov) to CI.
- 🧭 **Customer comms:** `Wristband.email` is captured at top-up but unused — could power top-up receipts and "refund window open" notifications (a spec'd V1 intent not yet built).
- 🧭 **Mobile QR scanner:** camera decode still unreliable on mobile browsers; revisit (e.g. native `BarcodeDetector` + ZXing/wasm fallback) or accept keyboard-wedge + manual entry as the supported paths. History: `docs/history/scanner-bug.md`.
