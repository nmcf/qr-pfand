### SYSTEM DIRECTIVES & OPERATIONAL CONTEXT

You are an advanced AI coding agent tasked with executing the **QR-Pfand Unified Ledger System v1.0**.

* **Database Engine:** PostgreSQL via Prisma ORM
* **Backend Framework:** Fastify (TypeScript) with strict Zod validation
* **Frontend Ecosystem:** React (Vite, TypeScript), Vanilla CSS for custom interfaces, TanStack Query for state handling, Stripe Elements for gateway execution
* **Core Architecture Principle:** Extreme precision regarding financial calculations. Always map monetary balances via standard `Prisma.Decimal` instances. Never execute JavaScript floating-point updates on raw wallet fields.

---

### ENTIRE CHRONOLOGICAL REPOSITORY ARCHITECTURE

```text
qr-pfand/
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── tsconfig.json
├── .github/
│   └── workflows/
│       └── ci.yml
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── index.css
│       ├── main.tsx
│       ├── staff.css
│       ├── vite-env.d.ts
│       ├── api/
│       │   └── wristbands.ts
│       ├── components/
│       │   ├── AdminPanel.tsx
│       │   ├── CheckoutForm.tsx
│       │   ├── CustomerPortal.tsx
│       │   ├── ErrorBoundary.tsx
│       │   ├── OperatorTerminal.tsx
│       │   ├── ProtectedRoute.tsx
│       │   ├── Scanner.tsx
│       │   └── VendorTerminal.tsx
│       └── context/
│           └── AuthContext.tsx
└── server/
    ├── Dockerfile
    ├── package.json
    ├── tsconfig.json
    ├── load-test.yml
    ├── prisma/
    │   ├── schema.prisma
    │   └── migrations/
    └── src/
        ├── app.ts
        ├── server.ts
        ├── lib/
        │   └── prisma.ts
        ├── plugins/
        │   ├── auth.ts
        │   └── rateLimit.ts
        └── modules/
            ├── auth/
            │   ├── auth.routes.ts
            │   ├── auth.schema.ts
            │   └── auth.service.ts
            ├── events/
            │   ├── events.routes.ts
            │   └── events.service.ts
            ├── webhooks/
            │   └── webhooks.routes.ts
            ├── wristbands/
            │   ├── wristbands.routes.ts
            │   └── wristbands.service.ts
            └── tests/
                ├── auth.test.ts
                ├── concurrency.test.ts
                └── wristbands.test.ts

```

---

### TASK MATRIX 1: CORE DEPLOYMENT, STRUCTURAL SCHEMAS & UTILITIES

*Reference docs: `planning/phase-1-tasks.md`, `planning/phase-1-code.md`, `planning/qr-pfand-spec.md*`

#### Task 1.1: Build Monorepo Workspace Configuration

* **Action:** Instantiate workspace root configurations.
* **Files to create/modify:** `/package.json`, `/pnpm-workspace.yaml`, `/tsconfig.json`
* **Granular Steps:**
1. Define `pnpm-workspace.yaml` referencing packages `server` and `client`.
2. Add base workspace package JSON configuration restricted to engine `node: ">=20.0.0"`.



#### Task 1.2: Establish Prisma Unified Schema Mapping

* **Action:** Code the relational database layout structures.
* **Files to create/modify:** `/server/prisma/schema.prisma`
* **Granular Steps:**
1. Define `User` model: `id` (UUID, default), `email` (Unique), `name`, `role` (Enum: `ADMIN`, `OPERATOR`, `VENDOR`), `passwordHash`, `eventId` (Nullable string).
2. Define `Event` model: `id` (UUID, default), `name`, `status` (Enum: `DRAFT`, `ACTIVE`, `ENDED`, default: `DRAFT`), `pfandValuePerItem` (Decimal), `minTopupAmount` (Decimal).
3. Define `Wristband` model: `uuid` (UUID, Unique primary key), `eventId` (Foreign key), `pfandBalance` (Decimal, default: 0.00), `cashBalance` (Decimal, default: 0.00), `status` (Enum: `ACTIVE`, `REFUND_REQUESTED`, `REFUND_PAID`, default: `ACTIVE`), `email`, `refundName`, `refundIban`, `refundBic` (all nullable strings).
4. Define `Transaction` model: `id` (UUID, default), `wristbandUuid` (Foreign key), `type` (Enum: `PFAND_CREDIT`, `CASH_DEBIT`, `PFAND_DEBIT`, `TOPUP`, `REFUND_PAYOUT`), `amount` (Decimal), `operatorId` (Nullable string), `stripePaymentIntentId` (Nullable string), `createdAt` (DateTime, default: now).


* **Verification/Testing Step:** Run `pnpm exec prisma validate` inside `/server` and deploy migrations using `pnpm exec prisma migrate dev --name init`.

---

### TASK MATRIX 2: PERIMETER SECURITY & ROLE CONTROL LAYER

*Reference docs: `planning/phase-2-tasks.md`, `planning/phase-2-code.md*`

#### Task 2.1: Implement Core Authentication Schemas & Argon2 Encapsulation

* **Action:** Build structural validation filters and credential evaluation classes.
* **Files to create/modify:** `/server/src/modules/auth/auth.schema.ts`, `/server/src/modules/auth/auth.service.ts`
* **Granular Steps:**
1. Map explicit Zod validation layers for user login and creation payloads.
2. Write an independent authentication service parsing password hashes via `argon2.hash()` and checks via `argon2.verify()`.
3. Construct token payloads matching signature schemas:



```typescript
this.fastify.jwt.sign({ sub: user.id, role: user.role, eventId: user.eventId })

```

#### Task 2.2: Mount Auth Pipeline Routing & Custom Context Decorators

* **Action:** Establish perimeter security middleware handlers.
* **Files to create/modify:** `/server/src/plugins/auth.ts`, `/server/src/modules/auth/auth.routes.ts`
* **Granular Steps:**
1. Wrap dynamic JWT verification engines securely using `fastify-plugin`.
2. Intercept requests using a custom `authenticate` decorator wrapping `await request.jwtVerify()`.
3. Build a `requireRole` functional check matching claims against `request.user.role`.
4. Connect explicit endpoint pathways mapping routes down onto `/auth/login`, `/auth/me`, and `/auth/users`.


* **Verification/Testing Step:** Write functional unit checks inside `/server/src/modules/tests/auth.test.ts` to assert that invalid tokens safely evaluate to `401 Unauthorized` responses.

---

### TASK MATRIX 3: SYSTEM ADMINISTRATIVE CONTROLS & EVENT CODE PROVISIONING

*Reference docs: `planning/phase-2-tasks.md`, `planning/phase-2-code.md*`

#### Task 3.1: Build Batch Execution Loops & Export CSV Streams

* **Action:** Implement secure batch creations and optimized tabular memory streams.
* **Files to create/modify:** `/server/src/modules/events/events.service.ts`, `/server/src/modules/events/events.routes.ts`
* **Granular Steps:**
1. Assemble string factory allocations mapping unique tracking targets across `crypto.randomUUID()`.
2. Persist arrays efficiently utilizing sequential block optimizations: `prisma.wristband.createMany({ data: records })`.
3. Handle data streams over the target path `/events/:id/codes/export` by directly transforming row arrays through `csv-stringify` pipelines into network reply structures.


* **Verification/Testing Step:** Validate execution processing layers using a target batch value configuration of `{ count: 100 }`. Confirm the output context header parses strictly as a clean `text/csv` stream.

---

### TASK MATRIX 4: ROW-LOCKED PRE-PAID WALLET ENGINE & LEDGER

*Reference docs: `planning/phase-2-tasks.md`, `planning/phase-2-code.md*`

#### Task 4.1: Code Isolated Multi-Wallet Debit Routines

* **Action:** Program the double-spend protection ledger architecture.
* **Files to create/modify:** `/server/src/modules/wristbands/wristbands.service.ts`, `/server/src/modules/wristbands/wristbands.routes.ts`
* **Granular Steps:**
1. Enclose structural math mutations inside an explicit `prisma.$transaction(async (tx) => { ... })` code block.
2. Isolate mutations by enforcing row locks via native Postgres database instructions:



```typescript
await tx.$queryRaw`SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE`

```

```
3. Check available wallet balances: `combinedFunds = currentPfand.add(currentCash)`. Fail transactions instantly with exceptions if requested checkout bills exceed combined margins.
4. Deplete funds sequentially. Tap active `pfandBalance` allocations down to zero before drawing from the customer's prepaid `cashBalance`. Save execution trails to `Transaction`.

```

* **Verification/Testing Step:** Write operational transaction validation checks inside `/server/src/modules/tests/wristbands.test.ts`. Force parallel evaluations to check state changes.

---

### TASK MATRIX 5: CUSTOMER WEB PORTAL ENGINE & STRIPE EDGE CHANNELS

*Reference docs: `planning/phase-3-tasks.md`, `planning/phase-3-code.md*`

#### Task 5.1: Build Responsive Web Shell & State Layers

* **Action:** Assemble the public-facing framework architecture layouts.
* **Files to create/modify:** `/client/src/index.css`, `/client/src/App.tsx`, `/client/src/api/wristbands.ts`, `/client/src/components/CustomerPortal.tsx`
* **Granular Steps:**
1. Map core application design tokens down onto CSS structural variable frameworks.
2. Wrap route trees with `<QueryClientProvider client={queryClient}>`. Point parameters `/w/:uuid` down onto `<CustomerPortal />`.
3. Connect asynchronous fetching states to React component trees via custom TanStack hooks running background polling intervals of `5000ms`.



#### Task 5.2: Secure Stripe Gateway Top-Up Intention Capture Hooks

* **Action:** Implement secure processing intents and signature-verifying raw hooks.
* **Files to create/modify:** `/server/src/modules/wristbands/wristbands.routes.ts`, `/server/src/modules/webhooks/webhooks.routes.ts`, `/client/src/components/CheckoutForm.tsx`
* **Granular Steps:**
1. Register intent controllers over path `POST /:uuid/topup/intent` feeding data queries down into `stripe.paymentIntents.create`. Attach the target identifier tracking string to metadata: `metadata: { wristbandUuid: uuid }`.
2. Force buffer evaluation matching raw input parameters: `fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, ...)`.
3. Check signatures against keys: `stripe.webhooks.constructEvent(body, signature, secret)`.
4. Handle incoming verified statements matching `payment_intent.succeeded` types. Safely apply wallet increments inside automated database transaction blocks.


* **Verification/Testing Step:** Connect local routing pipelines through the Stripe CLI interface tool (`stripe listen --forward-to localhost:3000/webhooks/stripe`). Run mocks to test balance collection handlers.

---

### TASK MATRIX 6: OPERATOR TERMINAL & OUTDOOR CHECKOUT SYSTEMS

*Reference docs: `planning/phase-4-tasks.md`, `planning/phase-4-code.md*`

#### Task 6.1: Mount Universal Camera Streams & Peripheral Translators

* **Action:** Embed peripheral capture systems and tracking logic.
* **Files to create/modify:** `/client/src/components/Scanner.tsx`, `/client/src/staff.css`
* **Granular Steps:**
1. Attach internal device camera video streams directly to target view containers via `new Html5Qrcode(...)`.
2. Bind custom listeners onto standard target input scopes: `window.addEventListener('keydown', handleKeyDown)`. Cache standard sequence logs, executing process workflows the second an `Enter` input action occurs.
3. Run regular expression filters against character inputs to separate target matching data configurations: `const match = input.match(/([a-f0-9]{8}-...)/i);`.
4. Play custom beep validation audios using the browser's native `AudioContext` structures once codes cross validation limits.



#### Task 6.2: Build Operator Return and Vendor Touch Terminals

* **Action:** Create custom high-contrast touch interfaces for field staff.
* **Files to create/modify:** `/client/src/components/OperatorTerminal.tsx`, `/client/src/components/VendorTerminal.tsx`
* **Granular Steps:**
1. Apply layout tokens matching design components across `staff.css` using prominent target bounds (`padding: 2rem`).
2. Build state arrays mapping standard item adjustments (`CUP`, `CAN`). Connect targets to network path `/codes/:uuid/credit`.
3. Implement an custom display touch entry numpad setup on `<VendorTerminal />`, passing payloads to database transaction engines over route path `/codes/:uuid/debit`.


* **Verification/Testing Step:** Manually walk through touch layouts using mock codes. Verify that terminal tracking interfaces clear down cleanly between transactions.

---

### TASK MATRIX 7: SETTLEMENT WINDOWS & LEDGER EXPORT SYSTEMS

*Reference docs: `planning/phase-5-tasks.md`, `planning/phase-5-code.md*`

#### Task 7.1: Implement Post-Event Lifecycle Adjustments

* **Action:** Code event termination logic and cashout handling layers.
* **Files to create/modify:** `/server/src/modules/events/events.routes.ts`, `/client/src/components/AdminPanel.tsx`
* **Granular Steps:**
1. Introduce conditional state validation checks across standard mutations. Terminate processing lines instantly if an event profile parses as `ENDED`.
2. Adapt presentation configurations inside `<CustomerPortal />`. If events drop out of active windows, clear financial entry setups and display a secure settlement interface (`Full Name`, `IBAN`, `BIC`).
3. Direct network payloads to path `POST /codes/:uuid/refund-request`. Shift target data states to `REFUND_REQUESTED`.
4. Construct data view components on `<AdminPanel />` mapping out clear request logs, a manual checkout action path (`POST /codes/:uuid/mark-refunded`), and an analytical reporting summary dashboard.


* **Verification/Testing Step:** Shift test event lifecycles to `ENDED`. Ensure checkout terminals freeze immediately while refund forms capture bank specifications without errors.

---

### TASK MATRIX 8: LOCK HARDENING & CRITICAL STRESS TESTING

*Reference docs: `planning/phase-6-tasks.md`, `planning/phase-6-code.md*`

#### Task 8.1: Implement Defensive Safeguards & Rate Limiting

* **Action:** Build rate limit configurations and write advanced concurrency evaluation tests.
* **Files to create/modify:** `/server/src/plugins/rateLimit.ts`, `/server/src/tests/concurrency.test.ts`, `/client/src/components/ErrorBoundary.tsx`, `/client/vite.config.ts`, `/server/Dockerfile`, `/.github/workflows/ci.yml`
* **Granular Steps:**
1. Register rate limiting handlers inside the Fastify engine via `@fastify/rate-limit`. Restrict high-traffic processing routes to a maximum threshold of 5 attempts per minute.
2. Program multi-thread race condition checks inside `concurrency.test.ts` by processing overlapping transaction streams via `Promise.all()`.
3. Confirm that precisely one request updates database rows successfully while all other overlapping concurrent requests drop out cleanly with explicit validation failures.
4. Wrap React application domains using custom component layers mapped to `<ErrorBoundary />` to trap runtime data exceptions gracefully.
5. Configure the asset build process in `vite.config.ts` using `vite-plugin-pwa` to cache system structures on mobile device deployments.
6. Construct optimized multi-stage build workflows inside `/server/Dockerfile` to compile server code efficiently.
7. Write automatic environment verification structures within continuous integration build pipelines at `/.github/workflows/ci.yml`.


* **Verification/Testing Step:** Run testing targets through `pnpm test`. Verify that system infrastructure components compile cleanly and that concurrent race-condition scenarios handle stress bounds reliably.

---

### CORE INSTRUCTION EXECUTION MANDATE

Do not alter, combine, or skip steps outlined inside these execution profiles. Implement files strictly inside the workspace directory structures detailed across these instruction arrays. Verify that every code base compilation artifact passes structural linter evaluation validations before completing the migration steps.