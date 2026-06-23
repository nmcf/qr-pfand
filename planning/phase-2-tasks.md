# Phase 2: Core Backend API

## Confirmed Tech Stack Additions

Builds on top of Phase 1 stack. New additions for this phase:

| Layer | Choice |
|---|---|
| **Validation** | Zod (request body + params schemas) |
| **Password Hashing** | Argon2 |
| **JWT** | @fastify/jwt |
| **Testing** | Vitest |
| **CSV Generation** | `csv-stringify` (lightweight, streams-friendly) |

---

## Task 2.1: Project Structure — Routes, Plugins & Schemas

**Goal:** Establish a clean, scalable folder structure inside `/server/src` before writing any routes. This prevents refactoring later.

### Tasks
- [ ] Create the following directory layout inside `/server/src`:

  ```
  /server/src
  ├── index.ts              # Server entry point (from Phase 1)
  ├── app.ts                # App factory (from Phase 1)
  ├── lib/
  │   └── prisma.ts         # Prisma singleton (from Phase 1)
  ├── plugins/
  │   ├── auth.ts           # @fastify/jwt registration + decorators
  │   └── env.ts            # Environment validation plugin
  ├── modules/
  │   ├── auth/
  │   │   ├── auth.routes.ts
  │   │   ├── auth.schema.ts    # Zod schemas for login/register
  │   │   └── auth.service.ts   # Business logic (hashing, token issuance)
  │   ├── events/
  │   │   ├── events.routes.ts
  │   │   ├── events.schema.ts
  │   │   └── events.service.ts
  │   └── wristbands/
  │       ├── wristbands.routes.ts
  │       ├── wristbands.schema.ts
  │       └── wristbands.service.ts
  └── types/
      └── index.ts          # Shared TypeScript types (JWTPayload, etc.)
  ```

- [ ] Register all module route files in `app.ts` using Fastify's `register()` with route prefixes:
  - `/auth` → auth routes
  - `/events` → event routes
  - `/codes` → wristband routes

**Deliverable:** Empty route files registered. Server starts without errors.

---

## Task 2.2: Authentication — Login, Roles & JWT Middleware

**Goal:** Secure all state-changing API endpoints behind individual operator/vendor/admin logins, with roles embedded in the JWT.

### Tasks

#### Dependencies
- [ ] Install in `/server`:
  - `@fastify/jwt`
  - `argon2`
  - `zod`

#### Plugin: JWT
- [ ] Create `/server/src/plugins/auth.ts`:
  - Register `@fastify/jwt` with `JWT_SECRET` from env
  - Add Fastify decorator `fastify.authenticate` — a preHandler that verifies the token and attaches the decoded user payload to `request.user`
  - Add Fastify decorator `fastify.requireRole(role)` — a preHandler factory that checks `request.user.role` and returns 403 if insufficient

#### Zod Schemas (`auth.schema.ts`)
- [ ] `LoginSchema` — validates `{ email: string, password: string }`
- [ ] `CreateUserSchema` — validates `{ email, password, name, role, eventId? }` (admin-only endpoint)

#### Auth Service (`auth.service.ts`)
- [ ] `hashPassword(password: string): Promise<string>` — wraps `argon2.hash()`
- [ ] `verifyPassword(hash: string, plain: string): Promise<boolean>` — wraps `argon2.verify()`
- [ ] `issueToken(user: User): string` — signs a JWT containing `{ sub: user.id, role: user.role, eventId: user.eventId }`

#### Routes (`auth.routes.ts`)
- [ ] `POST /auth/login`:
  - Validate body with `LoginSchema`
  - Lookup user by email
  - Verify password with Argon2
  - Return signed JWT on success, 401 on failure
- [ ] `GET /auth/me` (requires `authenticate`):
  - Return `{ id, email, name, role, eventId }` from the decoded JWT user
- [ ] `POST /auth/users` (requires `authenticate` + `requireRole('ADMIN')`):
  - Create a new operator, vendor, or admin user
  - Hash password with Argon2 before persisting

**Deliverable:**
- A seeded admin user can log in via `POST /auth/login` and receive a valid JWT.
- `GET /auth/me` with the JWT returns the user's profile.
- `POST /auth/users` without an admin JWT returns 403.

---

## Task 2.3: Events API — Create, Read & Wristband Batch Generation

**Goal:** Admins can create events and generate batches of wristband UUIDs ready for CSV export.

### Tasks

#### Zod Schemas (`events.schema.ts`)
- [ ] `CreateEventSchema` — validates `{ name: string, pfandValuePerItem: number, minTopupAmount: number }`
- [ ] `GenerateCodesSchema` — validates `{ count: number }` (1–5000)

#### Events Service (`events.service.ts`)
- [ ] `createEvent(data)` — inserts a new Event record, returns the created event
- [ ] `getEvent(id)` — fetches event with wristband count summary
- [ ] `generateWristbands(eventId, count)`:
  - Uses `crypto.randomUUID()` to generate `count` UUIDs
  - Bulk-inserts into `Wristband` table using Prisma's `createMany()`
  - Returns the list of generated UUIDs

#### Routes (`events.routes.ts`)
All routes require `authenticate` + `requireRole('ADMIN')`.
- [ ] `POST /events` — create a new event
- [ ] `GET /events/:id` — get event details and summary stats
- [ ] `POST /events/:id/codes/generate` — body: `{ count }`. Generates a batch of wristband UUIDs
- [ ] `GET /events/:id/codes/export` — streams a CSV file download:
  - Install `csv-stringify`
  - Columns: `uuid`, `qr_url` (e.g. `https://qrpfand.app/w/<uuid>`), `status`, `created_at`
  - Sets response headers: `Content-Type: text/csv`, `Content-Disposition: attachment; filename="wristbands-<eventId>.csv"`
- [ ] `PATCH /events/:id/status` — update event status (`DRAFT` → `ACTIVE` → `ENDED`)

**Deliverable:**
- Admin can create an event, generate 500 wristbands in a single request, and download a CSV with all QR URLs within seconds.

---

## Task 2.4: Wristbands API — Balance Lookup, Credit & Debit

**Goal:** Implement the core Pfand transaction engine — the most critical part of the system. Must be correct, atomic, and auditable.

### Tasks

#### Zod Schemas (`wristbands.schema.ts`)
- [ ] `CreditSchema` — validates `{ itemCount: number, itemType: 'CUP' | 'CAN' }` (min 1, max 50)
- [ ] `DebitSchema` — validates `{ amount: number }` (positive decimal, max 2 decimal places)

#### Wristbands Service (`wristbands.service.ts`)

- [ ] `getWristband(uuid)`:
  - Fetches wristband with its event (to get `pfandValuePerItem` and event `status`)
  - Returns balances, status, and recent 10 transactions

- [ ] `creditPfand(uuid, itemCount, itemType, operatorId)`:
  - Uses a **Prisma interactive transaction** (`prisma.$transaction()`) to:
    1. Verify wristband is `ACTIVE` and event is `ACTIVE`
    2. Calculate credit amount: `itemCount × event.pfandValuePerItem`
    3. Increment `pfandBalance` using `prisma.wristband.update` with `increment`
    4. Insert a `Transaction` record (`type: PFAND_CREDIT`, `operatorId`)
  - Returns updated wristband balances

- [ ] `debitPurchase(uuid, amount, vendorId)`:
  - Uses a **Prisma interactive transaction** to:
    1. Verify wristband is `ACTIVE` and event is `ACTIVE`
    2. Lock the wristband row (`$queryRaw` with `SELECT ... FOR UPDATE` to prevent race conditions)
    3. Calculate deduction: apply `pfandBalance` first (up to `amount`), remainder from `cashBalance`
    4. Verify combined balance is sufficient — throw `INSUFFICIENT_FUNDS` error if not
    5. Update both balances atomically
    6. Insert two `Transaction` records if both balances are used (one `PFAND_DEBIT`, one `CASH_DEBIT`)
  - Returns updated balances and a breakdown of how much came from each balance

#### Routes (`wristbands.routes.ts`)
- [ ] `GET /codes/:uuid` — public endpoint (no auth), returns `{ pfandBalance, cashBalance, status, eventName, recentTransactions }`
- [ ] `POST /codes/:uuid/credit` — requires `authenticate` + `requireRole('OPERATOR')`. Calls `creditPfand()`
- [ ] `POST /codes/:uuid/debit` — requires `authenticate` + `requireRole('VENDOR')`. Calls `debitPurchase()`

**Deliverable:**
- Scanning a wristband UUID returns the correct balance.
- Crediting 3 cups adds `3 × pfandValuePerItem` to `pfandBalance`.
- Debiting €4.50 with a €2.00 Pfand balance deducts €2.00 from Pfand and €2.50 from Cash.
- Debiting more than the combined balance returns a clear error.
- All transactions are logged with the correct `operatorId`.

---

## Task 2.5: Database Seeding

**Goal:** Create a seed script so any developer can instantly get a working local environment with realistic test data.

### Tasks
- [ ] Create `/server/prisma/seed.ts`
- [ ] Seed the following records:
  - 1 Admin user (`admin@qrpfand.app` / `password123`)
  - 2 Operator users (`operator1@qrpfand.app`, `operator2@qrpfand.app`)
  - 2 Vendor users (`vendor1@qrpfand.app`, `vendor2@qrpfand.app`)
  - 1 Active Event (`"Test Festival 2026"`, pfandValue: €1.00)
  - 20 Wristbands assigned to the event (mix of balances for testing)
- [ ] Add `"seed"` script to `package.json`: `"prisma db seed"`
- [ ] Add `prisma.seed` config to `package.json` pointing to `prisma/seed.ts`

**Deliverable:** `pnpm prisma db seed` runs without errors and populates the database. A developer can immediately log in and test all endpoints.

---

## Task 2.6: API Integration Tests

**Goal:** Automated tests that verify the critical paths of Phase 2 work correctly — especially the transaction engine.

### Tasks
- [ ] Install in `/server`:
  - `vitest`
  - `@vitest/coverage-v8`
  - `supertest` (or `fastify.inject()` for in-process testing — preferred)
- [ ] Create `/server/src/tests/` directory
- [ ] Write test file `auth.test.ts`:
  - [ ] Login with correct credentials returns a valid JWT
  - [ ] Login with wrong password returns 401
  - [ ] `GET /auth/me` without token returns 401
  - [ ] Admin can create a new user; non-admin cannot
- [ ] Write test file `wristbands.test.ts`:
  - [ ] Credit 3 cups → pfandBalance increases by 3 × pfandValuePerItem
  - [ ] Debit where pfandBalance covers full amount → only pfandBalance decreases
  - [ ] Debit where pfandBalance is partial → correct split between pfand and cash
  - [ ] Debit with insufficient total balance → returns error, no balances changed
  - [ ] Two simultaneous debit requests → only one succeeds (race condition / double-spend test)
  - [ ] Credit on a deactivated wristband → returns error
  - [ ] Credit on an ENDED event → returns error
- [ ] Add `test` and `test:coverage` scripts to `/server/package.json`

**Deliverable:** `pnpm test` from `/server` runs all tests green. The double-spend test confirms the `SELECT FOR UPDATE` lock works correctly.

---

## Phase 2 Definition of Done

- [ ] All routes are protected by appropriate role-based middleware
- [ ] Admin can login, create an event, generate wristbands, and download a CSV
- [ ] Operator can credit Pfand to a wristband
- [ ] Vendor can debit a purchase — Pfand consumed first, then Cash
- [ ] Insufficient funds returns a clear error (no balance mutation occurs)
- [ ] All successful transactions appear in the `Transaction` table with the correct `operatorId`
- [ ] Race conditions on simultaneous debits are prevented by row-level locking
- [ ] All Vitest integration tests pass
- [ ] Database seed script populates realistic test data in one command
- [ ] All changes committed and pushed to GitHub
