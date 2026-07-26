# QR-Pfand — Manual Testing Guide

Step-by-step instructions to start the service and exercise every feature. Verified end-to-end on 2026-07-26.

> **Two ways to run — pick based on what you want to test:**
>
> | | Option 1 — Dev mode (**recommended**) | Option 2 — Docker Compose (prod stack) |
> |---|---|---|
> | Command | Postgres in Docker + app via `pnpm dev` | `docker compose up --build` |
> | App URL | `https://localhost:5173` | `http://localhost:8080` |
> | Customer **top-up** (sandbox, no Stripe) | ✅ works | ❌ needs real Stripe test keys |
> | Everything else | ✅ | ✅ |
>
> Use **Option 1** to test all features (it enables the sandbox top-up). Use **Option 2** to smoke-test the real deployable stack.

Seeded admin login (both options): **`admin@festival.com`** / **`securePassword123`**.

---

## Prerequisites

- Docker + Docker Compose, Node 22, pnpm 11.
- From the repo root: `pnpm install`.
- A `.env` at the repo root (for compose) and `server/.env` (for dev mode). If missing, `cp .env.example .env`, generate secrets with `openssl rand -hex 32` for `JWT_SECRET` and `PII_ENCRYPTION_KEY`, and set a placeholder `STRIPE_WEBHOOK_SECRET`. `server/.env` needs at least `DATABASE_URL=postgresql://qrpfand:password@localhost:5433/qrpfand` and `JWT_SECRET=...` (and **no** `NODE_ENV`, so the sandbox stays enabled).

---

## Option 1 — Dev mode (full features)

```bash
# 1. Postgres only, in Docker
docker compose up -d db

# 2. Apply migrations + seed the admin & demo event (Prisma reads server/.env)
cd server
pnpm exec prisma migrate deploy
pnpm db:seed          # -> admin@festival.com / securePassword123, event "Solstice Beats 2026"
cd ..

# 3. Start the API (dev = sandbox top-up enabled) and the client, in two terminals
pnpm --filter qr-pfand-server dev     # API on http://localhost:3000
pnpm --filter qr-pfand-client dev     # client on https://localhost:5173
```

Open **https://localhost:5173** (accept the self-signed-cert warning — the dev server uses HTTPS for camera access).

## Option 2 — Docker Compose (production stack)

```bash
docker compose up --build             # db -> migrate -> server -> client
# once healthy, seed from the host against the published DB port:
cd server && DATABASE_URL=postgresql://qrpfand:password@localhost:5433/qrpfand pnpm db:seed && cd ..
```

- Client: **http://localhost:8080**  ·  API: **http://localhost:3000/health**  ·  DB: `localhost:5433`.
- The stack starts in order and the server waits for migrations. Customer top-up is disabled here (production mode → needs live Stripe); test top-up with Option 1.

## Fresh start / reset

```bash
docker compose down -v      # stop and DELETE the database volume
# then re-run Option 1 or 2 from the top (migrate + seed again)
```

---

## Feature tests

For each: **UI** = what to click; **API** = a curl equivalent. `API=http://localhost:3000` for both options. Grab an admin token once:

```bash
API=http://localhost:3000
TOKEN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@festival.com","password":"securePassword123"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
```

### 1. Health

`curl $API/health` → `{"status":"ok","version":"0.1.0"}`.

### 2. Admin login

**UI:** go to `/staff/login`, sign in with the seeded admin → lands on the Admin panel. **Expected:** "All Events" and "Vendors" tabs.

### 3. Create & configure an event

**UI:** Admin → **+ New Event** (name, Pfand value/item, min top-up). Then **Manage** it → set **status ACTIVE** (dropdown), toggle **Payments** and **Top-Up** features on.
**API:**
```bash
EVENT=$(curl -s $API/events -H "Authorization: Bearer $TOKEN" | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])')  # seeded demo event
curl -s -X PATCH $API/events/$EVENT/status -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"status":"ACTIVE"}'
```
**Expected:** event shows `ACTIVE`. (Top-ups/debits only work while `ACTIVE` with the matching feature flag on.)

### 4. Generate wristbands + CSV export

**UI:** Manage event → **Wristbands** tab → *Generate Wristband Codes* → enter a count → generates UUIDs (click any to copy). Statistics/other admin tabs update.
**API:**
```bash
UUID=$(curl -s -X POST $API/events/$EVENT/codes/generate -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"count":5}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["uuids"][0])'); echo $UUID
curl -s $API/events/$EVENT/codes/export -H "Authorization: Bearer $TOKEN"   # CSV of QR URLs
```
**Expected:** 5 UUIDs created; CSV has `uuid,qr_url,status` rows.

### 5. Customer portal (public, no login)

**UI:** open `/w/<UUID>` (this is what the QR resolves to). **Expected:** event name, Cash + Pfand balances (both €0.00 initially), a QR image, and — while ACTIVE — a **Top Up** button.
**API:** `curl $API/codes/$UUID` → balances + status.

### 6. Customer top-up — sandbox *(Option 1 only)*

**UI:** on `/w/<UUID>` → **Top Up Cash Balance** → enter an amount + **email** → **Pay** → you're redirected to a mock checkout → **Authorize Mock Payment** → back on the portal, **Cash Balance increases**. (The email you enter is remembered and required later for a refund.)
**API:**
```bash
URL=$(curl -s -X POST $API/codes/$UUID/topup/intent -H 'Content-Type: application/json' -d '{"amount":25,"email":"guest@example.com"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["url"])')
INTENT=$(python3 -c "import urllib.parse as u;print(u.parse_qs(u.urlparse('$URL').query)['intentId'][0])")
curl -s -X POST $API/payments/mock/confirm -H 'Content-Type: application/json' -d "{\"intentId\":\"$INTENT\"}"
curl -s $API/codes/$UUID   # cashBalance now 25.00
```
**Expected:** cash balance = €25.00; a `TOPUP` transaction recorded; `email` bound to the wristband.

### 7. Operator — credit Pfand for returns

Create an operator, then use the Operator terminal.
```bash
curl -s -X POST $API/auth/users -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"email":"op@festival.com","password":"oppassword1","name":"Return Op","role":"OPERATOR"}'
```
**UI:** log out, sign in at `/staff/login` as `op@festival.com` → `/staff/operator`. Scan/enter a wristband UUID, tap the quick buttons (e.g. **+5 Cans**) → Pfand credited.
**API (admin can also credit):**
```bash
curl -s -X POST $API/codes/$UUID/credit -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"itemCount":4,"itemType":"CAN"}'
curl -s $API/codes/$UUID   # pfandBalance += pfandValuePerItem * 4
```
**Expected:** with the demo event's €2.00/item, 4 cans → **€8.00 Pfand**; a `PFAND_CREDIT` transaction.

### 8. Vendor — debit a purchase (Pfand first, then Cash)

Create a vendor assigned to the event (UI: Admin → Vendors → **+ New Vendor**; or API):
```bash
curl -s -X POST $API/auth/users -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"email\":\"vendor@festival.com\",\"password\":\"vendorpass1\",\"name\":\"Bar 1\",\"role\":\"VENDOR\",\"eventId\":\"$EVENT\"}"
```
**UI:** sign in as the vendor → `/staff/vendor`. Enter a total, scan the wristband → confirms the split (Pfand then Cash).
**API:**
```bash
curl -s -X POST $API/codes/$UUID/debit -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"amount":10}'
```
**Expected (after §6 + §7: cash 25, pfand 8):** a €10 charge draws **€8 Pfand + €2 Cash** → pfand €0, cash €23; `PFAND_DEBIT` + `CASH_DEBIT` transactions. Over-charging beyond the total balance returns `INSUFFICIENT_FUNDS` (400).

### 9. Admin — stats, transactions, wristbands

**UI:** Manage event → **Statistics** (totals), **Transactions** (filter by type / search full UUID), **Wristbands** (search, paginate).
**API:** `curl $API/events/$EVENT/stats -H "Authorization: Bearer $TOKEN"` · `.../transactions` · `.../wristbands`.

### 10. Vendor lockout

**UI:** Admin → Vendors → open the vendor → set status **INACTIVE**. Then as that vendor, try to debit → rejected (`VENDOR_NOT_ACTIVE`), and the terminal locks out.

### 11. Post-event refund flow

1. **End the event** — Admin → Manage → status **ENDED** (confirm the freeze prompt). Top-ups/debits now rejected.
   `curl -s -X PATCH $API/events/$EVENT/status -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"status":"ENDED"}'`
2. **Customer requests refund** — on `/w/<UUID>` the portal now shows the refund form (Full Name, IBAN, BIC, **Email**). The email **must match** the one used at top-up (§6).
   ```bash
   curl -s -X POST $API/codes/$UUID/refund-request -H 'Content-Type: application/json' \
     -d '{"fullName":"Guest User","iban":"DE89370400440532013000","bic":"COBADEFFXXX","email":"guest@example.com"}'
   ```
   **Expected:** `{"status":"ok"}`; wristband status → `REFUND_REQUESTED`. Pfand is **not** refundable — only the cash balance.
3. **Admin settles** — Admin → Manage → **Refund Requests**: see the (decrypted) bank details + cash amount, **Export SEPA CSV**, then **Mark Refunded**.
   ```bash
   curl -s $API/events/$EVENT/refunds -H "Authorization: Bearer $TOKEN"            # decrypted list
   curl -s $API/events/$EVENT/refunds/export -H "Authorization: Bearer $TOKEN"     # SEPA CSV (amount = cash only)
   curl -s -X POST $API/codes/$UUID/mark-refunded -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}'
   ```
   **Expected:** payout = cash balance; wristband → `REFUND_PAID`, cash zeroed; `REFUND_PAYOUT` transaction.

### 12. Refund guard rails (negative tests)

- Wrong email → `400 EMAIL_VERIFICATION_FAILED`.
- Event not ended → `400 EVENT_NOT_ENDED`.
- No cash (Pfand only) → `400 NO_BALANCE_TO_REFUND`.
- Second refund request on an already-requested band → `400 WRISTBAND_NOT_ACTIVE` (first-write-wins).
- Malformed IBAN → `400 VALIDATION_FAILED`.

### 13. Stripe refund/dispute reconciliation

If a card top-up is later refunded/charged back, the webhook reverses the cash (clamped at zero, recorded as `TOPUP_REVERSAL`). This needs live Stripe + `stripe listen` to trigger manually; it is covered by unit tests (`server/src/tests/webhooks.test.ts`). To see the logic, run the automated tests below.

---

## Automated tests

```bash
pnpm lint && pnpm typecheck && pnpm build     # static gates (0 warnings)
pnpm --filter qr-pfand-client test            # client (Vitest + RTL)
# server tests need a DB + env:
export DATABASE_URL=postgresql://qrpfand:password@localhost:5433/qrpfand \
       JWT_SECRET=test NODE_ENV=test PII_ENCRYPTION_KEY=$(printf '0%.0s' {1..64})
cd server && pnpm exec prisma migrate deploy && pnpm test    # 29 tests
```

## Troubleshooting

- **Top-up does nothing / 404 on confirm:** you're on the Docker Compose stack (production) where the sandbox is off — use Option 1 (dev mode).
- **Server won't boot in dev:** ensure `server/.env` has `DATABASE_URL` (localhost:5433) + `JWT_SECRET` and **no** `NODE_ENV=production`.
- **`docker compose up` server crash-loops:** the root `.env` is missing `PII_ENCRYPTION_KEY` (required in production).
- **Refund rejected unexpectedly:** the refund email must match the top-up email; the event must be `ENDED`; there must be a cash (not Pfand) balance.
- **DB out of sync after schema edits:** re-run `pnpm exec prisma migrate deploy` (never `db push`).
