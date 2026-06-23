# Phase 6: System Hardening, Testing & V1.0 Release

## Overview
This final phase focuses on making the QR-Pfand system production-ready. It involves rigorous testing to ensure financial integrity (preventing double-spends), load testing to guarantee fast scans at busy festival bars, and final deployment configurations.

---

## Task 6.1: Concurrency & Double-Spend Protection

**Goal:** Ensure that two vendors scanning the same wristband at the exact same millisecond cannot double-charge or bypass balance limits.

### Tasks
- [ ] **Database Row-Level Locking:**
  - Verify that the `debitPurchase` service function uses a Prisma interactive transaction (`$transaction`).
  - Verify the use of raw SQL `SELECT ... FOR UPDATE` to lock the specific wristband row before reading its balance and applying the deduction.
- [ ] **Idempotency Keys (Optional but Recommended):**
  - Implement idempotency keys for Stripe Webhooks to ensure a delayed or retried webhook doesn't credit a customer's cash balance twice.
- [ ] **Automated Concurrency Tests:**
  - Write a specific Vitest test that fires 5 simultaneous `Promise.all()` debit requests for the same wristband.
  - Assert that only the valid requests succeed and the final balance perfectly matches sequential deduction.

**Deliverable:** A mathematically sound backend that guarantees balance integrity regardless of network or operator behavior.

---

## Task 6.2: Load & Latency Testing

**Goal:** Ensure the system meets the `< 1 second` latency requirement for scanning and transactions under event load.

### Tasks
- [ ] **Indexing Optimization:**
  - Review Prisma schema. Ensure indexes exist on `Wristband.uuid`, `Transaction.code_uuid`, and `User.email`.
- [ ] **Load Testing Script:**
  - Use a tool like Artillery (`artillery.io`) or k6.
  - Create a test script that simulates 50 concurrent operators constantly crediting and debiting across 1000 wristbands.
- [ ] **Performance Review:**
  - Run the test against the local Docker Postgres instance.
  - Identify any slow queries (e.g., balance aggregation if not stored directly).
  - Ensure the 95th percentile response time for `POST /codes/:uuid/debit` is under 500ms.

**Deliverable:** A benchmark report confirming the system can handle the expected throughput of a large event without stalling POS lines.

---

## Task 6.3: Security Audit & Error Handling

**Goal:** Prevent unauthorized access and ensure graceful failure modes on the frontend.

### Tasks
- [ ] **Rate Limiting:**
  - Implement `@fastify/rate-limit` on the backend.
  - Apply strict limits to `/auth/login` and `/codes/:uuid/topup/intent` to prevent brute force and carding attacks.
- [ ] **CORS Configuration:**
  - Restrict Fastify CORS settings to allow only the production frontend domains.
- [ ] **Frontend Error Boundaries:**
  - Wrap React routes in Error Boundaries.
  - Ensure API timeout errors show a friendly "Network unstable, please try again" message instead of a white screen.

**Deliverable:** A secure API protected from basic abuse, and a frontend that handles bad connections gracefully.

---

## Task 6.4: Production Build & Deployment

**Goal:** Bundle the application and prepare the hosting infrastructure.

### Tasks
- [ ] **PWA Configuration (Frontend):**
  - Configure `vite-plugin-pwa` to generate manifest and service workers.
  - Ensure the Operator and Vendor apps can be "Installed to Homescreen" on iOS/Android for a native app feel.
- [ ] **Dockerization:**
  - Create a `Dockerfile` for the Node.js backend (using a multi-stage build with `tsup`).
  - Create a `Dockerfile` or static hosting script for the Vite frontend (Nginx or Vercel/Netlify).
- [ ] **CI/CD Pipeline (GitHub Actions):**
  - Set up a basic GitHub Action that runs `pnpm test` and `pnpm build` on push to `main`.
- [ ] **Environment Variable Mapping:**
  - Document all required production environment variables (Stripe Live Keys, production Database URLs, CORS origins).

**Deliverable:** The system is fully containerized, tests run automatically, and it is ready to be deployed to a production environment (like AWS, Render, or DigitalOcean).

---

## Phase 6 Definition of Done

- [ ] Automated concurrency tests confirm double-spends are impossible.
- [ ] Load testing proves transaction latency is well under 1 second.
- [ ] API is protected with rate limiting and strict CORS.
- [ ] Frontend can be installed as a PWA on mobile devices.
- [ ] Dockerfiles and CI/CD pipelines are complete and functional.
- [ ] The v1.0 milestone is complete and ready for live event usage.
