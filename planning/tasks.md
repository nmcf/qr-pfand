# QR-Pfand — Tasks & Status

_The single backlog: what's shipped and what's next. Behaviour is specified in `spec.md`; the current architecture is in `ai-context/ai-state.md`; the detailed history of the June audit and its remediation is frozen in `docs/history/`._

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

## ✅ Repository hygiene & documentation (done)

Full plan frozen at `docs/history/code-review-remediation-2026-07.md`. Phases 1–4 shipped (PR #3): planning consolidated to `spec.md` + `tasks.md`; `ai-context/` added; README truthed-up; server seed/scripts tidied. Phase 5 (move `client/`+`server/` under `apps/`) is optional and **not planned unless requested**.

---

## 🔜 Next development

Prioritised. **P0** = money-correctness / must-fix before real card payments · **P1** = makes the product spec-complete & operable · **P2** = production hardening & quality. (Derived from the review on 2026-07-26.)

### P0 — money correctness

- ✅ **Stripe lifecycle reconciliation** — webhook now handles `charge.refunded` and `charge.dispute.created` in addition to `payment_intent.succeeded`: it reverses the cash balance idempotently and records a `TOPUP_REVERSAL`, **clamping at a zero balance and flagging any shortfall** the event absorbs (spent-then-refunded case). Logic extracted to `webhooks.service.ts` and unit-tested. _`payment_intent.payment_failed` is a no-op — nothing is credited before success._ Follow-up: a dedicated write-off record + admin surfacing for flagged shortfalls (currently a server log).
- 🔜 **PII lifecycle** — purge encrypted refund bank details after `REFUND_PAID` (retention window); tooling to rotate `PII_ENCRYPTION_KEY` (`v1:` → `v2:` prefix + re-encrypt).

### P1 — spec-complete & operable

- 🔜 **Customer notifications** — no mailer exists. Add an email provider; send a "refund window open" email when an event goes `ENDED` (to bands with an email + cash balance); optionally a top-up receipt. Add a standalone email-registration path for attendees who never top up. (`Wristband.email` already captured at top-up.)
- 🔜 **Real SEPA payouts** — the current export is a convenience `Name/IBAN/BIC/Amount` **CSV**, not a bank-ingestible **pain.001 XML** batch. Generate pain.001 XML (or integrate a payout provider); keep the CSV as a human-readable view.

### P2 — production hardening & quality

- 🔜 **Observability** — error tracking (e.g. Sentry) + minimal request/latency metrics; validate the spec's "<1s debit/credit" target under load (reinstate a load test — k6/artillery; the old `load-test.yml` never existed).
- 🔜 **CD** — CI builds images but doesn't publish/deploy; add registry push on tag, a deploy target, and a DB backup/restore runbook.
- 🔜 **E2E tests** — Playwright happy-path across the money loop: top-up → vendor spend → event ends → refund request → admin payout.
- 🔜 **Client unit coverage** — grow beyond the starter suite (`EventDetail`, `VendorsView`, `CustomerPortal`); optionally a coverage upload (Codecov) in CI.

### 🧭 Decisions (resolve before building)

- **Operator scoping** — any authenticated operator can currently credit any wristband (`requireActiveVendor` only gates the VENDOR role). Intended, or should operators be event-scoped?
- **Auth** — no password reset / refresh token; a JWT just expires and staff re-login. Acceptable for an event tool?
- **Mobile QR camera** — decode is unreliable on mobile browsers; accept keyboard-wedge + manual entry as the supported paths, or invest in native `BarcodeDetector` + a wasm fallback. History: `docs/history/scanner-bug.md`.
