# QR-Pfand — Development Roadmap (v1.0)

This roadmap outlines the step-by-step implementation plan for the QR-Pfand hybrid deposit-return and cashless payment system, leading up to a production-ready v1.0.

---

## Phase 1: Tech Stack Setup & Database Schema

Establishing the environment and foundational data layers.

### Step 1.1: Backend Initialization
- **Action:** Initialize a Node.js project inside a `/server` directory.
- **Tech:** Express, TypeScript, Prisma (or direct Postgres/SQLite driver).
- **Deliverable:** Hello World API server running in TypeScript with basic router structure.

### Step 1.2: Database Migration & Models
- **Action:** Design database tables matching the spec.
- **Models:**
  - `User` (Operators, Vendors, Admins - password hashed with bcrypt).
  - `Event` (point values, Stripe/PayPal event configurations, status).
  - `Wristband` (UUID primary key, cash balance, Pfand balance, email registration, bank details, status).
  - `Transaction` (log tracking amount, type, operator, timestamp).
- **Deliverable:** Database initialized (local SQLite or PostgreSQL docker instance) with schemas verified.

---

## Phase 2: Core Backend API (Phase 1 Logic)

Building the backend services and routes for wristbands, tracking, and payments.

### Step 2.1: Authentication & Operator Control
- **Action:** Implement operator signup, login, and JWT token issuance.
- **Deliverable:** Authentication middleware (`/login`, `/me`) ensuring only verified vendors/operators can perform state changes.

### Step 2.2: Wristband Management & Exports
- **Action:** Write endpoints to:
  - Create events.
  - Generate batches of wristband UUIDs.
  - Export generated wristband lists as a CSV file (`GET /events/:id/codes/export`).
- **Deliverable:** Script/endpoint that returns a clean CSV of QR urls for physical wristband printers.

### Step 2.3: Credit & Debit Logic (The Core Pfand engine)
- **Action:** Implement:
  - `POST /codes/:uuid/credit` (adds Pfand balance value, tracks operator).
  - `POST /codes/:uuid/debit` (deducts from Pfand balance first, then Cash balance. Verifies sufficient funds).
- **Deliverable:** Backend transactional tests confirming correct point deduction and operator logs.

---

## Phase 3: Customer Web Portal & Payments

Building the mobile-friendly web layout for event attendees.

### Step 3.1: Public Balance Interface
- **Action:** Set up frontend framework (React/Vite or simple Vanilla HTML/JS page) inside `/client`.
- **UI:** Customer views current cash and Pfand balances when visiting `/w/:uuid`.
- **Deliverable:** Clean, read-only dashboard layout optimized for mobile screens.

### Step 3.2: Stripe & PayPal Payment Integration
- **Action:** Set up Stripe Elements or PayPal SDK for top-ups.
- **Backend:** Endpoint to issue transaction intents (`POST /codes/:uuid/topup/intent`) and webhook processing (`/topup/confirm`).
- **Deliverable:** A customer can successfully add cash to their wristband via Apple Pay, Google Pay, or Credit Card on their phone.

---

## Phase 4: Operator & Vendor Web Applications

Building the authenticated views used by staff on the ground.

### Step 4.1: Live Camera Scanner Integration
- **Action:** Set up HTML5 camera scanner in the web client using `html5-qrcode` or `jsqr`.
- **Deliverable:** Live video view that instantly decodes URLs, extracts UUIDs, and forwards to the detail screen.

### Step 4.2: Operator Return Terminal
- **Action:** Operator detail view.
- **Actions:** Numeric keyboard interface to quickly increment returned items (e.g. "+3 cups", "+1 can").
- **Deliverable:** Drop-off operator can scan wristbands and add Pfand value in under 3 taps.

### Step 4.3: Vendor Checkout Terminal
- **Action:** Vendor detail view.
- **Actions:** Purchase checkout screen. Input total bill amount → Scan wristband → System verifies balance → Deducts Pfand first, then Cash.
- **Deliverable:** Vendor gets visual success/failure confirmation of transaction within seconds.

---

## Phase 5: Post-Event Refund Flow & Admin Panel

Handling event termination, email alerts, and payouts.

### Step 5.1: Expiry & Refund Registration
- **Action:** 
  - Admin changes Event status to "Ended" (Pfand balances instantly freeze/expire).
  - Web client shows the manual refund request form (Bank Name, Account Owner, IBAN, BIC) and email registration field on customer portal.
- **Deliverable:** Attendees can input bank details to request manual payouts.

### Step 5.2: Admin Payout Management Dashboard
- **Action:** 
  - Admin screen listing all pending refund requests.
  - Action button to export payout list to SEPA bank transfer formats (CSV/XML) or mark as "Paid".
- **Deliverable:** Admin can monitor total event stats, view active operators, and export a batch of payout requests to complete manual refunds.

---

## Phase 6: System Hardening, Testing & V1.0 Release

### Step 6.1: Load & Latency Testing
- Verify system latency is < 1 second for debit/credit operations with simulated concurrent traffic.
### Step 6.2: Final Audit logs & Double-Spend Protection
- Add database-level transaction locks (`SELECT FOR UPDATE`) on the wristband balances to prevent race conditions (double-scanning).
### Step 6.3: Production Build & Deployment
- Bundle the app (PWA setup), configure SSL, and test live flow with actual wristband mockups.
