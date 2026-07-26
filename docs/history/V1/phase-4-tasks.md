# Phase 4: Operator & Vendor Web Applications

## Confirmed Tech Stack Additions

Builds on top of previous phases. New additions specifically for the staff-facing tools:

| Layer | Choice |
|---|---|
| **QR Scanning** | `html5-qrcode` (Robust, supports camera streams and physical USB scanners) |
| **Auth State** | React Context + LocalStorage |
| **Styling** | Vanilla CSS (High contrast, large touch targets for outdoor use) |
| **API Client** | Axios (configured with interceptors for JWT injection) |

---

## Task 4.1: Authentication Context & Routing

**Goal:** Provide secure login for staff and protect operator/vendor routes on the frontend.

### Tasks
- [ ] Create an `AuthProvider` using React Context to manage:
  - `token` (JWT stored in `localStorage`).
  - `user` (decoded payload containing ID, role, eventId).
  - `login(email, password)` and `logout()` functions.
- [ ] Configure Axios interceptor (`api/index.ts`) to automatically attach `Authorization: Bearer <token>` to requests and handle 401s by triggering a logout.
- [ ] Build `/login` view:
  - Simple form with Email and Password fields.
  - Submits to `POST /auth/login`.
  - On success, saves token to context/storage and redirects to the appropriate dashboard based on `role`.
- [ ] Create a `ProtectedRoute` wrapper component that checks the user's role:
  - Restricts `/operator/*` to `OPERATOR` role.
  - Restricts `/vendor/*` to `VENDOR` role.

**Deliverable:** Staff can log in. Unauthorized users cannot access `/operator` or `/vendor` routes.

---

## Task 4.2: Universal Scanner Component

**Goal:** Create a reliable, high-performance scanning interface that works for both operators and vendors.

### Tasks
- [ ] Install `html5-qrcode` in `/client`.
- [ ] Create a reusable `Scanner` component:
  - Initializes `Html5Qrcode` instance.
  - Renders a full-screen or prominent camera viewfinder.
  - Supports switching between front/back cameras on mobile devices.
  - Listens for global keydown events to support physical USB barcode scanners (which act as keyboards).
- [ ] Implement decode logic:
  - When a QR code is detected, parse the URL (e.g., `https://qrpfand.app/w/<uuid>`).
  - Extract the UUID from the string.
  - Play a short success "beep" sound (audio API) and vibrate (haptics API) to provide immediate physical feedback.
  - Trigger a callback prop (`onScan(uuid)`).
- [ ] Handle permissions gracefully (prompt user to allow camera access, show clear errors if denied).

**Deliverable:** A robust scanner component that rapidly extracts UUIDs from QR codes via camera or USB scanner, providing sensory feedback.

---

## Task 4.3: Operator Return Terminal

**Goal:** Allow drop-off operators to quickly scan a wristband and add Pfand value for returned cups/cans.

### Tasks
- [ ] Build the Operator Dashboard (`/operator`):
  - Renders the `Scanner` component as the primary interface.
- [ ] Build the Operator Wristband Detail View (`/operator/w/:uuid`):
  - Fetches wristband details (balances) via React Query.
  - Displays large, high-contrast buttons for adding items:
    - `[ +1 Cup ]`, `[ +5 Cups ]`, `[ +1 Can ]`
  - Keeps a running "Items to Return" tally.
  - Large **"Confirm Return"** button.
- [ ] Integrate with Backend:
  - On confirm, call `POST /codes/:uuid/credit` with the total items.
  - Show a massive green "Success" checkmark modal.
  - Auto-navigate back to the `Scanner` view after 2 seconds for the next customer.

**Deliverable:** An operator can scan a wristband, tap "+3 Cups", confirm, and be ready for the next customer in under 3 taps total.

---

## Task 4.4: Vendor Checkout Terminal

**Goal:** Allow POS vendors to deduct funds quickly, utilizing Pfand balances first.

### Tasks
- [ ] Build the Vendor Dashboard (`/vendor`):
  - Input field for "Total Bill Amount" (e.g., €15.50). Includes a numeric keypad layout for fast touchscreen entry.
  - "Scan to Pay" button that activates the `Scanner`.
- [ ] Build the Checkout Flow:
  - Vendor enters amount -> Scans Wristband -> Backend called.
  - Call `POST /codes/:uuid/debit` with the `{ amount }`.
- [ ] Handle Transaction Result:
  - **Success:** Show a clear green screen detailing the deduction breakdown (e.g., "€2.00 from Pfand, €13.50 from Cash").
  - **Insufficient Funds:** Show a bold red screen ("Insufficient Balance: Customer needs €X.XX more").
  - **Error (e.g., deactivated):** Show specific error message.
- [ ] Provide a manual override button to return to the scanner or amount entry instantly.

**Deliverable:** A vendor can type a bill amount, scan a wristband, and immediately see if the payment was successful, without needing to interact with a physical credit card terminal.

---

## Phase 4 Definition of Done

- [ ] JWT Auth works seamlessly across reloads using LocalStorage.
- [ ] Camera scanner works reliably on iOS Safari and Android Chrome.
- [ ] USB scanner wedge input is supported.
- [ ] Operator terminal successfully credits Pfand to wristbands using the authenticated API.
- [ ] Vendor terminal successfully debits wristbands.
- [ ] UI provides distinct auditory and visual feedback for scanning and transaction success/failure.
- [ ] UI is optimized for bright sunlight (high contrast, large typography) and fast throughput.
