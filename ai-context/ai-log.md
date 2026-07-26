# AI change log

Chronological log of notable agent-driven changes and the reasoning behind them, newest first. Keep entries short: what changed, why, and the PR. Facts about the *current* system live in `ai-state.md`; this file is the *history*.

Format: `## YYYY-MM-DD — title (PR #)` then a few bullets.

---

## 2026-07-26 — Sandbox top-up fix + manual testing guide

- Wrote `planning/testing.md` — step-by-step manual test of every feature (dev mode vs compose), verified end-to-end against a fresh stack.
- **Fix:** the sandbox `/payments/mock/confirm` required VENDOR/ADMIN auth, but `MockCheckout` (the customer) sends no token — so the browser top-up 401'd. It represents the customer completing payment, so it's no longer staff-authenticated (still non-production only; production uses real Stripe + the webhook). Verified: dev-mode top-up now credits cash with no token.
- **DX:** `server` `dev` script now loads `server/.env` via `tsx --env-file=.env`, so `pnpm --filter qr-pfand-server dev` is self-contained (sandbox on, DB + JWT from the file).
- Note: the Docker Compose stack runs `NODE_ENV=production`, so the sandbox is off there — test customer top-up in dev mode (documented in the guide).

## 2026-07-26 — Stripe refund/dispute reconciliation + dev backlog (PR #4, merged)

- Expanded `planning/tasks.md` into a prioritised "Next development" backlog (P0 money-correctness → P2 hardening) from the 2026-07-26 review.
- **P0 fix:** the Stripe webhook only handled `payment_intent.succeeded`, so a refunded/charged-back top-up left phantom cash. Now handles `charge.refunded` + `charge.dispute.created` → reverses the cash balance idempotently as a `TOPUP_REVERSAL`, **clamping at a zero balance and flagging any shortfall** (spent-then-refunded case; the event absorbs it — matches "organiser absorbs fees"). Webhook logic moved into `webhooks.service.ts` and unit-tested (5 new tests; also closes the previously-untested-webhook gap). New enum value via migration `20260726150000`.
- Decision recorded: reversal policy = clamp-at-zero + flag (vs. allowing negative balances).
- _Follow-up left open:_ flagged shortfalls are only a server log — a write-off record + admin view is on the backlog.

## 2026-07-26 — Repo hygiene & docs consolidation (PR #3, merged)

- Collapsed ~430 KB of pre-refactor build transcripts and stale point-in-time docs into two curated files — `planning/spec.md` (what the system is) and `planning/tasks.md` (done vs next) — and froze the originals in `docs/history/` via `git mv`.
- Added `ai-context/` (`ai-state.md`, `agents.md`, `ai-log.md`) so agents can onboard in a minute.
- README truthed-up (dropped the "39 open issues" list; refreshed the Technical Core Pillars; added a Docs & context pointer).
- Server scripts tidied: `seed-admin`/`seed-event` → `prisma/seed.ts` (`pnpm db:seed`); `seed-cash`/`seed-pfand` → `scripts/set-balance.ts`; dead `test-purchase.ts` removed.
- Rationale: `planning/` had become an unnavigable mix of history and live status describing a system that no longer matched the code.

## 2026-07-26 — Compose env + shared-DB test isolation (PR #2)

- Fixed the `docker compose` server service missing `PII_ENCRYPTION_KEY`/`CORS_ORIGIN` — the production server fail-fasts without the PII key, so it crash-looped. Found by actually running `docker compose up`.
- Fixed a flaky CI failure: server integration tests share one Postgres and ran in parallel; `auth.test`'s broad `deleteMany(email contains 'test')` deleted users other suites were using as a transaction `operatorId`, and the **new `operatorId` FK** made their inserts fail. Fix: scope the cleanup + run server tests with `--no-file-parallelism`.

## 2026-07-26 — Code-review remediation (PR #1)

The large pass that took the June audit to done. Highlights:

- **Money/refunds:** refund payout is cash-only (Pfand forfeited); refund-request authenticated via an email captured at top-up, verified in a `FOR UPDATE` transaction (first-write-wins); `markRefunded` gated to Admin + `ENDED`.
- **Security:** scoped Stripe body parser, JWT secret fail-fast + expiry, webhook signature + idempotency (unique `paymentReference`) + event checks, sandbox double-credit closed, CORS allowlist, error-handler no longer leaks internals, login timing-oracle closed, IBAN/BIC validation, CSV-injection sanitising.
- **PII:** refund name/IBAN/BIC encrypted at rest (AES-256-GCM, `lib/pii.ts`).
- **Data model:** unique `paymentReference`, timestamps, indexes, `operatorId` FK; plus a **reconcile migration** for prior `prisma db push` drift (`Event` feature flags, `Transaction.eventId`) that CI caught — this is why the rule is now "migrations only, never db push".
- **Deploy:** rebuilt server/client Dockerfiles + full compose stack + `.env.example`.
- **Tooling:** ESLint + Prettier + Husky + coverage; CI gates on lint/format/typecheck/build/tests.
- **Client:** standardized on TanStack Query, split the 1173-line `AdminPanel`, migrated all tabs off hand-rolled fetching; added a Vitest + RTL starter suite.

## (pre-2026-07) — V1 build

Original build of the system (backend, ledger, portal, terminals, admin, payments, refund flow) captured in `docs/history/V1/` and `docs/history/features/`. Retained for history only; treat `spec.md` / `ai-state.md` as current.
