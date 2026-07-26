# Phase 3: Customer Web Portal & Payments

## Confirmed Tech Stack Additions

Builds on top of Phase 1 & 2 stack. New additions for the frontend and payment layer:

| Layer | Choice |
|---|---|
| **Styling** | Vanilla CSS (focused on modern, premium aesthetics with CSS transitions) |
| **Data Fetching/State** | React Query (TanStack Query) |
| **Payment Gateway UI** | `@stripe/react-stripe-js` & `@stripe/stripe-js` |
| **Payment Gateway Backend** | `stripe` (Node SDK) |
| **Routing** | `react-router-dom` (from Phase 1) |

---

## Task 3.1: Frontend UI Foundation & Routing

**Goal:** Establish the base layout and routing for the customer portal with a premium, responsive design.

### Tasks
- [ ] Set up global CSS (`index.css`) defining CSS variables for the color palette (dark mode/vibrant accents), typography, and standard spacing.
- [ ] Implement responsive layout container components.
- [ ] Configure `react-router-dom` in `/client/src/App.tsx`:
  - Route: `/w/:uuid` -> `CustomerPortal` component.
  - Route: `*` -> `NotFound` component (generic error/404 page).
- [ ] Create basic UI components using Vanilla CSS and CSS transitions:
  - `Card` (glassmorphism or clean premium look)
  - `Button` (with hover/active micro-animations)
  - `Loader` (spinner or skeleton loader)
- [ ] Configure TanStack Query (`QueryClientProvider`) in the app root.

**Deliverable:** A visually appealing shell for the web app where visiting `/w/test-uuid` shows a loading state or empty dashboard.

---

## Task 3.2: Customer Dashboard (Read-Only)

**Goal:** Fetch and display real-time balances for a specific wristband UUID.

### Tasks
- [ ] Define TypeScript interfaces in the frontend for `Wristband` and `Transaction` matching the backend schema.
- [ ] Create API fetching functions (`api/wristbands.ts`) using Axios or native fetch to call `GET /codes/:uuid`.
- [ ] Implement `useWristband` custom hook using `useQuery` to fetch data and handle loading/error states automatically.
- [ ] Build the `CustomerPortal` view:
  - Header showing Event Name (if active) or a generic welcome.
  - Prominent display of **Cash Balance** and **Pfand Balance**.
  - Section displaying recent transactions (if any) to provide immediate feedback to the customer.
  - Graceful error states (e.g., "Wristband not found" or "Invalid Code").

**Deliverable:** Scanning a valid QR code (navigating to `/w/:uuid`) displays the correct, live balances fetched from the API.

---

## Task 3.3: Stripe Backend Integration (Intents & Webhooks)

**Goal:** Provide secure backend endpoints to initiate payments and handle asynchronous Stripe confirmations.

### Tasks
- [ ] Install `stripe` package in `/server`.
- [ ] Add Stripe secret key (`STRIPE_SECRET_KEY`) and webhook secret (`STRIPE_WEBHOOK_SECRET`) to server `.env` and validation schemas.
- [ ] **Create Intent Endpoint** (`POST /codes/:uuid/topup/intent`):
  - Validate amount (must be >= `minTopupAmount`).
  - Create a Stripe PaymentIntent with the specified amount and currency (EUR).
  - Include the wristband `uuid` in the PaymentIntent metadata for later correlation.
  - Return the `client_secret` to the frontend.
- [ ] **Create Webhook Endpoint** (`POST /webhooks/stripe`):
  - Implement raw body parsing (required by Stripe to verify signatures).
  - Verify webhook signature using `stripe.webhooks.constructEvent`.
  - Listen for `payment_intent.succeeded` events.
  - Extract wristband `uuid` and amount from metadata/intent data.
  - Use a Prisma interactive transaction to:
    1. Update the wristband's `cashBalance`.
    2. Create a `Transaction` log of type `TOPUP`.
- [ ] Update `auth.routes.ts` or create `webhooks.routes.ts` to register the webhook endpoint without JWT middleware.

**Deliverable:** Backend can issue PaymentIntents. Simulating a successful payment via Stripe CLI triggers the webhook, and the database balances update correctly.

---

## Task 3.4: Customer Top-Up UI (Frontend)

**Goal:** Allow users to initiate and complete a top-up seamlessly from their device using Apple Pay, Google Pay, or cards.

### Tasks
- [ ] Install `@stripe/react-stripe-js` and `@stripe/stripe-js` in `/client`.
- [ ] Add `VITE_STRIPE_PUBLISHABLE_KEY` to frontend `.env.local`.
- [ ] Build a `TopUpModal` or inline section in the `CustomerPortal`:
  - Quick select buttons (+€10, +€20, +€50).
  - Custom amount input field.
- [ ] Implement the checkout flow:
  - User selects amount and clicks "Top Up".
  - Frontend calls `POST /codes/:uuid/topup/intent` to get the `client_secret`.
  - Wrap the checkout component in Stripe's `<Elements stripe={stripePromise} options={{ clientSecret }}>`.
  - Render the `PaymentElement` (which automatically supports Apple Pay/Google Pay/Cards based on device).
- [ ] Handle payment submission:
  - Call `stripe.confirmPayment`.
  - Handle success/failure states in the UI.
  - On success, trigger a TanStack Query invalidation to refresh the balances immediately.

**Deliverable:** A customer can visit their portal, select €20, see the Stripe UI, complete payment with Apple/Google Pay (or test card), and see their cash balance increase by €20 immediately upon success.

---

## Phase 3 Definition of Done

- [ ] Frontend uses a premium Vanilla CSS design system.
- [ ] `GET /w/:uuid` correctly fetches and displays live balances and transaction history.
- [ ] Backend issues valid Stripe PaymentIntents linked to wristband UUIDs.
- [ ] Stripe Webhook securely validates events and correctly credits the wristband database records.
- [ ] Frontend successfully embeds Stripe Elements, processes test payments, and automatically refreshes UI balances upon success.
- [ ] Code is committed and pushed.
