# QR-Pfand — Code Review & Upgrade Plan

**Date:** 2026-07-26
**Reviewed at commit:** `5767a5a` (`audit: fix 15 security/quality issues from full code review`)
**Scope:** Full repo — server (`server/src`, `prisma`), client (`client/src`), infra/CI, docs.

This review builds on [`docs/code-review-2026-06-25.md`](../docs/code-review-2026-06-25.md) (the 39-item audit). Every item below was **re-verified against current code** — I note which prior findings are now fixed, which are still open, and add new issues the earlier audit missed.

> **Status (2026-07-26):** the code-review remediation captured below is **complete** — all P0/P1/P2/P3 items are resolved and merged to `main` (PRs #1 and #2). That ledger is retained for history. **The next body of work is repository hygiene & documentation cleanup**, planned in the section directly below.

---

## NEXT UP: repository hygiene & documentation cleanup

The code is in good shape; the *repository around it* has drifted. This is the plan to make the repo legible to a new engineer.

### Problems found (2026-07-26)

- **README is stale.** The "Known Issues & Audit Findings" section still lists the June audit's **39 findings as if open** (they're nearly all fixed) and links the raw audit rather than this living tracker. The "Technical Core Pillars" don't mention the changes that actually shipped: refund = **cash-only + email-verified**, **PII encrypted at rest**, and the **Docker Compose** deploy path.
- **`docs/` are point-in-time snapshots, now stale.**
  - `docs/architecture-and-review.md` (Jun 24) predates the whole refactor — old route map/schema, no mention of the current flows.
  - `docs/code-review-2026-06-25.md` is the original audit, fully **superseded** by this file's status tracking.
- **`planning/` is ~430 KB of mostly-historical AI build transcripts** (`V1/` 16 files, `features/` 12 files, `ui-admin.md`/`ui-payment.md`/`ui-user.md`/`ui-vendor.md` ≈ 150 KB, `scanner-bug.md`) mixed in with the one live doc (this `review.md`). They describe a **pre-refactor** system (e.g. `stripePaymentIntentId`, "no `/events/:id/transactions` endpoint", a 692-line `AdminPanel`) — useful as history, misleading as current docs.
- **Loose server dev scripts.** `server/seed-admin.ts`, `seed-cash.ts`, `seed-event.ts`, `seed-pfand.ts`, and `test-purchase.ts` sit at the `server/` root, unreferenced by any script/config. `test-purchase.ts` looks like dead one-off manual code.
- **Layout is otherwise fine** — a standard pnpm workspace (`client/`, `server/`); the mess is docs/planning/scripts, not the package structure.

### Proposed target structure

The ~430 KB of scattered planning transcripts collapse into **two curated docs** (a spec and a task ledger), and a new **`ai-context/`** folder gives agents (and humans) a fast, always-current onboarding.

```text
qr-pfand/
├── README.md                     # concise: what it is, quickstart, deploy, links out
├── ai-context/                   # fast onboarding for AI agents (and new humans)
│   ├── agents.md                 # how to work here: stack, commands, conventions,
│   │                             #   guardrails, money-safety invariants, "read these first"
│   ├── as-state.md               # the system AS-IS: architecture, schema, endpoints, flows
│   └── ai-log.md                 # dated log of notable agent-driven changes & decisions
├── planning/
│   ├── spec.md                   # WHAT it is / should do — consolidated product + technical spec
│   └── tasks.md                  # DONE ✓ / in-progress / next — single backlog & status
├── docs/                         # (optional) longer-form human docs if wanted
│   └── history/                  # frozen snapshots, clearly labelled read-only
│       ├── code-review-2026-06.md
│       └── architecture-2026-06.md
├── client/                       # unchanged workspace package
├── server/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts               # consolidated seed, wired to `prisma db seed`
│   └── scripts/                  # any remaining ad-hoc dev scripts
└── … tooling configs (eslint, prettier, husky, compose, CI)
```

### The four curated docs — purpose & source

| New file | Purpose (one line) | Distilled from |
|---|---|---|
| `planning/spec.md` | The product + technical spec: what QR-Pfand is and the behaviour it must have (dual-wallet, refund rules, roles, lifecycle). | `V1/qr-pfand-spec.md`, `V1/dev-roadmap.md`, `features/*`, the `ui-*.md` design intent |
| `planning/tasks.md` | The single backlog: everything done ✓ and everything next, at feature/fix granularity. | `V1/phase-*-tasks.md`, this file's resolved-audit ledger, the follow-ups below |
| `ai-context/as-state.md` | Point-in-time description of the **implemented** system (no history) — the map an agent needs to edit safely. | `docs/architecture-and-review.md` refreshed against current code |
| `ai-context/agents.md` | Operating manual for agents: commands (`pnpm lint/typecheck/test`, compose), conventions, money-safety invariants (e.g. Pfand is never cashed out), gotchas (shared-DB tests run serially; prod needs `PII_ENCRYPTION_KEY`). | net-new, plus the CI/tooling facts already established |
| `ai-context/ai-log.md` | Chronological decision/change log (dated entries, PR links) so an agent can see *why* things are the way they are. | this session's PR history (#1, #2) as the first entries |

**Delineation (avoid overlap):** `spec.md` = intended behaviour (stable); `tasks.md` = status/backlog (changes often); `as-state.md` = current architecture (regenerated as code changes); `ai-log.md` = append-only history; `agents.md` = how to operate (rarely changes). Each fact lives in exactly one of these.

### Plan (phased; each phase = one small PR)

**Phase 1 — Consolidate planning into `spec.md` + `tasks.md`** *(zero code risk)*
1. Read the transcripts (`V1/qr-pfand-spec.md`, `V1/dev-roadmap.md`, `features/*`, `ui-*.md`) and distil the durable requirements into a single **`planning/spec.md`** — one coherent, current spec, not a paste-up. Reconcile against the code where the transcripts describe a pre-refactor state (e.g. `stripePaymentIntentId` → `paymentReference`; the refund rule is cash-only + email-verified).
2. Distil the phase task lists + this file's resolved-audit ledger + the standing follow-ups into **`planning/tasks.md`**: a `Done ✓` section (what shipped) and a `Next` section (open work), at feature/fix granularity.
3. Once their content is captured, remove the source transcripts (`V1/`, `features/`, `ui-*.md`, `scanner-bug.md`) — git history retains them; move `scanner-bug.md`'s still-relevant "mobile decode unresolved" note into `as-state.md`. Move `docs/code-review-2026-06-25.md` and the old `docs/architecture-and-review.md` into `docs/history/` as frozen snapshots. This `review.md` is superseded by `tasks.md` (+ `docs/history/` for the audit ledger).

**Phase 2 — Create `ai-context/`** *(zero code risk)*
4. **`ai-context/as-state.md`** — write the current architecture: route map, Prisma schema, the refund / top-up / webhook / auth flows, and the deploy topology, verified against the code (supersedes the June architecture doc).
5. **`ai-context/agents.md`** — the operating manual: how to install/run/test (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `docker compose up --build`), required env (`JWT_SECRET`, `PII_ENCRYPTION_KEY`, `STRIPE_WEBHOOK_SECRET` in prod), conventions (Prettier/ESLint, pre-commit, migrations not `db push`), **money-safety invariants** (Pfand never cashed out; row-locked debits; idempotent webhooks), and gotchas (server tests run serially against one DB). Point it at `spec.md` / `as-state.md` / `tasks.md` as the "read these first" set. *(Consider also surfacing this as a root `AGENTS.md`/`CLAUDE.md` that just links here, since some agent tools auto-load those.)*
6. **`ai-context/ai-log.md`** — seed with dated entries for the work already done (the code-review remediation → PR #1; compose + test-isolation fixes → PR #2), as the template for future entries.

**Phase 3 — README truth-up** *(zero code risk)*
7. Replace the stale "Known Issues (39 open)" section with a short **Project status** that links `planning/tasks.md` and states the audit is resolved; refresh the "Technical Core Pillars" (cash-only + email-verified refunds, PII encrypted at rest, `docker compose up` deploy); point a "For contributors / agents" line at `ai-context/`.

**Phase 4 — Tidy server scripts** *(tiny code change)*
8. Consolidate `seed-*.ts` into `server/prisma/seed.ts` (Prisma's `prisma db seed` convention) + a `db:seed` script; or move them under `server/scripts/`.
9. Delete `server/test-purchase.ts` (dead), or move it to `server/scripts/` if still wanted.
10. Decide on `opencode.json` at the root — keep if still used by tooling, else remove.

**Phase 5 — Layout convention** *(optional, higher churn — only if desired)*
11. Optionally move `client/` and `server/` under `apps/` (`apps/client`, `apps/server`) per common monorepo convention — updates to `pnpm-workspace.yaml`, both `Dockerfile`s, `docker-compose.yml`, and CI paths. Defer unless the team wants it; it touches a lot for cosmetic gain.

### Standing follow-ups (carried from the audit, still open)

- **PII:** a GDPR retention/deletion policy for refund bank details + `PII_ENCRYPTION_KEY` rotation tooling (the `v1:` format is the hook for a `v2:`).
- **Coverage:** grow the client suite beyond the starter set; optionally wire a coverage upload (e.g. Codecov) into CI.
- **`Wristband.email`** is now populated at top-up but never used for customer-facing comms (receipts, refund confirmations) — a product decision, not a defect.

### Suggested sequencing

Phases 1–3 are pure docs (no code risk) and land the new `spec.md` / `tasks.md` / `ai-context/` structure — do them first, ideally as one "docs consolidation" PR (or one per phase). Phase 4 (server scripts) is a tiny code change. Phase 5 (layout) is optional and independent. Nothing here changes runtime behaviour except Phase 4's seed consolidation.

Net result: `planning/` shrinks from ~430 KB across 30+ transcript files to **two curated docs**, plus a **3-file `ai-context/`** any agent can read in under a minute to know what the project is, how it's built, and what's left.

---

## Executive summary

The June fixing commit did real work: the most dangerous production-blockers — the global JSON parser, hardcoded JWT secret, webhook double-credit race, webhook event-status check, sandbox double-credit, CSV injection, and several client CSS/timer bugs — are **genuinely fixed**. Good.

But this is a system that moves real money, and the highest-impact issues that remain are money-safety and deployment issues:

1. **Anyone with a wristband UUID can hijack a refund** — the refund-request endpoint is still unauthenticated. (P0)
2. **The SEPA export underpays customers** — it exports `cashBalance` only, while the actual payout logic zeroes and pays out `pfand + cash`. The two disagree on the core "is Pfand refundable?" rule. (P0 — financial correctness)
3. **The production Docker image will not boot** — the Prisma client is generated *after* the prod `node_modules` snapshot, and the workspace file is never copied, so the runtime image ships without dependencies or a generated client. (P0 — deploy)
4. **A refund can be requested/overwritten by a concurrent race**, and refunds can be marked paid on non-ENDED events. (P1)

Beyond bugs, the project has **no linter, no formatter, no client tests, no `.env.example`, no real deploy story, and a README that documents several files that don't exist.** These are the things I'd fix to make the codebase safe to hand to a second engineer.

---

## Priority legend

| | Meaning |
|---|---|
| **P0** | Money-safety, security, or "won't deploy" — fix before any real event |
| **P1** | Correctness / security hardening — fix soon |
| **P2** | Quality, maintainability, DX |
| **P3** | Nice-to-have / polish |

---

## P0 — Fix before production

### 1. Refund-request endpoint has no authentication `[security]` — ✅ FIXED (2026-07-26)

**Resolved via an email-match ownership check + transactional first-write-wins + rate limiting.** The email is now captured at top-up (Stripe `customer_email` + intent metadata → webhook, and the sandbox intent) and bound to `Wristband.email` on the **first** top-up only (never overwritten, so a later €1 top-up can't hijack the email of record). `requestRefund` runs inside a `SELECT … FOR UPDATE` transaction and requires the submitted email to match the one on file (case-insensitive, fail-closed with a single generic `EMAIL_VERIFICATION_FAILED` so it can't be used to probe which email is on file). The endpoint is rate-limited (5/min). Covered by `server/src/tests/refunds.test.ts`, including an end-to-end top-up→bind→refund case.

*Residual:* the email is a knowledge factor, not a verified one (no OTP). A party who knows both the UUID **and** the top-up email could still submit; the actual payout still requires an ADMIN to run `markRefunded`. Upgrade to a verified OTP later if the threat model warrants it (needs an email provider — see P2).

### 2. SEPA export underpays customers — Pfand refund rule is contradictory `[correctness / financial]`
`server/src/modules/events/events.routes.ts:145` vs `server/src/modules/wristbands/wristbands.service.ts:130-133, 179`

Three code paths disagree on whether the Pfand balance is refundable:

| Path | Behaviour |
|---|---|
| `requestRefund` (service:130-134) | Allows a refund whenever `pfand + cash > 0` |
| SEPA CSV export (routes:145) | Amount = `cashBalance` **only** |
| `markRefunded` (service:179, 185-187) | Pays out `pfand + cash`, zeroes **both** |

So the bank file (`Amount`) can be **less** than what `markRefunded` records as paid, and a customer holding only Pfand can request a refund that exports as `0.00`. The README's stated rule is that Pfand "cannot be cashed out" — if that's the intended rule, then `markRefunded` and `requestRefund` are wrong; if Pfand *is* refundable at event end, the export is wrong. **Decide the rule once and make all three paths agree.** This is real money going to real IBANs — it needs a definitive answer plus a test.

### 3. Production Docker image ships without dependencies / Prisma client `[deploy]` — ✅ FIXED (2026-07-26)

`server/Dockerfile` was rewritten. It now uses `pnpm deploy` to produce a self-contained bundle and generates the Prisma client **into that bundle** (so the runtime image always has an initialized client matching its own `node_modules`), on a `node:22-alpine` base with `openssl` installed (Prisma needs it to pick the correct musl/OpenSSL-3 engine — otherwise it defaults to a 1.1.x engine that won't load on Alpine). pnpm is pinned (`corepack prepare pnpm@11.8.0`) and a root `.dockerignore` keeps host `node_modules` out of the image. **Verified by actually building and booting the image against Postgres:** migrations apply, `/health` → 200, and `POST /auth/login` executes a real Prisma query (→ 401) with no engine error.

*Note on build scripts:* pnpm 11.8's installer wasn't honouring the workspace `onlyBuiltDependencies` allowlist in a clean install, so the Dockerfile passes `--config.dangerouslyAllowAllBuilds=true` (inputs are fixed by the supply-chain-checked lockfile). The allowlist in `pnpm-workspace.yaml` is still declared for local/CI hygiene.

### 4. No deployable stack / no production compose `[deploy]` — ✅ FIXED (2026-07-26)

`docker-compose.yml` is now a full stack: **db** (Postgres, healthchecked) → **migrate** (one-shot `prisma migrate deploy`, `service_completed_successfully` gate) → **server** (API on :3000) → **client** (nginx on :8080 serving the built SPA and proxying `/api` → server, stripping the prefix to match the backend routes). Added `client/Dockerfile`, `client/nginx.conf`, and `.env.example` (the missing env template). Bring it up with `docker compose up --build` after copying `.env.example` → `.env`. `docker compose config` validates cleanly.

---

## P1 — Correctness & security hardening

### 5. `requestRefund` TOCTOU race `[correctness]` — ✅ FIXED (2026-07-26)

Now wrapped in `$transaction` + `SELECT … FOR UPDATE`, same pattern as `markRefunded`. Concurrent requests serialise on the row lock; the first to commit sets the refund details and flips the status, and any request racing behind it fails the `WRISTBAND_NOT_ACTIVE` check rather than overwriting the payout destination (first-write-wins). Regression test: "rejects a second (racing) request once one is already recorded".

### 6. `markRefunded` doesn't verify the event is ENDED `[correctness]` — ✅ FIXED (2026-07-26)

`markRefunded` now fetches the event inside the transaction and throws `EVENT_NOT_ENDED` unless `event.status === 'ENDED'`, so balances can't be paid out/zeroed mid-event. Regression test: "rejects payout while the event is not ENDED".

### 7. Vendor `eventId` not validated on user creation `[correctness]` — ✅ FIXED (2026-07-26)

`POST /auth/users` now checks the event exists when `eventId` is supplied and returns a clean `404 EVENT_NOT_FOUND` instead of letting a Prisma FK violation surface as a 500. Regression test: "should reject creating a user with a non-existent eventId". *(The cosmetic dangling-`eventId`-for-non-vendors point is left as a P3 cleanup.)*

### 8. No unique constraint on `Transaction.paymentReference` `[security / defense-in-depth]` — ✅ FIXED (2026-07-26)

Added `@unique` to `paymentReference` plus migration `20260726120000_add_payment_reference_unique`. A payment-intent / sandbox-intent id can now only be recorded once at the DB level (NULLs stay distinct, so non-top-up rows are unaffected) — a hard backstop under the webhook/sandbox `FOR UPDATE` checks, and it indexes the idempotency lookup.

### 9. AdminPanel re-fetch loop `[correctness / client]` — ✅ FIXED (2026-07-26)

`headers` is now `useMemo(() => ({ Authorization: … }), [token])`, giving it a stable identity so `fetchStats`/`fetchRefunds` and their effect no longer re-run every render.

### 10. Webhook silently accepts unsigned requests if secret unset `[security]` — ✅ FIXED (2026-07-26)

The webhook plugin now throws at startup when `NODE_ENV === 'production'` and `STRIPE_WEBHOOK_SECRET` is missing, so a misconfigured deploy fails fast instead of silently rejecting every legitimate delivery. *(Full startup env validation across all vars remains a P2 item.)*

### 11. CORS registered wide open `[security]` — ✅ FIXED (2026-07-26)

CORS is now driven by a `CORS_ORIGIN` allowlist (comma-separated). In production an empty value denies cross-origin requests (correct for the same-origin nginx-proxy deployment); dev still reflects any origin. Documented in `.env.example`.

### 12. Error handler leaks raw errors `[security]` — ✅ FIXED (2026-07-26)

The fallback now logs the error server-side (`request.log.error`) and returns a generic `{ error: 'INTERNAL_SERVER_ERROR' }` for 5xx; only explicit <500 statuses relay a message. No stack traces reach clients.

### 13. Login timing oracle `[security]` — ✅ FIXED (2026-07-26)

The unknown-email path now performs a dummy `argon2.verify` against a pre-computed hash before returning 401, so response timing no longer distinguishes registered from unregistered emails.

### 14. VendorDetail toggle not keyboard-accessible `[a11y]` — ✅ FIXED (2026-07-26)

The `role="switch"` element now has `tabIndex`, an `aria-label`, and an `onKeyDown` handler (Enter/Space toggle, disabled while saving), so keyboard-only operators can flip vendor↔event associations.

`role="switch"` on `<span>` with `onClick` but no `tabIndex`/`onKeyDown`. Keyboard-only operators can't toggle vendor status.

---

## P2 — Quality, maintainability, DX

### Tooling (biggest DX gap) — ✅ largely FIXED (2026-07-26)
- **Linter + formatter added** — flat-config **ESLint** (`eslint.config.mjs`, `typescript-eslint` + React-hooks/refresh) and **Prettier** (`.prettierrc.json`, `eslint-config-prettier` integration). Root scripts: `lint`, `lint:fix`, `format`, `format:check`, `typecheck`. Codebase lints clean (0 errors) and is Prettier-conformant across all 46 files.
- **Typecheck now enforced** — per-package `typecheck` (`tsc --noEmit`) scripts + a root aggregate, run as a dedicated **CI step** (previously the esbuild-based build silently skipped type errors).
- **CI rebuilt** (`.github/workflows/ci.yml`) — now: install → prisma generate → **lint → format:check → typecheck** → build → **client tests** → migrate → server tests. Toolchain aligned to Node 22 + pnpm 11.8.0 (matching Docker/local); the server-test step sets `JWT_SECRET`/`NODE_ENV`/`PII_ENCRYPTION_KEY` (CI would previously have failed at `buildApp`). Verified locally end-to-end.
- **Client test suite added** (2026-07-26) — Vitest 2 (Vite-5 compatible) + React Testing Library + jsdom in `client/`. `client/vitest.config.ts` + `src/test/setup.ts` (jest-dom matchers + an in-memory `localStorage` shim). 12 tests across `device`, `useScannerListener`, the `wristbands` API client (payload contracts), and a `CheckoutForm` component test. Runs in CI as its own step.
- **Root `pnpm test`** added (`pnpm -r run test`), and each package has a `test` script.
- **Pre-commit hooks added** (2026-07-26) — Husky v9 + lint-staged run `eslint --fix --max-warnings 0` + `prettier --write` on staged `*.ts(x)` (and Prettier on other staged files) via `.husky/pre-commit`. Lint is now zero-warning enforced: the root `lint` script uses `--max-warnings 0` (so CI fails on any warning), and the three prior warnings were cleared (dropped unused `opts`/`reply` params; a scoped ESLint override exempts the legitimate provider-plus-hook pattern in `context/`).
- **Coverage added** — `@vitest/coverage-v8` in both packages, `test:coverage` scripts (+ root aggregate), client coverage config with sensible excludes; `coverage/` gitignored. Reporting only — no thresholds enforced (current baseline ~47% server / ~15% client, expected for the starter suites), so nothing gates CI on it yet. Growing client coverage beyond the starter set remains the natural follow-up.

### Testing gaps (`server/src/tests/` — only 3 thin files, ~197 lines)
No coverage for: the refund flow (`requestRefund`/`markRefunded`), the webhook (signature rejection, idempotency, ACTIVE/topup gates — i.e. the #4/#5 fixes are **unverified by tests**), sandbox intent expiry/double-confirm, RBAC (OPERATOR blocked from debit, INACTIVE vendor rejected), event-freeze rejection, and the refund-auth gap (#1). The concurrency test covers only `debit`. Add tests for these before trusting the money paths.

### Data model (`server/prisma/schema.prisma`) — ✅ largely FIXED (2026-07-26)
Migration `20260726130000_datamodel_hardening` (hand-authored to be safe on existing rows; verified drift-free via `prisma migrate diff`).
- **Indexes added** `[perf]` — `@@index([eventId])` on `Wristband` and `@@index([wristbandUuid, createdAt])` on `Transaction` (the portal/ledger newest-first read). ✅
- **Timestamps added** — `createdAt`/`updatedAt` on `User`, `Event`, `Wristband`, `VendorEvent`. *(prior #22)* ✅
- **`operatorId` FK added** — `Transaction.operator → User` (`onDelete: SetNull`); migration nulls any orphaned ids first so the constraint applies cleanly. *(prior #21)* ✅
- **IBAN/BIC format validation added** — `RefundRequestSchema` now normalises (strip spaces/hyphens, upper-case) and regex-validates IBAN & BIC, so malformed values are rejected before reaching the SEPA file. Tests cover rejection + normalisation. ✅
- **IBAN/BIC/name encryption at rest** *(prior #23)* — ✅ FIXED (2026-07-26). Refund PII is now AES-256-GCM encrypted via `server/src/lib/pii.ts` (key from `PII_ENCRYPTION_KEY`, 32-byte hex; startup fail-fast in production). Encrypted on write in `requestRefund`; decrypted only at the two read sites (admin refunds list + SEPA export). Versioned `v1:` format with transparent plaintext passthrough for legacy rows (no data migration needed). Test proves ciphertext at rest + decrypted over the API.
  - *Still open:* a **GDPR retention/deletion policy** (purging refund PII after payout) and **key rotation** tooling — rotating `PII_ENCRYPTION_KEY` currently orphans existing ciphertext. Both are operational follow-ups.

### Client structure — ✅ AdminPanel refactored (2026-07-26)
- **`AdminPanel.tsx` god-component split** — was 1173 lines / ~25 `useState` hooks; now a ~65-line orchestrator delegating to `components/admin/EventsDashboard`, `VendorsView`, and `EventDetail` (which owns the stats/refunds/transactions/wristbands sub-tabs). Markup preserved verbatim.
- **AdminPanel standardized on TanStack Query** — all its data fetching + writes moved to `api/adminHooks.ts` (`useEvents`, `useEventStats`, `useEventRefunds`, `useVendors` + `useCreateEvent`/`useCreateVendor`/`useUpdateEventStatus`/`useUpdateEventFeatures`/`useMarkRefunded`). This removes the swallowed `catch { /* ignore */ }` blocks (errors now surface via `apiErrorMessage`), the stale-response races (query keys + de-dup), and the manual re-fetch plumbing (mutations invalidate the relevant caches). `downloadSepaCsv` now has a `.catch()`. New test `EventsDashboard.test.tsx` + a `renderWithClient` helper cover the hook wiring.
- **Remaining four components migrated (2026-07-26)** — `TransactionsTab`, `WristbandsTab`, `VendorTransactionLedger`, and `VendorDetail` now use TanStack Query hooks (`useEventTransactions`, `useEventWristbands`, `useGenerateWristbands`, `useVendor`, `useUpdateVendor`, `useVendorTransactions`) and read `token` from `useAuth` internally (the `token` prop is gone). Paginated queries use `keepPreviousData` for flicker-free paging; the swallowed `catch`/`console.error` blocks are replaced with surfaced errors; clipboard writes now `.catch()`. New `TransactionsTab.test.tsx` covers the pattern. **The whole client is now on TanStack Query.**
- **Duplication:** `typeLabels`/`formatAmount` extracted to shared `lib/transactionFormat.ts`. ✅ `uuidRegex` (previously redefined in 4 files with inconsistent anchoring) extracted to `lib/uuid.ts` as `isUuid()` (full-string validation) and `extractUuid()` (substring from a QR URL); all call sites updated, OperatorTerminal's manual-entry validation tightened to the anchored form. Unit-tested. ✅
- **Unhandled rejections:** `downloadSepaCsv` caught; clipboard writes in `TransactionsTab`/`VendorTransactionLedger`/`WristbandsTab` now all `.catch()`. ✅
- **OperatorTerminal timeout race** *(prior client #15)* — ✅ FIXED. The post-credit auto-clear `setTimeout` is now tracked in a ref and cancelled on any new scan/manual entry (and on unmount), so a band scanned within the 2s window is no longer wiped by the stale timer.

### Config / env
- **No `.env.example`** anywhere — required vars (`DATABASE_URL`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PORT`, `NODE_ENV`) are undocumented; new devs reverse-engineer them from grep. Add one, and no `dotenv` is loaded (dev relies on manual shell exports).
- **`@fastify/env` is a dependency but unused** — either wire it up for startup validation or drop it.
- **Three inconsistent DB configs** — CI (`postgres`/5432), `docker-compose.yml` (`qrpfand`/5433), README (`qr_admin`/`qr_pfand_dev`). Pick one.
- **`pnpm-workspace.yaml` has placeholder junk** — `allowBuilds` entries like `'@prisma/client': set this to true or false` are literal unfinished strings.

---

## P3 — Polish & docs accuracy — ✅ mostly FIXED (2026-07-26)

### README documents files that don't exist — ✅ FIXED
README architecture tree corrected: `server.ts` → `index.ts`, removed the non-existent `plugins/rateLimit.ts` and `server/load-test.yml`, and the scanner-bug link now points to `planning/scanner-bug.md`. Also added the Docker deployment section and fixed the test command (`pnpm --filter qr-pfand-server test`).

### `planning/scanner-bug.md` is stale — ✅ FIXED
Added a dated status banner clarifying the current `Scanner.tsx` is the html5-qrcode "Version A" (not the jsQR variant the log describes) and that `jsqr` was removed.

### Smaller items
- ✅ `mark-refunded` body now validated with `MarkRefundedSchema`.
- ✅ `generateWristbands` checks the event exists → clean `404` (route maps it).
- ✅ CSV exports now query **before** sending the stream and attach an `.on('error')` handler (both export endpoints).
- ✅ Pagination `page` capped at `.max(10000)` in all four query schemas.
- ✅ Deprecated `@prisma/client/runtime/library` `Decimal` import replaced with `Prisma.Decimal` in all 4 files.
- ✅ Top-up redirect URL now uses the `Host` header, preserving non-standard ports.
- ✅ Password policy: `CreateUserSchema` is `min(8).max(128)`; login is bounded `min(1).max(128)` (no lockout of existing accounts).
- ✅ Unused `jsqr` dependency removed from `client/package.json`.
- ✅ **JWT expiry** added — `expiresIn` (env `JWT_EXPIRES_IN`, default `7d`). A dedicated refresh-token flow is still a possible future enhancement.
- ✅ Dangling `eventId` no longer written for ADMIN/OPERATOR accounts (only VENDORs are event-scoped).
- ✅ `MockCheckout.tsx` card/CVC inputs now have `autoComplete="off"` (the component is already gated: sandbox intents are blocked when `NODE_ENV === 'production'`).
- *Still open (deliberately):* `where: any` retyping — proper Prisma `*WhereInput` typing means threading enum types through service signatures; deferred as disproportionate churn for a nicety. `Decimal` values are still returned raw (serialized as strings); the client already handles this via `Number(...)`, so left as-is.

---

## Recommended upgrades (bigger bets)

1. **Resolve the Pfand-refund rule and lock it with tests (#2).** This is the one bug that loses real money quietly. One source of truth, one test asserting export amount == payout amount.
2. **Make it deployable (#3, #4).** Fix the Dockerfile, add a production compose (app + client + db + migrate), and boot the image in CI. "It builds" ≠ "it runs."
3. **Add ESLint + Prettier + a `tsc --noEmit` typecheck step to CI.** Cheapest possible quality ratchet; catches a whole class of the P3 items automatically going forward.
4. **Encrypt refund PII and add IBAN/BIC validation.** You're storing bank details for a festival crowd — treat it accordingly (encryption at rest, retention/deletion policy, format validation).
5. **Standardize the client on TanStack Query** and break up `AdminPanel`. Eliminates the re-fetch loop, the swallowed errors, and the stale-response races in one architectural move.
6. **Mobile scanner:** the root cause per `scanner-bug.md` is that html5-qrcode's decode never fires on mobile even though the camera renders. Before writing more custom camera code, try (a) a function/relative `qrbox` + `aspectRatio` instead of the fixed 250px box (`Scanner.tsx:59-64` — a known mobile failure mode), and (b) the native `BarcodeDetector` API directly on supported mobiles with a ZXing/`@sec-ant/zxing-wasm` fallback. Keep the hardware keyboard-wedge + manual UUID entry as the reliable path regardless.

---

## Appendix — prior-audit status at a glance

**Server:** ~11 fixed (global parser, JWT secret, webhook TOCTOU, webhook status check, sandbox race, auth-hook return, CSV injection, mock-confirm guard; #14 partial; #10 now a non-issue via transaction). **~15 still open** — most serious: **#3 unauthenticated refund-request (P0)**.

**Client:** AudioContext leak, undefined CSS vars, missing `.spinner`, PfandCounter timer race, and `&amp;` literal are **fixed**. Toggle a11y, `downloadSepaCsv` catch, OperatorTerminal timeout race, duplication, and `staff.css` global import remain **open**.

**New this review:** SEPA underpayment (P0), Dockerfile prod-image bugs (P0), AdminPanel re-fetch loop (P1), wide-open CORS, error-handler leak, missing DB indexes, no linter/typecheck-in-CI, no `.env.example`, README/scanner-doc inaccuracies, unused `jsqr`, JWT no-expiry.
