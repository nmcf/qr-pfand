# Working in this repo (agent guide)

QR-Pfand is a **money-handling** event system (deposit-return + cashless wristbands). Treat correctness and money-safety as the top priority.

## Read these first

1. `../planning/spec.md` — what the system is and must do (roles, flows, invariants).
2. `ai-state.md` — the current architecture / where things live.
3. `../planning/tasks.md` — what's done and what's next.
4. `../planning/testing.md` — how to run the stack and manually test every feature.
5. Append a dated entry to `ai-log.md` when you land a notable change.

## Commands (run from repo root)

```bash
pnpm install                     # Node 22, pnpm 11.8
pnpm lint                        # ESLint, --max-warnings 0 (warnings fail)
pnpm typecheck                   # tsc --noEmit, both packages
pnpm format                      # Prettier write   (pnpm format:check to verify)
pnpm test                        # server + client suites
pnpm build                       # tsup (server) + vite (client)
docker compose up --build        # full stack (needs .env — see .env.example)
```

Server tests need a Postgres and env — see below. A **Husky pre-commit** hook runs lint-staged (eslint --fix + prettier on staged files); keep commits lint-clean.

## Environment

Copy `.env.example` → `.env`. Required: `DATABASE_URL`, `JWT_SECRET` (always); `PII_ENCRYPTION_KEY` (32-byte hex) + `STRIPE_WEBHOOK_SECRET` in **production** (server fail-fasts without them); `STRIPE_SECRET_KEY` for real top-ups. Optional: `CORS_ORIGIN`, `JWT_EXPIRES_IN`.

For local server tests against the compose DB:
```bash
export DATABASE_URL="postgresql://qrpfand:password@localhost:5433/qrpfand" \
       JWT_SECRET=test NODE_ENV=test \
       PII_ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000
```

## Money-safety invariants — do not break these

1. **Pfand is never paid out as cash.** Refund payout and SEPA export use the **cash balance only**; Pfand is forfeited when the event ends.
2. **All balance mutations happen under `SELECT … FOR UPDATE`** on the wristband (debit/credit/top-up/refund). Don't add a balance write outside that pattern.
3. **Top-ups are idempotent** — one `paymentReference` credits once (unique index + in-tx check). The Stripe webhook must stay signature-verified.
4. **Refunds require proof of ownership** (email captured at top-up) and are **first-write-wins**; payout is Admin-only and requires an `ENDED` event.
5. **Refund PII (name/IBAN/BIC) is encrypted at rest** (`lib/pii.ts`); only decrypt it in the admin refund list and SEPA export.

## Conventions & gotchas

- **DB changes go through Prisma migrations**, never `prisma db push` (that drift already bit us once — see `ai-log.md`). After editing `schema.prisma`, create a migration and verify a fresh `migrate deploy` is drift-free.
- **Money is `Decimal`.** Import as `import { Prisma } from '@prisma/client'` then `Prisma.Decimal` — not the deprecated `runtime/library` path.
- **Server integration tests share one Postgres and run SERIALLY** (`--no-file-parallelism`). Scope each suite's cleanup to its own data (don't broad-match `email contains 'test'`), or the `operatorId` FK will trip other suites.
- **Client data fetching is TanStack Query** via `client/src/api/adminHooks.ts` — add a hook there, don't hand-roll `useEffect` + `fetch` (that caused swallowed errors / stale-response races we already removed).
- **Wristband UUID handling** goes through `client/src/lib/uuid.ts` (`isUuid` to validate typed input, `extractUuid` to pull from a QR URL). Don't redefine the regex.
- Client is on **Vite 5**, so its Vitest is pinned to **v2** (v4 needs Vite 6); the server uses Vitest v4. Keep those aligned if bumping.
- CI enforces: lint (0 warnings) → format:check → typecheck → build → client tests → migrate → server tests. Match it locally before pushing.

## Workflow

Work on a branch (never commit straight to `main`), keep changes lint/type/test-clean, open a PR, let CI go green, then merge. Record notable decisions in `ai-log.md`.

_(If your agent tool auto-loads a root `AGENTS.md` or `CLAUDE.md`, point it here.)_

## Where to pick up next (as of 2026-07-26)

The June code-review remediation, the repo/docs cleanup, and the P0 Stripe refund/dispute reconciliation are all **merged to `main`** (PRs #1–#4). `main` is green. The prioritised backlog is `../planning/tasks.md`; the immediate candidates:

- **P0 — PII lifecycle** _(next correctness/compliance item)_: purge encrypted refund bank details after `REFUND_PAID`; add `PII_ENCRYPTION_KEY` rotation (the `v1:` ciphertext prefix in `server/src/lib/pii.ts` is the hook for a `v2:`).
- **P1 — customer notifications**: no mailer exists yet; send a "refund window open" email when an event goes `ENDED`. `Wristband.email` is already captured at top-up.
- **P1 — real SEPA payouts**: the export is a convenience CSV, not bank-ingestible pain.001 XML.
- **Small follow-up from PR #4**: flagged reconciliation shortfalls are only a `console.warn` — add a write-off record + admin surfacing.

**Open decisions to resolve before building** (see `tasks.md`): operator event-scoping, auth password-reset/refresh, and whether to keep chasing mobile-camera QR decode.

When you pick something up: read `../planning/spec.md` + `ai-state.md` first, and add an `ai-log.md` entry + tick `../planning/tasks.md` when you land it.
