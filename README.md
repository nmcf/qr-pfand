# QR-Pfand: Circular Festival Economy Ecosystem

A high-performance, high-contrast, digital ledger system engineered to completely replace physical plastic token ("Pfand-Chis") recycling workflows at music festivals. By utilizing the existing QR codes already printed on attendee wristbands, **QR-Pfand** digitalizes the item deposit lifecycle, protecting financial transaction lines from fraud and eliminating the ecological hypocrisy of creating extra plastic waste to prevent plastic waste.

---

## 💡 The Genesis

Physical cup-deposit systems at large-scale music festivals are fundamentally broken:

1. **The Plastic Chip Paradox:** Festivals create thousands of custom plastic coins to regulate reusable cup returns, counterintuitively multiplying micro-plastic production.
2. **Artificial Micro-Transactions:** Reclaiming a deposit coin is often restricted (e.g., maximum 1 coin per beverage purchase), leaving proactive attendees who clean up the festival grounds with pockets full of useless plastic tokens.
3. **Friction & Opacity:** Attendees lose tokens constantly, and the true real-time discount applied to a purchase remains obscured.

**The Solution:** Use the QR code already sitting on the attendee's festival wristband. This repository provides the complete implementation for a lightning-fast, ultra-secure digital alternative that operates seamlessly under harsh outdoor festival conditions.

---

## 🏗️ Repository Architecture

This codebase is configured as a high-performance TypeScript monorepo managed via `pnpm workspaces`.

```text
qr-pfand/
├── package.json                    # Workspace definition & shared toolings
├── pnpm-workspace.yaml            # Monorepo directory link vectors
├── tsconfig.json                   # Shared compiler options configuration
├── .github/workflows/ci.yml        # CI/CD integration testing suite
├── docs/
│   ├── architecture-and-review.md  # Full architecture documentation
│   └── code-review-2026-06-25.md  # 39-item audit findings (server + client)
├── planning/                       # Dev history, feature specs, review.md, scanner-bug.md
├── client/                         # Vite-powered React Frontend (PWA ready)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts              # Configures Progressive Web App service workers
│   └── src/
│       ├── App.tsx                 # Client routing engine
│       ├── index.css               # Base layout styling definitions
│       ├── staff.css               # High-contrast, large touch-target CSS for outdoor terminals
│       ├── lib/device.ts           # Device ID generation (crypto.randomUUID + localStorage)
│       ├── api/wristbands.ts       # TanStack Query data layer
│       ├── components/
│       │   ├── AdminPanel.tsx      # Multi-stage event control & refund dashboard
│       │   ├── CheckoutForm.tsx    # Stripe Elements customer portal integration
│       │   ├── CustomerPortal.tsx  # Dynamic view for user top-ups and bank cashouts
│       │   ├── ErrorBoundary.tsx   # Device runtime crash protection
│       │   ├── OperatorTerminal.tsx# Mobile camera UI for item return drop-offs
│       │   ├── ProtectedRoute.tsx  # Layout-gate for staff authorization roles
│       │   ├── Scanner.tsx         # Auto-start html5-qrcode (Version A baseline)
│       │   ├── VendorTerminal.tsx  # POS Touch Checkout terminal supporting numeric keypads
│       │   └── WristbandsTab.tsx   # Wristband search & refund management
│       └── context/AuthContext.tsx # Central JWT interceptor & credential context
└── server/                         # Fastify-powered Backend API Node
    ├── Dockerfile                  # Multi-stage production container profile
    └── src/
        ├── app.ts                  # Engine configuration, CORS, rate-limit & error handler
        ├── index.ts                # Core execution instance (binds the HTTP listener)
        ├── lib/prisma.ts           # Shared database ORM initialization client
        ├── plugins/
        │   └── auth.ts             # JWT decode decorators & request interceptors
        └── modules/
            ├── auth/               # Argon2 secure access and credentials verification
            ├── events/             # Batch wristband allocation & SEPA CSV export loops
            ├── payments/           # Stripe sandbox intent creation
            ├── vendors/            # Vendor CRUD & event association
            ├── webhooks/           # Idempotent Stripe webhook confirmation logic
            └── wristbands/         # Core multi-wallet row-locked debit engine

```

---

## ⚡ Technical Core Pillars

### 1. Dual-Wallet Accounting System

Each wristband QR token resolves to a ledger record split into two distinct mathematical pools managed strictly via `Prisma.Decimal` to eradicate floating-point computation errors:

* **Prepaid Cash Balance (€):** Funds deposited directly by the consumer via credit cards or standard payment gateways. Fully refundable back to the consumer's bank account when the event ends.
* **Pfand Balance (€):** Active credit value accumulated by turning in empty cups or cans. This value remains locked to the event lifecycle and cannot be cashed out—incentivizing attendees to route these funds straight back into purchases at vendor stalls.

### 2. Strict Double-Spend Isolation Layer

To prevent malicious concurrent double-spends when network connections drop or synchronize late at remote bars, the checkout loop utilizes row-level database protection blocks (`FOR UPDATE`). When a vendor scans a code, the ledger locks the row atomized inside a database transaction block:

```typescript
// Enforced inside the database transaction core pipeline:
await tx.$queryRaw`SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE`

```

Funds are automatically drawn from the unredeemed **Pfand Balance** first before drawing from the customer's real **Cash Balance**.

### 3. High-Throughput Field Performance

* **Hardware Interface Independent:** The universal `Scanner` component uses mobile webcams (`html5-qrcode`) or automatically intercepts physical, high-speed USB laser barcode scanners utilizing hardware keydown buffer tracking.
* **Outdoor Ergonomics:** Designed using a custom styling paradigm optimized for bright sunlight—featuring bold layouts, distinct outlines, large font weight distributions, and massive interactive touch elements.
* **Sensory Acknowledgments:** Delivers physical success confirmations to field personnel in loud environments using the native browser Haptics API and high-pitched oscillator frequency audio tracking tones.

---

## 🏁 Operational Lifecycle Workflow

The system progresses across three distinct lifecycle states managed directly through the Central Administration Dashboard:

```
[DRAFT] -> Event Setup & Batch Crypto-Secure Token Provisioning
   │
   ▼
[ACTIVE] -> Live Scanning Terminals, Token Upgrades & Automated Dual-Wallet Checkout
   │
   ▼
[ENDED] -> Global Operational Transaction Freeze & Customer Cash Balance SEPA Payout Routing

```

1. **DRAFT State:** The organizer instantiates a custom event and bulk-provisions hundreds of crypto-secure tracking rows (`crypto.randomUUID()`). Wristbands are printed/associated and handed out to attendees.
2. **ACTIVE State:** All terminals become live. Attendees drop off cans to operators to gain Pfand, pay vendors instantly without requiring traditional bank terminals, and view live analytics inside their mobile portals.
3. **ENDED State:** All top-ups, vendor charges, and item credits freeze instantly across the grid. The customer portal updates to display a bank submission interface (`Full Name`, `IBAN`, `BIC`). Organizers can track pending transfers, export SEPA-ready CSV spreadsheets, and batch-mark lines as settled.

---

## 🚀 Local Engineering Bootstrap

### Infrastructure Environment Setup

Instantiate your local database instance using Docker:

```bash
docker run --name qr-pfand-postgres -e POSTGRES_USER=qr_admin -e POSTGRES_PASSWORD=secure_password -e POSTGRES_DB=qr_pfand_dev -p 5432:5432 -d postgres:16-alpine

```

### Dependency Instantiation & Project Sync

Run the standard workspace synchronization setup directly inside the workspace root folder:

```bash
# Install package dependencies across workspaces
pnpm install

# Run database model migrations and seed local schemas
cd server
pnpm exec prisma migrate dev
pnpm exec prisma generate

```

### Running the Ecosystem Development Servers

Launch parallel live-reloading instances for both backend endpoints and frontend interfaces simultaneously:

```bash
# From workspace root
pnpm --filter server dev    # Backend exposed over http://localhost:3000
pnpm --filter client dev    # Frontend accessible over http://localhost:5173

```

### Automated Testing Routines

Execute the server regression test array, validating role tokens, multi-wallet math deductions, refund flows, and concurrent race conditions (requires the Postgres instance from above, plus `DATABASE_URL` and `JWT_SECRET` set):

```bash
pnpm --filter qr-pfand-server test
```

---

## 🐳 Deployment (Docker Compose)

The repository ships a complete containerized stack — Postgres, a one-shot migration runner, the API server, and an nginx-served client that proxies `/api` to the server.

```bash
# 1. Configure environment (JWT_SECRET is required; generate one with `openssl rand -hex 32`)
cp .env.example .env
$EDITOR .env

# 2. Build and start the whole stack
docker compose up --build
```

Once up:
- **Client (PWA):** http://localhost:8080
- **API:** http://localhost:3000 (health check at `/health`)
- **Postgres:** localhost:5433

Startup order is enforced automatically: the server waits for Postgres to be healthy **and** for the `migrate` service (`prisma migrate deploy`) to finish before it accepts traffic.

Container details:
- `server/Dockerfile` — multi-stage build producing a self-contained Node bundle with the Prisma client generated inside it (`node:22-alpine` + OpenSSL for Prisma's engine).
- `client/Dockerfile` + `client/nginx.conf` — Vite build served by nginx with SPA routing and an `/api` reverse proxy.
- `.env.example` — template for all required environment variables.

---

## Known Issues & Audit Findings

A full code audit (June 2026) identified **39 issues** across server (30) and client (20), including 6 critical and 10 high-severity findings. See [docs/code-review-2026-06-25.md](docs/code-review-2026-06-25.md) for the complete list.

**Critical (production-blocking):**
- Global JSON content-type parser override breaks all POST/PUT/PATCH API endpoints
- Hardcoded JWT fallback secret (`'supersecretkey'`) — anyone can forge admin tokens
- Refund-request endpoint has no authentication
- Webhook TOCTOU race allows double-credit on duplicate deliveries
- Webhook does not verify event is ACTIVE before crediting
- Sandbox intent double-credit race

**High:**
- CSV injection in SEPA export (formula-trigger characters unsanitized)
- Missing `return reply` in auth hooks after error send
- Undefined CSS variables (`--border`, `--radius-md`) and missing `.spinner` class
- PfandCounter long-press race condition and literal `&amp;` rendering

**Mobile QR decode limitation:**
The `html5-qrcode` v2.3.8 scanner works on laptop browsers but does not decode on iOS/Android mobile devices. Five alternative implementations were attempted (low-level camera API, ZXing, native `getUserMedia` + jsQR) — all fail identically on mobile. See [planning/scanner-bug.md](planning/scanner-bug.md) for the full investigation log. Hardware keyboard-wedge scanners and manual UUID entry continue to work on all devices.