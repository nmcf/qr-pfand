# Code Review — 25 June 2026

Full audit of the QR-Pfand codebase. 39 issues found across server (30) and client (20), including 6 critical and 10 high-severity findings.

---

## Server Issues

### CRITICAL

| # | File | Line | Issue |
|---|------|------|-------|
| 1 | `server/src/modules/webhooks/webhooks.routes.ts` | 10-12 | **Global JSON parser override breaks all API endpoints.** `fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, ...)` registers a global parser that returns raw `Buffer` instead of parsed JSON. Every POST/PUT/PATCH endpoint (`login`, `register`, `credit`, `debit`, etc.) will receive `Buffer` instead of a parsed object, causing Zod validation failures at runtime. Fix: scope the parser to the webhook route only. |
| 2 | `server/src/plugins/auth.ts` | 9 | **Hardcoded JWT fallback secret.** `process.env.JWT_SECRET \|\| 'supersecretkey'` — if env var is missing, anyone can forge valid JWTs and impersonate any role (ADMIN, VENDOR, etc.). Fix: throw at startup if `JWT_SECRET` is missing. |
| 3 | `server/src/modules/wristbands/wristbands.routes.ts` | 86-95 | **Refund-request endpoint has no authentication.** Anyone who reads a wristband UUID (printed on wristband QR codes) can POST a fraudulent refund with their own IBAN/BIC. Fix: add auth + proof of ownership (email verification or opaque token). |
| 4 | `server/src/modules/webhooks/webhooks.routes.ts` | 33-58 | **Webhook TOCTOU double-credit race.** Stripe delivers webhooks at-least-once. Two concurrent deliveries both pass the `findFirst` idempotency check before either enters the transaction, causing a double top-up. No unique constraint on `paymentReference`. Fix: add unique constraint or move check inside `SELECT ... FOR UPDATE`. |
| 5 | `server/src/modules/webhooks/webhooks.routes.ts` | 39-58 | **Webhook does not verify event is ACTIVE or top-ups enabled.** A user could start checkout before event ends, complete payment after `ENDED`, and the webhook still credits. Fix: check event status inside the transaction. |
| 6 | `server/src/modules/payments/payments.service.ts` | 25-34 | **Sandbox intent double-credit race.** Intent is deleted from in-memory map BEFORE the DB transaction. Two concurrent calls both find the intent, both delete it, both proceed. Fix: delete after transaction, or add idempotency key. |

### HIGH

| # | File | Line | Issue |
|---|------|------|-------|
| 7 | `server/src/plugins/auth.ts`, `server/src/lib/vendor-guard.ts` | 14-16, 6 | **Auth hooks don't return `reply` after sending error.** `reply.send()` is called but `return reply` is omitted. Fastify may continue executing the handler in edge cases. |
| 8 | `server/src/modules/auth/auth.routes.ts` | 60-63 | **No validation that `eventId` exists on vendor creation.** Prisma FK violation → 500 error instead of clean 404. |
| 9 | `server/src/modules/events/events.routes.ts` | 140 | **CSV injection in refund export.** User-supplied `refundName`, `refundIban`, `refundBic` written directly to CSV without sanitization. Values starting with `=`, `+`, `-`, `@` can execute formulas in Excel/Sheets. |
| 10 | `server/src/modules/vendors/vendors.service.ts` | 103-115 | **Vendor event associations deleted before re-creation in transaction.** If `createMany` fails, `deleteMany` has already run, permanently losing associations. Fix: re-order or use upsert. |
| 11 | `server/src/modules/wristbands/wristbands.service.ts` | 124-145 | **`requestRefund` has TOCTOU race (not in transaction).** Two concurrent requests both pass status checks and both write (second silently overwrites IBAN/BIC). |
| 12 | `server/src/modules/payments/payments.routes.ts` | 15-38 | **Mock sandbox confirm endpoint is available in production.** Anyone discovering a sandbox intent ID (predictable pattern) could confirm top-ups in production. |
| 13 | `server/src/modules/wristbands/wristbands.routes.ts` | 81 | **URL construction ignores port.** `request.protocol + '://' + request.hostname` omits port, breaking redirect URLs on non-standard ports. |

### MEDIUM

| # | File | Line | Issue |
|---|------|------|-------|
| 14 | `server/src/modules/events/events.schema.ts`, `vendors/vendors.schema.ts` | 34, 43, 5 | Pagination `page` has no upper bound; `page=1000000` causes heavy DB load. |
| 15 | `server/src/modules/events/events.service.ts`, `vendors/vendors.service.ts` | 12, 54, 8, 167 | `where: any` type defeats TypeScript safety on Prisma queries. |
| 16 | `server/src/modules/auth/auth.routes.ts` | 14-22 | Timing oracle: response is faster for non-existent emails vs existing ones (argon2 verify). |
| 17 | `server/src/modules/wristbands/wristbands.routes.ts` | 101 | `mark-refunded` body lacks Zod validation (inconsistent with all other routes). |
| 18 | `server/src/modules/wristbands/wristbands.service.ts` | 171-206 | `markRefunded` does not verify event is `ENDED`. |
| 19 | `server/src/modules/events/events.service.ts` | 123-133 | `generateWristbands` does not verify event exists; FK violation → 500. |

### LOW

| # | File | Line | Issue |
|---|------|------|-------|
| 20 | `server/src/modules/auth/auth.schema.ts` | 5 | Password min 6 chars (below NIST 8+ recommendation). |
| 21 | `server/prisma/schema.prisma` | 99 | `operatorId` has no FK relation to `User`. |
| 22 | `server/prisma/schema.prisma` | 42-51 | `User` model lacks `createdAt`/`updatedAt`. |
| 23 | `server/prisma/schema.prisma` | 85-86 | IBAN/BIC stored in plaintext. |
| 24 | Multiple service files | various | Deprecated `@prisma/client/runtime/library` import. |
| 25 | `server/src/modules/events/events.service.ts` | 45 | Decimal values not transformed to number in API response. |
| 26 | `server/src/app.ts` | — | `@fastify/env` listed in deps but never used; no env validation at startup. |
| 27 | `server/src/modules/events/events.routes.ts` | 61-73, 131-142 | CSV stream has no error handling; DB query runs after reply headers sent. |
| 28 | `server/src/modules/webhooks/webhooks.routes.ts` | 10 | Missing `bodyLimit` on content parser. |

---

## Client Issues

### HIGH

| # | File | Line | Issue |
|---|------|------|-------|
| 1 | `client/src/components/CustomerPortal.tsx` | 145 | **Undefined CSS variable `--border`.** `borderBottom: '1px solid var(--border)'` — `--border` is never defined. Should be `--border-color`. Border on recent activity items is invisible. |
| 2 | `client/src/components/MockCheckout.tsx` | 84, 100 | **Undefined CSS variable `--radius-md`.** `borderRadius: 'var(--radius-md)'` — only `--radius` and `--radius-sm` exist. Form and overlay have no border-radius. |
| 3 | `client/src/components/MockCheckout.tsx` | 100 | **Missing `.spinner` CSS class.** `<div className="spinner" />` has no corresponding CSS. During payment processing, the overlay is blank with no spinner. |
| 4 | `client/src/components/PfandCounter.tsx` | 31-51 | **Long-press repeat race condition.** `clearInterval` is called on a `setTimeout` ID; re-entrant calls can leave the original timeout uncleared, causing phantom increments after release. |
| 5 | `client/src/components/PfandCounter.tsx` | 126 | **`&amp;` renders literally.** JSX auto-escapes `&amp;` — button text displays as "Confirm &amp; Credit Wristband" instead of "Confirm & Credit Wristband". |

### MEDIUM

| # | File | Line | Issue |
|---|------|------|-------|
| 6 | `client/src/components/Scanner.tsx` | 10-24 | **AudioContext leak.** A new `AudioContext` is created on every scan. Browsers limit instances (~6 in Chrome); past the limit, `AudioContext()` throws. |
| 7 | `client/src/components/WristbandsTab.tsx` | 128, 226 | **Unhandled clipboard promise rejection.** `navigator.clipboard.writeText()` returns a promise. If clipboard access is denied (HTTP, permissions), the unhandled rejection causes console errors. Also in `TransactionsTab.tsx:131` and `VendorTransactionLedger.tsx:119`. |
| 8 | `client/src/components/VendorDetail.tsx` | 143-172 | **Toggle switches not keyboard-accessible.** `role="switch"` on `<span>` elements with no `tabIndex` or `onKeyDown` handler. Keyboard-only users cannot toggle. |
| 9 | `client/src/components/AdminPanel.tsx` | 217-229 | **Unhandled fetch rejection.** `fetch()` in `downloadSepaCsv` has no `.catch()` handler. |
| 10 | Multiple files | various | **Silent error swallowing.** Empty `catch { /* ignore */ }` blocks in `AdminPanel.tsx:76-77,90`, `WristbandsTab.tsx:50-52,72-73`, `TransactionsTab.tsx:56-57`, `VendorTransactionLedger.tsx:54-55` swallow API errors with no user feedback. |
| 11 | `client/vite.config.ts` | 47-48 | **Proxy rewrite strips `/api` prefix.** Requests to `/api/codes/xxx` become `/codes/xxx` when forwarded. Must ensure backend routes match. |

### LOW

| # | File | Line | Issue |
|---|------|------|-------|
| 12 | `client/src/components/Scanner.tsx` | 28 | `scannerRef` typed as `useRef<any>` — loses type safety. |
| 13 | `client/src/components/Scanner.tsx` | 102 | `videoRef` is dead code (only used for null guard; library accesses by ID). |
| 14 | `client/src/components/Scanner.tsx` | — | No `aria-label` or `role` on scanner area. |
| 15 | `client/src/components/OperatorTerminal.tsx` | 63-66 | Timeout race: UUID cleared 2s after credit, but new scan within that window gets cleared by stale timeout. |
| 16 | `client/src/components/OperatorTerminal.tsx` | 217-225 | Numpad has only "CLR all" — no single-character backspace. |
| 17 | `client/src/components/VendorTransactionLedger.tsx` | 12-28 | Duplicate `typeLabels`/`formatAmount` functions (also in `TransactionsTab.tsx`). |
| 18 | `client/src/components/CustomerPortal.tsx` | 30 | `replaceState({}, ...)` should pass `null` as state. |
| 19 | `client/src/context/AuthContext.tsx` | 42 | No type parameter on `axios.get` — returns `any`. |
| 20 | `client/src/App.tsx` | 12 | `staff.css` imported globally, even on public pages (style bleeding). |

---

## Recommendations

### Immediate (Production-Blocking)
1. **Fix global JSON parser** (Server #1) — scoping to webhook route restores all API endpoints
2. **Remove hardcoded JWT secret** (Server #2) — throw at startup if env var missing
3. **Add auth to refund-request** (Server #3) — requires ownership proof
4. **Fix webhook TOCTOU race** (Server #4) — unique constraint or FOR UPDATE

### Short-Term
5. Sandbox intent race (Server #6) — defer delete after transaction
6. CSV injection (Server #9) — sanitize formula-trigger characters
7. Undefined CSS variables (Client #1-3) — `--border`, `--radius-md`, `.spinner`
8. PfandCounter long-press race (Client #4) — fix timer ID management
9. `&amp;` literal rendering (Client #5) — use raw `&`

### Code Quality
10. Remove `any` types (Server #15) — use Prisma-generated types
11. Fix password policy (Server #20) — min 8, max 128
12. Fix AudioContext leak (Client #6) — reuse singleton context
13. Add error handling (Client #7-10) — catch clipboard/fetch promises, surface API errors
14. Keyboard accessibility (Client #8) — add `tabIndex` + `onKeyDown` on toggles
