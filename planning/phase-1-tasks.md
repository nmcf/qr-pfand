# Phase 1: Tech Stack Setup & Database Schema

## Confirmed Tech Stack

| Layer | Choice |
|---|---|
| **Runtime** | Node.js + TypeScript |
| **Backend Framework** | Fastify |
| **ORM / Migrations** | Prisma |
| **Database** | PostgreSQL (Docker for local dev) |
| **Auth** | JWT (`jsonwebtoken`) + bcrypt |
| **Frontend** | React + Vite |
| **QR Scanner** | html5-qrcode |
| **Payments** | Stripe (Apple Pay + Google Pay included) |
| **Package Manager** | pnpm |
| **Monorepo Structure** | `/server` + `/client` in root |

---

## Task 1.1: Repository & Monorepo Structure

**Goal:** Set up the repository with a clean monorepo layout before writing any code.

### Tasks
- [ ] Create a `pnpm-workspace.yaml` in the repo root declaring `packages: ['server', 'client']`
- [ ] Create `/server` directory with `package.json` for the backend workspace
- [ ] Create `/client` directory with `package.json` for the frontend workspace
- [ ] Add a root-level `package.json` with shared dev scripts (e.g. `dev`, `build`)
- [ ] Update `.gitignore` to cover `node_modules`, `dist`, `.env`, Prisma generated files

**Deliverable:** `pnpm install` runs from root and resolves both workspaces.

---

## Task 1.2: Backend — Fastify + TypeScript Initialization

**Goal:** A running Fastify server in TypeScript with environment config and a health check endpoint.

### Tasks
- [ ] Initialize TypeScript in `/server` (`tsconfig.json` targeting ES2022, `moduleResolution: bundler`)
- [ ] Install dependencies:
  - `fastify`
  - `@fastify/cors`
  - `@fastify/env` (for env variable schema validation)
  - `typescript`, `tsx` (for dev), `tsup` (for production build)
- [ ] Create `/server/src/index.ts` — Fastify instance, plugin registration, server start
- [ ] Create `/server/src/app.ts` — App factory (separates server config from startup for testing)
- [ ] Register `GET /health` route returning `{ status: "ok", version: "0.1.0" }`
- [ ] Configure `.env` file loading with required variables:
  - `DATABASE_URL`
  - `JWT_SECRET`
  - `PORT`
  - `NODE_ENV`
- [ ] Add `dev` script using `tsx watch` for hot reload
- [ ] Add `build` script using `tsup`

**Deliverable:** `pnpm dev` from `/server` starts the API on port 3000. `GET /health` returns 200.

---

## Task 1.3: Database — PostgreSQL via Docker

**Goal:** A local PostgreSQL instance running via Docker, ready for Prisma to connect to.

### Tasks
- [ ] Create `docker-compose.yml` in the repo root with a `postgres` service:
  - Image: `postgres:16-alpine`
  - Port: `5432:5432`
  - Named volume for data persistence
  - Environment: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
- [ ] Add `.env.example` documenting the required environment variables
- [ ] Add `docker-compose up -d` to the root `dev` script
- [ ] Verify connection with `psql` or a quick Prisma test query

**Deliverable:** `docker-compose up -d` starts a healthy Postgres instance that Prisma can connect to.

---

## Task 1.4: Prisma Setup & Schema Design

**Goal:** Define the full database schema with Prisma and apply the initial migration.

### Tasks
- [ ] Install Prisma in `/server`:
  - `prisma` (dev dependency)
  - `@prisma/client`
- [ ] Initialise Prisma: `npx prisma init` (generates `schema.prisma` + `.env` hook)
- [ ] Define the full schema in `schema.prisma`:

  #### `User` model
  - `id` (UUID, primary key)
  - `email` (unique)
  - `passwordHash` (String)
  - `role` (Enum: `ADMIN`, `OPERATOR`, `VENDOR`)
  - `name` (String)
  - `eventId` (FK → Event, nullable — ties vendor/operator to an event)
  - `createdAt`

  #### `Event` model
  - `id` (UUID, primary key)
  - `name` (String)
  - `status` (Enum: `DRAFT`, `ACTIVE`, `ENDED`)
  - `pfandValuePerItem` (Decimal — Euro value of one returned item, default 1.00)
  - `minTopupAmount` (Decimal, default 5.00)
  - `stripeConfig` (JSON blob — Stripe account/publishable key config)
  - `createdAt`, `updatedAt`

  #### `Wristband` model
  - `uuid` (UUID, primary key)
  - `eventId` (FK → Event)
  - `pfandBalance` (Decimal, default 0.00)
  - `cashBalance` (Decimal, default 0.00)
  - `email` (String, nullable)
  - `refundName` (String, nullable)
  - `refundIban` (String, nullable)
  - `refundBic` (String, nullable)
  - `status` (Enum: `ACTIVE`, `DEACTIVATED`, `REFUND_REQUESTED`, `REFUND_PAID`)
  - `createdAt`, `updatedAt`

  #### `Transaction` model
  - `id` (UUID, primary key)
  - `wristbandUuid` (FK → Wristband)
  - `type` (Enum: `PFAND_CREDIT`, `CASH_DEBIT`, `PFAND_DEBIT`, `TOPUP`, `REFUND_PAYOUT`)
  - `amount` (Decimal)
  - `operatorId` (FK → User, nullable — null for customer-initiated topups)
  - `stripePaymentIntentId` (String, nullable — links to Stripe for topups)
  - `createdAt`

- [ ] Run `npx prisma migrate dev --name init` to create the initial migration
- [ ] Run `npx prisma generate` to generate the typed Prisma client
- [ ] Create `/server/src/lib/prisma.ts` — singleton Prisma client instance
- [ ] Verify schema with `npx prisma studio` (visual table browser)

**Deliverable:** All tables exist in the local Postgres DB. Prisma Studio shows all four models with correct columns and relationships.

---

## Task 1.5: Frontend — React + Vite Initialization

**Goal:** A working Vite + React + TypeScript project inside `/client`.

### Tasks
- [ ] Scaffold the project: `pnpm create vite@latest client --template react-ts`
- [ ] Install dependencies in `/client`:
  - `react-router-dom` (for routing between customer portal and operator views)
  - `axios` or native `fetch` wrapper for API calls
- [ ] Set up a basic router structure with placeholder pages:
  - `/w/:uuid` — Customer self-service portal (public)
  - `/operator` — Operator scanner (authenticated)
  - `/login` — Operator/Vendor login
  - `/admin` — Admin panel (authenticated, admin-only)
- [ ] Create `/client/src/api/index.ts` — central API client with base URL from `.env`
- [ ] Create `/client/.env.local` with `VITE_API_URL=http://localhost:3000`
- [ ] Add `dev` script in client `package.json` pointing Vite to port 5173

**Deliverable:** `pnpm dev` from `/client` serves the React app. Navigating to `/w/test-uuid` renders a placeholder page without 404 errors.

---

## Phase 1 Definition of Done

- [ ] Monorepo runs with a single `pnpm install` from root
- [ ] `GET /health` returns `200 OK` from the Fastify backend
- [ ] Postgres is running via Docker and accepting connections
- [ ] All four Prisma models exist as tables in the database
- [ ] Prisma Studio opens and shows the schema
- [ ] React + Vite frontend starts with placeholder routes working
- [ ] Both `server` and `client` are committed and pushed to the GitHub repo
