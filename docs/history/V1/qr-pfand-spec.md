# QR-Pfand — Product Specification

## 1. Overview

QR-Pfand is a hybrid deposit-return and cashless payment system for events. It tracks the return of reusable cups and cans and allows cashless payments via QR-coded wristbands. 

Customers receive a wristband at entry, which serves two main functions:
1. **Pfand (Deposit) Balance:** Earn credit by returning items at drop-off stations (valued in Euros, default €1.00 per item).
2. **Cash Balance:** Top up funds using their personal mobile device via PayPal, Apple Pay, or Google Pay.

Both balances are consolidated on the wristband QR code and can be used to make fast, cashless purchases at event vendors, minimizing queue times and vendor transaction fees. Transaction fees are fully absorbed by the event organiser.

## 2. Problem Statement

At large events (festivals, concerts, sporting events), single-use cups and cans create significant waste, while cash handling and credit card processing at individual vendor stalls introduce security risks, slow down lines, and incur high transaction fees. 

Traditional Pfand systems rely on physical tokens or cash deposits, which are easily lost and operationally complex. QR-Pfand digitises this process and integrates it with a closed-loop cashless payment system, tying deposits and prepayments to a single scannable wristband.

## 3. Users & Roles

| Role | Description |
|---|---|
| **Customer** | Event attendee wearing a QR wristband. Can scan their own wristband to view balances, top up cash via mobile payment, register email for notifications, and request manual payouts post-event. |
| **Drop-off Operator** | Staff at return stations who scan wristbands and credit value for returned items. |
| **Vendor / POS Operator** | Staff at food/drink stands who scan wristbands and deduct points or cash to pay for purchases. Tracked individually. |
| **Event Admin** | Organiser who sets up the event, configures point values, exports QR codes to CSV, monitors transaction feeds, and manages bank payouts. |

## 4. Core User Flows

### 4.1 Event Setup (Admin)
1. Admin creates a new event in the system.
2. Admin configures point/Pfand values (e.g., 1 cup = €1.00 Pfand credit) and connects payment gateways.
3. Admin generates a batch of unique QR codes for wristbands.
4. Admin exports the code list as a CSV file to send to an external wristband printer.

### 4.2 Customer Self-Service Top-Up (Customer Flow)
1. Customer scans the QR code on their wristband using their own smartphone camera.
2. The smartphone opens the public-facing QR-Pfand Web App (no app download required).
3. The page displays the customer's current **Pfand Balance** and **Cash Balance**.
4. Customer selects "Top Up Cash" and pays via **PayPal**, **Apple Pay**, or **Google Pay**.
5. The system instantly updates the **Cash Balance** associated with that wristband's UUID.
6. Customer can register their email address to receive notifications when it's time to collect refunds.

### 4.3 Item Return (Drop-off Operator)
1. Customer brings cups/cans to a drop-off point.
2. Operator (authenticated under their own profile) scans the customer's wristband QR code using the operator web app.
3. Operator enters the number of items returned.
4. System adds the corresponding value to the **Pfand Balance** on the QR code, logged under the operator's ID.

### 4.4 Point & Cash Redemption (Vendor / POS Operator)
1. Customer orders food/drinks at a stand.
2. Vendor (logged in individually) enters the purchase total.
3. Vendor scans the customer's wristband QR code.
4. The system automatically calculates the payment deduction:
   - First, apply eligible **Pfand Balance**.
   - Second, deduct the remaining amount from the customer's **Cash Balance**.
5. System verifies sufficient funds, processes the transaction, and logs it under the individual vendor's ID.

### 4.5 Post-Event Cash Refund
1. Once the event is over, Pfand balances expire. Cash balances remain.
2. Customer scans their QR code, visits the portal, and inputs their bank account details (Name, IBAN, BIC).
3. Admin views pending payout requests in the Admin Panel and processes the refunds manually.

## 5. System Architecture

### 5.1 High-Level Design

```
                     ┌────────────────────────┐
                     │  Customer Smartphone   │ (Self-service top-up &
                     │ (PayPal/Apple/Google)  │  refund request)
                     └──────────┬─────────────┘
                                │ (HTTPS)
                                ▼
┌─────────────────┐      ┌──────────────┐      ┌──────────────┐
│  Operator App   │◄────►│ Backend API  │◄────►│   Database   │
│  Camera / USB   │      │ (REST / WS)  │      │              │
└─────────────────┘      └──────┬───────┘      └──────────────┘
                                │
                                ▼
                     ┌────────────────────────┐
                     │    Payment Gateways    │
                     │ (Stripe, PayPal, etc.) │
                     └────────────────────────┘
```

### 5.2 QR Code Data

The QR code encodes a secure URL containing a unique identifier (UUID) (e.g., `https://qrpfand.app/w/550e8400-e29b-41d4-a716-446655440000`). 
- When scanned by a standard smartphone, it directs the customer to the web portal.
- When scanned by the operator web app, the app extracts the UUID and makes authenticated API requests.

### 5.3 Connectivity Assumptions
- Continuous Internet connectivity (WiFi or mobile data) is assumed for all devices.
- No offline caching or queueing is supported; operations fail gracefully with network timeout alerts.

### 5.4 Backend API

- RESTful API for all operations.
- Endpoints:
  - `POST /events` — Create a new event.
  - `POST /events/:id/codes` — Generate a batch of QR codes.
  - `GET /events/:id/codes/export` — Download generated codes as a CSV file.
  - `GET /codes/:uuid` — Look up a wristband's balances and status.
  - `POST /codes/:uuid/credit` — Add Pfand value (requires operator auth).
  - `POST /codes/:uuid/debit` — Deduct funds (requires vendor auth).
  - `POST /codes/:uuid/topup/intent` — Generate Stripe/PayPal payment intent.
  - `POST /codes/:uuid/topup/confirm` — Webhook/callback to credit the cash balance.
  - `POST /codes/:uuid/register-email` — Register customer email for refund window notifications.
  - `POST /codes/:uuid/refund-request` — Submit bank details (IBAN/BIC) for manual cashout.

### 5.5 Database

- **Wristbands (`codes`):**
  - `uuid` (primary key)
  - `event_id` (foreign key)
  - `pfand_balance` (Euros, expires after event)
  - `cash_balance` (Euros, eligible for refund)
  - `email` (nullable, for notification)
  - `refund_iban` / `refund_bic` / `refund_name` (nullable)
  - `status` (active / deactivated / claimed_refund)
- **Transactions:**
  - `id`, `code_uuid`, `type` (credit / debit / topup / refund_payout), `amount`, `operator_id` (vendor/operator identification), `timestamp`

## 6. Web App — UI Specification

### 6.1 Screens

#### Customer Self-Service Portal
- Balance display: **Prepaid Cash** and **Pfand Refund Credit** (Euros).
- Fast Top-Up buttons: **+€10**, **+€20**, **+€50**, or Custom Amount.
- Integrated Apple Pay / Google Pay button and PayPal checkout.
- **Refund Notification:** Simple email collection field to receive a notification once the manual refund window opens.
- **Refund Request Panel (Post-event):** visible when the event status is "Ended". Fields for Name, IBAN, and BIC to submit a manual refund request.

#### Operator Scanner & Detail Screens
- Camera viewfinder with scan overlay and support for USB scanner input.
- Detailed wristband dashboard showing balances, recent transactions, and custom buttons for Operator (credit cups) or Vendor (checkout transaction).
- Operators and Vendors must authenticate individually to access this screen.

## 7. QR Code Specification

| Property | Value |
|---|---|
| Format | QR Code (ISO 18004) |
| Content | Full URL with UUID v4 (e.g., `https://qrpfand.app/w/550e8400-e29b-41d4-a716-446655440000`) |
| Error Correction | Level H (30%) — for durability on wristbands |

## 8. Point & Fee Configuration

| Setting | Default | Description |
|---|---|---|
| `points_per_cup` | 1 | Points awarded per cup returned |
| `points_per_can` | 1 | Points awarded per can returned |
| `point_value_eur` | 1.00 | Euro value of one point |
| `min_topup_amount`| €5.00 | Minimum top-up amount |

## 9. Security Considerations
- Customers can only *view* and *add cash* or *request refunds* on their wristband URL. Operator and vendor debit/credit capability requires signed JWT headers from authenticated operator/vendor users.
- Webhook endpoints require cryptographic validation from payment processors.

## 10. Design Decisions & System Rules

Based on event constraints, the system operates under the following rules:

1. **Transaction Fees & Payouts:** Fully absorbed and managed by the event organiser.
2. **Refund of Unused Cash:** Handled manually post-event. Attendees scan their wristband QR code after the event, enter their bank account details (IBAN/BIC), and request a payout.
3. **Connectivity:** Active WiFi or mobile data is assumed to be available on all devices. No offline mode is required for the initial implementation.
4. **Authentication:** Individual logins for all operators and vendors. This allows granular tracking of which vendor or operator processed each credit, debit, or cashout transaction.
5. **QR Code Printing & Export:** Wristband codes are generated in the Admin Panel and exported as a CSV file containing the secure URLs. An external printing provider uses this CSV to print the physical wristbands.
6. **Point/Balance Expiry & Notifications:** Points expire when the event ends. To facilitate cash balance refunds, attendees can register their email address on the portal to receive notifications about refund collection windows.
7. **Currency:** The system operates strictly in Euros (€).

