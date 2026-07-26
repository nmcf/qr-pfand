# Phase 5: Post-Event Refund Flow & Admin Panel

## Overview
This phase handles the lifecycle event of the festival ending. Pfand balances expire, and attendees can request manual refunds for their remaining prepay cash balances. It also provides the Admin with the tools needed to process these payouts.

Builds entirely on the Phase 1-4 tech stack (React, Fastify, Prisma, Vanilla CSS).

---

## Task 5.1: Event State Management

**Goal:** Allow Admins to transition events between `DRAFT`, `ACTIVE`, and `ENDED` states, triggering frontend logic changes.

### Tasks
- [ ] Build Admin Event Control panel (`/admin/events/:id`):
  - Display current event status.
  - Buttons to "Activate Event" and "End Event".
- [ ] Connect to Backend:
  - Wire up `PATCH /events/:id/status`.
- [ ] Implement System-Wide Constraints based on Status:
  - If event is `ENDED`:
    - `POST /codes/:uuid/credit` (Operator add) must fail.
    - `POST /codes/:uuid/debit` (Vendor charge) must fail.
    - `POST /codes/:uuid/topup/intent` (Customer top-up) must fail.
    - Pfand balances are logically considered `0` on the frontend, even if the database still holds historical values.

**Deliverable:** Changing the event status to `ENDED` immediately halts all live financial transactions and invalidates further top-ups or vendor charges.

---

## Task 5.2: Customer Refund & Notification UI

**Goal:** Allow customers to provide their IBAN for manual cashout, and optionally register an email to be notified when the payout window is open.

### Tasks
- [ ] **Email Registration UI (Pre-End):**
  - Add a simple input field in the Customer Portal (`/w/:uuid`) for the user to submit their email address.
  - Calls `POST /codes/:uuid/register-email`.
- [ ] **Refund Request UI (Post-End):**
  - Update `CustomerPortal` logic: If `event.status === 'ENDED'`, hide top-up buttons and display the Refund Request form.
  - Form Fields: `Full Name`, `IBAN`, `BIC`.
  - Frontend validation for basic IBAN formatting.
  - Submits to `POST /codes/:uuid/refund-request`.
- [ ] **Confirmation State:**
  - Once submitted, change the wristband status to `REFUND_REQUESTED`.
  - Update the UI to show a "Refund Requested" success state (preventing duplicate submissions).

**Deliverable:** After an event ends, a customer can visit their QR link and securely submit their bank details to claim their remaining Cash Balance.

---

## Task 5.3: Admin Payout Management Dashboard

**Goal:** Give the event organiser a clear view of all requested refunds and provide tools to export them for bank processing.

### Tasks
- [ ] Create Backend Endpoint: `GET /events/:id/refunds`
  - Returns a list of all wristbands where `status === 'REFUND_REQUESTED'`.
  - Includes `uuid`, `cashBalance`, `refundName`, `refundIban`, `refundBic`.
- [ ] Build Admin Payout List UI (`/admin/events/:id/payouts`):
  - Data table displaying all pending refund requests.
  - Shows total sum of pending payouts.
- [ ] Build CSV Export functionality:
  - Add endpoint `GET /events/:id/refunds/export` which generates a CSV file of the payout data formatted for SEPA transfers (or generic accounting imports).
- [ ] Mark as Paid functionality:
  - Build endpoint `POST /codes/:uuid/mark-refunded` (or bulk update endpoint).
  - Updates wristband status to `REFUND_PAID` and creates a `REFUND_PAYOUT` transaction log zeroing out the cash balance.
  - Add a "Mark Paid" button in the Admin UI next to each row (and a "Mark All Paid" bulk action).

**Deliverable:** Admin can view a table of all users who requested a refund, download an Excel/CSV file to send to their bank, and mark them as paid in the system.

---

## Task 5.4: Analytics & Dashboard Summary (Optional/Bonus)

**Goal:** Provide the Admin with basic reporting on how the event performed.

### Tasks
- [ ] Create endpoint `GET /events/:id/stats`:
  - Calculate total Pfand points issued.
  - Calculate total Pfand points redeemed.
  - Calculate total Cash topped up via Stripe/PayPal.
  - Calculate total Cash spent at vendors.
- [ ] Display these metrics in the Admin Dashboard main view.

**Deliverable:** Organiser can see a high-level summary of financial flow across the entire event.

---

## Phase 5 Definition of Done

- [ ] Admin can End an event, properly freezing all scanning operations.
- [ ] Customers see the refund form ONLY when the event is Ended.
- [ ] Customers can successfully save their IBAN to the database.
- [ ] Admin can view all pending refunds and export them to CSV.
- [ ] Admin can mark refunds as completed, properly updating the wristband status.
