# QR Pfand — Redirect Payment Flow Architecture

## Current Architecture (Problem)

### Description
`CheckoutForm.tsx` contains all payment UI inline: Stripe `<Elements>` / `<CardElement>` for production, and a full set of local mock card inputs (Name, Card Number, Expiry, CVC) for sandbox mode. This couples payment entry to the customer dashboard, bloats the component with format masks and processing state, and prevents the user from seeing a focused, full-screen payment sheet.

### Root Cause
- `CustomerPortal.tsx` embeds `<CheckoutForm>` as an inline card inside the dashboard layout — no screen transition, no redirect.
- `CheckoutForm.tsx` shoulders responsibility for both amount capture AND card data collection in a single form.
- The sandbox mock inputs (`handleCardNumberChange`, `handleExpiryChange`, `handleCvcChange`, `processing` overlay) are entangled with the production Stripe path via shared state, making the component hard to reason about.
- The backend `/codes/:uuid/topup/intent` route returns a Stripe `clientSecret` (or a `mock` flag), but the frontend must then call Stripe's `confirmCardPayment` or parse the mock flag locally — no redirect URL abstraction exists.

---

## 1. Frontend Re-Architecture — `CheckoutForm.tsx`

### Description
Strip `CheckoutForm.tsx` down to a pure **amount-capture** surface. All card entry moves to a dedicated redirect page. The form's only job: collect the euro amount, POST it to the backend, receive a redirect URL, and navigate the browser there.

### Technical Action Plan

#### File: `client/src/components/CheckoutForm.tsx`

**A. Remove all card-specific state and handlers**

Delete the following (exact lines reference the current file):
- Lines 21–24: `cardName`, `cardNumber`, `expiry`, `cvc` state declarations
- Lines 25–26: `processing`, `success` state declarations
- Lines 28–40: `handleCardNumberChange`, `handleExpiryChange`, `handleCvcChange` functions
- Lines 76–111: `handleMockSubmit` function entirely (no longer needed)
- Lines 113–223: Entire sandbox-mode return block (`if (SANDBOX_MODE) { ... }`)
- Lines 2–3: Stripe imports (`Elements`, `CardElement`, `useStripe`, `useElements`, `loadStripe`)
- Line 6: `stripePromise` constant

**B. Simplify state**

```ts
const [amount, setAmount] = useState('10');
const [loading, setLoading] = useState(false);
const [error, setError] = useState<string | null>(null);
```

**C. Update `handleRealSubmit` to redirect**

```ts
const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  setLoading(true);
  setError(null);

  try {
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid amount');
      setLoading(false);
      return;
    }

    const { url } = await createTopupIntent(uuid, parsedAmount);
    window.location.href = url;
  } catch (err: any) {
    setError(err?.response?.data?.error || err.message || 'Payment failed');
    setLoading(false);
  }
};
```

The key change: `createTopupIntent` now returns `{ url: string }` instead of `{ clientSecret, mock }`. The frontend performs a full-page redirect — no Stripe JS SDK needed on the dashboard at all.

**D. Simplified render**

```tsx
return (
  <form onSubmit={handleSubmit} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
    <h2 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Top Up Balance</h2>

    <div>
      <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>
        Amount (&euro;)
      </label>
      <input
        type="number"
        step="0.01"
        min="1"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        disabled={loading}
      />
    </div>

    {error && <p style={{ color: 'var(--error)', fontSize: '0.875rem' }}>{error}</p>}

    <div style={{ display: 'flex', gap: '0.75rem' }}>
      <button type="button" onClick={onCancel} style={{ flex: 1, background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} disabled={loading}>
        Cancel
      </button>
      <button type="submit" className="btn-primary" style={{ flex: 1 }} disabled={loading || !amount}>
        {loading ? 'Redirecting...' : 'Pay'}
      </button>
    </div>
  </form>
);
```

**E. Export simplification**

Remove the `Elements` wrapper. The default export becomes the component directly — no `SANDBOX_MODE` branching, no Stripe provider:

```tsx
export default function CheckoutForm(props: Props) {
  return <CheckoutFormInner {...props} />;
}
```

#### File: `client/src/api/wristbands.ts`

Update the `createTopupIntent` return type:

```ts
export async function createTopupIntent(uuid: string, amount: number): Promise<{ url: string }> {
  const { data } = await axios.post<{ url: string }>(
    `${API_BASE}/codes/${uuid}/topup/intent`,
    { amount }
  );
  return data;
}
```

---

## 2. New Client Route — Mock Redirect Panel

### Description
Create a new standalone page at `/payment/mock-checkout` that hosts the full card input form in an isolated, focused layout. This page is only reachable in sandbox mode (the production path redirects to `checkout.stripe.com`).

### Technical Action Plan

#### File: `client/src/App.tsx`

Add the new route inside `<Routes>`:

```tsx
<Route path="/payment/mock-checkout" element={<MockCheckout />} />
```

#### File: `client/src/components/MockCheckout.tsx`

**A. Component outline**

```tsx
import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';

const API_BASE = '/api';

export default function MockCheckout() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const intentId = searchParams.get('intentId') || '';
  const amount = searchParams.get('amount') || '0';
  const returnUrl = searchParams.get('returnUrl') || '/';

  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Format masks (reused from the current CheckoutForm)
  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
    const formatted = raw.replace(/(\d{4})(?=\d)/g, '$1 ');
    setCardNumber(formatted);
  };
  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 4);
    setExpiry(raw.length > 2 ? `${raw.slice(0, 2)}/${raw.slice(2)}` : raw);
  };
  const handleCvcChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCvc(e.target.value.replace(/\D/g, '').slice(0, 4));
  };

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      await axios.post(`${API_BASE}/payments/mock/confirm`, { intentId });
      // On success, redirect back to the customer portal
      const successUrl = new URL(returnUrl, window.location.origin);
      successUrl.searchParams.set('payment', 'success');
      window.location.href = successUrl.toString();
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message || 'Payment confirmation failed');
      setProcessing(false);
    }
  };

  // ... render (see below)
}
```

**B. Visual layout**

Full-screen centered payment sheet using the existing CSS variable system:

```tsx
return (
  <div style={{
    minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--bg-primary)', padding: '1rem',
  }}>
    <form onSubmit={handleAuthorize} style={{
      position: 'relative', width: '100%', maxWidth: 420,
      background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)',
      padding: '2rem', boxShadow: '0 4px 24px rgba(0,0,0,0.35)',
    }}>
      <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.25rem' }}>
        Mock Payment
      </h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
        Amount: &euro;{Number(amount).toFixed(2)}
      </p>

      {processing && (
        <div style={{
          position: 'absolute', inset: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(0,0,0,0.55)', borderRadius: 'var(--radius-md)', zIndex: 10,
        }}>
          <div className="spinner" />
        </div>
      )}

      {/* Cardholder Name */}
      <label style={{ ...labelStyle }}>Name on Card</label>
      <input type="text" value={cardName} onChange={e => setCardName(e.target.value)}
             placeholder="Max Mustermann" disabled={processing} style={{ ...inputStyle, marginBottom: '1rem' }} />

      {/* Card Number */}
      <label style={{ ...labelStyle }}>Card Number</label>
      <input type="text" inputMode="numeric" value={cardNumber} onChange={handleCardNumberChange}
             placeholder="4242 4242 4242 4242" maxLength={19} disabled={processing}
             style={{ ...inputStyle, marginBottom: '1rem' }} />

      {/* Expiry + CVC row */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <div style={{ flex: 1 }}>
          <label style={{ ...labelStyle }}>Expiry (MM/YY)</label>
          <input type="text" inputMode="numeric" value={expiry} onChange={handleExpiryChange}
                 placeholder="MM/YY" maxLength={5} disabled={processing}
                 style={{ ...inputStyle, width: '100%' }} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ ...labelStyle }}>CVC</label>
          <input type="text" inputMode="numeric" value={cvc} onChange={handleCvcChange}
                 placeholder="123" maxLength={4} disabled={processing}
                 style={{ ...inputStyle, width: '100%' }} />
        </div>
      </div>

      {error && <p style={{ color: 'var(--error)', fontSize: '0.875rem', marginBottom: '1rem' }}>{error}</p>}

      <button type="submit" className="btn-primary" style={{ width: '100%' }}
              disabled={processing || !cardName || !cardNumber || !expiry || !cvc}>
        {processing ? 'Authorizing...' : 'Authorize Mock Payment'}
      </button>
    </form>
  </div>
);
```

Style constants (extracted or inlined):

```ts
const labelStyle: React.CSSProperties = {
  display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem',
  marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.04em',
};

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-primary)', border: '1px solid var(--border-color)',
  borderRadius: 'var(--radius-sm)', padding: '0.75rem 1rem',
  color: 'var(--text-primary)', fontSize: '1rem', width: '100%', boxSizing: 'border-box',
};
```

**C. Edge cases**

- Missing query params (`intentId`, `amount`, `returnUrl`): show an error state with a link back to the dashboard.
- Expired intent (backend 404): show "This payment session has expired" with a link to return to the dashboard.
- Double-submit guard via `processing` flag + overlay.
- Browser refresh mid-flow: the intent is already created on the backend; re-submitting should either succeed or return a clear error.

### `CustomerPortal.tsx` — Payment Return Handling

**Description:** When the user is redirected back from the payment flow, the URL carries `?payment=success` or `?payment=cancelled`. The component must consume these flags exactly once, then strip them from the address bar to prevent duplicate animations on manual refresh.

**Technical Action Plan:**

**A. Detect payment outcome on mount**

Add a `useEffect` that runs on component mount (or when `data` is available) and inspects `window.location.search`:

```tsx
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

// Inside CustomerPortal:
const [searchParams] = useSearchParams();
const paymentOutcome = searchParams.get('payment'); // 'success' | 'cancelled' | null

useEffect(() => {
  if (paymentOutcome === 'success') {
    // Show a green success banner (dismissible or auto-fade)
    // refetch() is called automatically by react-query on mount
  } else if (paymentOutcome === 'cancelled') {
    // Show a neutral info banner: "Payment was cancelled"
  }

  if (paymentOutcome) {
    // Strip query params — no stale flags on refresh
    window.history.replaceState({}, '', window.location.pathname);
  }
}, []); // run once on mount
```

**B. State for the outcome banner**

```tsx
const [paymentMessage, setPaymentMessage] = useState<string | null>(null);

useEffect(() => {
  if (paymentOutcome === 'success') {
    setPaymentMessage('Top-up successful!');
  } else if (paymentOutcome === 'cancelled') {
    setPaymentMessage('Payment was cancelled.');
  }

  if (paymentOutcome) {
    window.history.replaceState({}, '', window.location.pathname);
    // Auto-dismiss after 5 seconds
    const timer = setTimeout(() => setPaymentMessage(null), 5000);
    return () => clearTimeout(timer);
  }
}, []);
```

**C. Render the banner**

Insert above the balance cards:

```tsx
{paymentMessage && (
  <div className="card" style={{
    borderColor: paymentOutcome === 'success' ? 'var(--accent-primary)' : 'var(--text-secondary)',
    textAlign: 'center', marginBottom: '1rem',
  }}>
    <p style={{
      color: paymentOutcome === 'success' ? 'var(--accent-primary)' : 'var(--text-secondary)',
      fontWeight: 600,
    }}>
      {paymentMessage}
    </p>
  </div>
)}
```

**D. Key behaviors**

| Scenario | Behavior |
|---|---|
| First arrival with `?payment=success` | Green banner appears, `refetch()` fires, params stripped |
| Manual refresh (F5) on bare `/w/:uuid` | No banner, no stale param |
| User navigates away and back via browser back | The `replaceState` already cleaned the URL; no duplicate |
| `?payment=cancelled` return | Info banner, no balance change, params stripped |

---

## 3. Backend Intent Management Refactor

### Description
The server's `/codes/:uuid/topup/intent` route changes from returning a Stripe `clientSecret` (or `{ mock: true, newBalance }`) to returning a **redirect URL**. In sandbox mode, this URL points to our internal `/payment/mock-checkout` route. In production, it points to a Stripe Checkout Session URL.

### Technical Action Plan

#### File: `server/src/modules/wristbands/wristbands.routes.ts`

Rewrite the topup/intent handler:

```ts
fastify.post('/:uuid/topup/intent', {
  config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const { uuid } = request.params as { uuid: string };
  const body = TopupSchema.parse(request.body);

  const wristband = await prisma.wristband.findUnique({
    where: { uuid },
    include: { event: true },
  });
  if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
  if (wristband.event.status !== 'ACTIVE') return reply.code(400).send({ error: 'EVENT_NOT_ACTIVE' });

  if (process.env.NODE_ENV !== 'production') {
    // Sandbox mode: return an internal redirect URL
    const intentId = paymentService.createSandboxIntent(uuid, body.amount);
    const returnUrl = `${request.protocol}://${request.hostname}/w/${uuid}`;
    const mockUrl = `/payment/mock-checkout?intentId=${intentId}&amount=${body.amount}&returnUrl=${encodeURIComponent(returnUrl)}`;
    return { url: mockUrl };
  }

  // Production: create a Stripe Checkout Session and return its URL
  const session = await service.createStripeCheckoutSession(uuid, body.amount, request.headers.origin || '');
  return { url: session.url };
});
```

#### File: `server/src/modules/payments/payments.service.ts`

**In-memory sandbox intent store**

Define a type-safe, module-scoped `Map` — no database, no migration. The key field is `wristbandUuid` (not `uuid`) for consistency with all guard lookups in Section 4:

```ts
interface SandboxIntent {
  id: string;
  wristbandUuid: string;
  amount: number;
  status: 'PENDING' | 'COMPLETED';
  createdAt: number;
}

const sandboxIntents = new Map<string, SandboxIntent>();

let intentCounter = 0;
function generateIntentId(): string {
  return `sandbox_intent_${Date.now()}_${++intentCounter}`;
}
```

**A. `createSandboxIntent`**

Generates a unique ID, stores the intent in the Map, returns the ID:

```ts
createSandboxIntent(uuid: string, amount: number): string {
  const id = generateIntentId();
  sandboxIntents.set(id, {
    id,
    wristbandUuid: uuid,
    amount,
    status: 'PENDING',
    createdAt: Date.now(),
  });
  return id;
}
```

**B. `confirmSandboxIntent`**

Looks up the intent in the Map, validates it, executes the topup, marks it completed:

```ts
async confirmSandboxIntent(intentId: string) {
  const intent = sandboxIntents.get(intentId);
  if (!intent) throw new Error('INTENT_NOT_FOUND');
  if (intent.status !== 'PENDING') throw new Error('INTENT_ALREADY_PROCESSED');

  // Expire intents older than 15 minutes
  if (Date.now() - intent.createdAt > 15 * 60 * 1000) {
    sandboxIntents.delete(intentId);
    throw new Error('INTENT_EXPIRED');
  }

  // Execute the same logic as executeSandboxTopup
  const result = await executeSandboxTopup(intent.wristbandUuid, intent.amount);

  intent.status = 'COMPLETED';
  return { cashBalance: result.cashBalance };
}
```

> The `executeSandboxTopup` helper is extracted from the existing `wristbands.service.ts` `executeSandboxTopup` method and either imported or duplicated here. If duplicated, the original method in `wristbands.service.ts` is updated to delegate to this shared function to keep the topup logic in one place.

**C. `getSandboxIntent` accessor (needed by mock/confirm guard in Section 4):**

```ts
getSandboxIntent(intentId: string): SandboxIntent | undefined {
  return sandboxIntents.get(intentId);
}
```

**D. `createStripeCheckoutSession`**

Uses Stripe's Checkout Sessions API (instead of raw PaymentIntents) to generate a hosted payment page URL.

```ts
async createStripeCheckoutSession(uuid: string, amount: number, origin: string) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: [{
      price_data: {
        currency: 'eur',
        product_data: { name: `Top-up for wristband ${uuid.slice(0, 8)}...` },
        unit_amount: Math.round(amount * 100),
      },
      quantity: 1,
    }],
    metadata: { wristbandUuid: uuid },
    success_url: `${origin}/w/${uuid}?payment=success`,
    cancel_url: `${origin}/w/${uuid}?payment=cancelled`,
  });
  return { url: session.url };
}
```

#### New Endpoint: `POST /api/payments/mock/confirm`

```ts
// In a new file: server/src/modules/payments/payments.routes.ts
fastify.post('/mock/confirm', async (request, reply) => {
  const { intentId } = request.body as { intentId: string };
  try {
    const result = await paymentService.confirmSandboxIntent(intentId);
    return { status: 'ok', newBalance: result.cashBalance };
  } catch (err: any) {
    return reply.code(400).send({ error: err.message });
  }
});
```

The `confirmSandboxIntent` method looks up the intent in the `sandboxIntents` Map, validates status and expiry, executes the same logic as `executeSandboxTopup`, marks the intent as `COMPLETED` (in-memory), and returns the new balance. Old entries can be lazily garbage-collected by checking the `createdAt` timestamp at confirmation time — no background sweep timer needed.

---

## 4. Per-Event Feature Flags (Pfand-Only Mode Modular Enforcement)

### Description
Add two per-event boolean flags — `featuresPaymentsEnabled` and `featuresTopUpEnabled` — that let an Administrator transform any event into a pure deposit-return utility. When payments are disabled, vendor debit/purchase is blocked and the terminal auto-skips to credit mode. When top-ups are disabled, the customer portal hides the cash balance card and "Top Up" button, and `<CheckoutForm>` is completely unmounted (not merely hidden via CSS). The architecture spans 5 layers: database schema, admin API, admin panel UI, customer portal, vendor terminal, and backend route guards.

### 4.1 Database Schema — `server/prisma/schema.prisma`

Add two `Boolean` columns to the `Event` model (lines 53–62), defaulting to `true` so existing events are unaffected:

```prisma
model Event {
  id                String        @id @default(uuid()) @db.Uuid
  name              String
  status            EventStatus   @default(DRAFT)
  pfandValuePerItem Decimal
  minTopupAmount    Decimal

  // --- Feature flags ---
  featuresPaymentsEnabled Boolean  @default(true)
  featuresTopUpEnabled     Boolean @default(true)

  wristbands        Wristband[]
  transactions      Transaction[]
  vendors           VendorEvent[]
}
```

**Migration:** Run `npx prisma migrate dev --name add_feature_flags_to_event` then `npx prisma generate`.

#### Cascading / Transition Rules

| Current Status | Action | Behaviour |
|---|---|---|
| `ACTIVE` | Admin disables `featuresPaymentsEnabled` | Existing cash balances **remain visible** but no new debits are allowed. Existing pending refunds continue normally. |
| `ACTIVE` | Admin disables `featuresTopUpEnabled` | Existing cash balances **remain visible** but no new top-ups are allowed. The "Top Up" button disappears. |
| `DRAFT` | Either flag toggled | No impact — no wristbands or transactions exist yet. |
| `ENDED` | Either flag toggled | No impact — all financial activity is already frozen. |
| Both flags `false` | Event activated (`DRAFT → ACTIVE`) | Event behaves as pure Pfand utility. Wristbands track only `pfandBalance`. `cashBalance` stays at `0.00` permanently. |

No data migration or backfill is required — default `true` matches existing behaviour for all current events.

### 4.2 Schema Validation — `server/src/modules/events/events.schema.ts`

Add an `UpdateEventSchema` (after `UpdateStatusSchema` at line 18) and extend `CreateEventSchema` with optional flag defaults:

**A. New `UpdateEventSchema`:**

```typescript
export const UpdateEventSchema = z.object({
  featuresPaymentsEnabled: z.boolean().optional(),
  featuresTopUpEnabled: z.boolean().optional(),
});

export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;
```

**B. Extend `CreateEventSchema` (lines 4–8):**

```typescript
export const CreateEventSchema = z.object({
  name: z.string().min(3),
  pfandValuePerItem: z.number().positive(),
  minTopupAmount: z.number().positive(),
  featuresPaymentsEnabled: z.boolean().optional().default(true),
  featuresTopUpEnabled: z.boolean().optional().default(true),
});
```

### 4.3 Admin API Route — `server/src/modules/events/events.routes.ts`

Add a new `PATCH /:id` route (after the existing `PATCH /:id/status` at line 40) that accepts `UpdateEventSchema`:

```typescript
import { CreateEventSchema, GenerateCodesSchema, UpdateStatusSchema, UpdateEventSchema, TransactionQuerySchema, WristbandQuerySchema } from './events.schema';

// After line 40 (PATCH /:id/status):
fastify.patch('/:id', adminGuards, async (request, reply) => {
  const { id } = request.params as { id: string };
  const body = UpdateEventSchema.parse(request.body);
  try {
    return await eventService.updateEvent(id, body);
  } catch (err: any) {
    return reply.code(400).send({ error: err.message });
  }
});
```

### 4.4 Event Service Methods — `server/src/modules/events/events.service.ts`

**A. Add `updateEvent` method (after line 138 `updateStatus`):**

```typescript
async updateEvent(
  id: string,
  data: { featuresPaymentsEnabled?: boolean; featuresTopUpEnabled?: boolean },
) {
  return await prisma.event.update({ where: { id }, data });
}
```

**B. Update `listAllEvents` (lines 90–97) to include flag fields:**

```typescript
return events.map((e) => ({
  id: e.id,
  name: e.name,
  status: e.status,
  pfandValuePerItem: e.pfandValuePerItem,
  minTopupAmount: e.minTopupAmount,
  totalWristbands: e._count.wristbands,
  featuresPaymentsEnabled: e.featuresPaymentsEnabled,
  featuresTopUpEnabled: e.featuresTopUpEnabled,
}));
```

**C. `getEventSummary` (line 110–119) returns the full Prisma event object which already includes the new fields; no code change needed.**

### 4.5 Client API Layer — `client/src/api/events.ts`

**A. Extend `EventRow` interface (lines 5–12):**

```typescript
export interface EventRow {
  id: string;
  name: string;
  status: string;
  pfandValuePerItem: number;
  minTopupAmount: number;
  totalWristbands: number;
  featuresPaymentsEnabled: boolean;
  featuresTopUpEnabled: boolean;
}
```

**B. Add `updateEventFeatures` function (after line 61 `updateEventStatus`):**

```typescript
export async function updateEventFeatures(
  token: string,
  eventId: string,
  payload: { featuresPaymentsEnabled?: boolean; featuresTopUpEnabled?: boolean },
) {
  const { data } = await axios.patch(
    `${API_BASE}/events/${eventId}`,
    payload,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}
```

### 4.6 Admin Panel UI Toggles — `client/src/components/AdminPanel.tsx`

Insert feature-flag toggle checkboxes into the event header card (inside the `currentEvent` block, after the status selector):

```
┌─────────────────────────────────────────────────┐
│  Event: Solstice Beats 2026         [ACTIVE]    │
│  ─────────────────────────────────────────────── │
│  Change status: [ACTIVE ▾]                      │
│                                                 │
│  Feature Flags:                                 │
│  [x] Payments / Vendor Debit                    │
│  [x] Customer Top-Up                            │
└─────────────────────────────────────────────────┘
```

```tsx
<div style={{ marginTop: '0.75rem', display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
  <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Features:</span>
  <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', cursor: 'pointer' }}>
    <input
      type="checkbox"
      checked={currentEvent.featuresPaymentsEnabled}
      onChange={async (e) => {
        const checked = e.target.checked;
        try {
          await updateEventFeatures(token!, eventId, { featuresPaymentsEnabled: checked });
          loadEvents();
        } catch (err: any) {
          setError(err?.response?.data?.error || err.message);
        }
      }}
    />
    Payments / Vendor Debit
  </label>
  <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', cursor: 'pointer' }}>
    <input
      type="checkbox"
      checked={currentEvent.featuresTopUpEnabled}
      onChange={async (e) => {
        const checked = e.target.checked;
        try {
          await updateEventFeatures(token!, eventId, { featuresTopUpEnabled: checked });
          loadEvents();
        } catch (err: any) {
          setError(err?.response?.data?.error || err.message);
        }
      }}
    />
    Customer Top-Up
  </label>
</div>
```

Add the import at the top of the file:
```typescript
import { fetchAllEvents, updateEventStatus, updateEventFeatures, createEvent, fetchEventWristbands, fetchEventTransactions } from '../api/events';
```

### 4.7 API Response Extension — `server/src/modules/wristbands/wristbands.service.ts`

Update `getWristband` (lines 6–29) to include the two flag fields from the already-included `event` relation:

```typescript
async getWristband(uuid: string) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: { select: { name: true, status: true, pfandValuePerItem: true, featuresPaymentsEnabled: true, featuresTopUpEnabled: true } } },
    });
    if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');

    const recentTransactions = await prisma.transaction.findMany({
      where: { wristbandUuid: uuid },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      uuid: wristband.uuid,
      pfandBalance: wristband.pfandBalance,
      cashBalance: wristband.cashBalance,
      status: wristband.status,
      eventName: wristband.event.name,
      eventStatus: wristband.event.status,
      pfandValuePerItem: wristband.event.pfandValuePerItem,
      featuresPaymentsEnabled: wristband.event.featuresPaymentsEnabled,
      featuresTopUpEnabled: wristband.event.featuresTopUpEnabled,
      recentTransactions,
    };
  }
```

### 4.8 Client Typing — `client/src/api/wristbands.ts`

Extend `WristbandData` interface (lines 5–19):

```typescript
export interface WristbandData {
  uuid: string;
  pfandBalance: number;
  cashBalance: number;
  status: string;
  eventName: string;
  eventStatus: string;
  pfandValuePerItem: number;
  featuresPaymentsEnabled: boolean;
  featuresTopUpEnabled: boolean;
  recentTransactions: Array<{
    id: string;
    type: string;
    amount: number;
    createdAt: string;
  }>;
}
```

### 4.9 Customer Portal — Conditional Rendering — `client/src/components/CustomerPortal.tsx`

**Hard-guarding principle:** When `featuresTopUpEnabled` is `false`, `<CheckoutForm>` must be **completely bypassed at the mount level** — not hidden via CSS (`display: none` / `visibility: hidden`) and not just disabled. This means its internal state (`amount`, `loading`, `error`), `useState`/`useEffect` lifecycle, and any network calls on mount never execute. The conditional render in JSX (`&&`) achieves this naturally because React will not mount a component that is not included in the returned JSX tree.

**A. Hide cash balance card when `featuresTopUpEnabled === false` (lines 108–111):**

```tsx
<div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
  {data.featuresTopUpEnabled && (
    <div className="balance-card cash">
      <span className="label">Prepaid Cash Balance</span>
      <span className="value">&euro;{Number(data.cashBalance).toFixed(2)}</span>
    </div>
  )}
  <div className="balance-card pfand">
    <span className="label">Pfand Balance</span>
    <span className="value">&euro;{Number(data.pfandBalance).toFixed(2)}</span>
  </div>
</div>
```

**B. Gate top-up button and checkout form (lines 132–142):**

```tsx
{!isEnded && data.eventStatus === 'ACTIVE' && data.featuresTopUpEnabled && (
  <>
    {showTopup ? (
      <CheckoutForm uuid={uuid!} onSuccess={() => { setShowTopup(false); refetch(); }} onCancel={() => setShowTopup(false)} />
    ) : (
      <button className="btn-primary" style={{ width: '100%' }} onClick={() => setShowTopup(true)}>
        Top Up Cash Balance
      </button>
    )}
  </>
)}
```

**C. Conditional rendering matrix:**

| `featuresTopUpEnabled` | `featuresPaymentsEnabled` | Cash Balance Card | Pfand Balance Card | Top-Up Button | CheckoutForm |
|---|---|---|---|---|---|
| `true` | `true` | Show | Show | Show | Mounted on click |
| `true` | `false` | Show | Show | Show | Mounted on click |
| `false` | `true` | **Hidden** | Show | **Hidden** | **Never mounted** |
| `false` | `false` | **Hidden** | Show | **Hidden** | **Never mounted** |

**D. Transaction ledger filtering — suppress payment lines in pure Pfand view:**

When `featuresTopUpEnabled` is `false`, the `recentTransactions` list (fetched as part of `WristbandData`) may still contain historical `TOPUP` and `CASH_DEBIT` entries from before the flag was toggled. These must be filtered out client-side to avoid confusing users with payment-related entries in a deposit-only interface.

Insert after the data fetch in `CustomerPortal.tsx`:

```tsx
const displayedTransactions = data.recentTransactions.filter((tx) => {
  if (!data.featuresTopUpEnabled && (tx.type === 'TOPUP' || tx.type === 'CASH_DEBIT')) {
    return false;
  }
  return true;
});
```

`PFAND_CREDIT`, `PFAND_DEBIT`, and `REFUND_PAYOUT` types are always shown regardless of flag state — they represent the core deposit lifecycle. `CASH_DEBIT` (not `DEBIT`) is the correct transaction type string as defined in the Prisma `TransactionType` enum.

When the transaction list is rendered, use `displayedTransactions` instead of `data.recentTransactions`:

```tsx
{displayedTransactions.map((tx) => (
  // ... existing transaction row renderer
))}
```

**E. What remains when both flags are `false`:** The customer portal shows only event name + status badge, pfand balance card (pfand-only), filtered transaction list, QR code, and the refund form (when event is `ENDED`).

### 4.10 Vendor Terminal & ActionSelector

#### 4.10.1 Vendor Terminal State Machine — `client/src/components/VendorTerminal.tsx`

Current flow (standard event):
```
idle → scan → actionSelect → [debit | credit] → idle
```

New flow when `featuresPaymentsEnabled: false`:
```
idle → scan → credit → idle
                                    ↑
                          (bypass actionSelect entirely)
```

Update `handleScan` (lines 28–44):

```typescript
const handleScan = useCallback(async (uuid: string) => {
    const cleaned = uuid.trim().toLowerCase();
    if (!uuidRegex.test(cleaned)) return;
    setWristbandUuid(cleaned);
    setError(null);
    setSuccess(null);
    setAmount('');
    try {
      const data = await fetchWristband(cleaned);
      setWristbandData(data);
      if (data.featuresPaymentsEnabled) {
        setState('actionSelect');
      } else {
        setState('credit');
      }
    } catch {
      const msg = 'Wristband not found. Check the UUID and try again.';
      setError(msg);
      setTimeout(() => setError(prev => prev === msg ? null : prev), 3000);
    }
  }, []);
```

When `featuresPaymentsEnabled` is `false`, the vendor never sees the ActionSelector overlay — they drop straight into `PfandCounter` (credit/pfand return mode). PfandCounter is fully functional in both the `actionSelect → credit` path and the direct `credit` path.

#### 4.10.2 ActionSelector — Hide Debit Button — `client/src/components/ActionSelector.tsx`

**A. Add `paymentsEnabled` prop to the interface (lines 1–6):**

```typescript
interface Props {
  wristbandUuid: string;
  pfandValue: number;
  paymentsEnabled: boolean;
  onSelectDebit: () => void;
  onSelectCredit: () => void;
  onCancel: () => void;
}
```

**B. Update the destructure:**

```typescript
export default function ActionSelector({ wristbandUuid, pfandValue, paymentsEnabled, onSelectDebit, onSelectCredit, onCancel }: Props) {
```

**C. Wrap the debit button in a conditional:**

```typescript
{paymentsEnabled && (
  <button
    className="staff-btn staff-btn-primary"
    style={{ width: '100%', marginBottom: '1rem', fontSize: '1.5rem', padding: '1.5rem' }}
    onClick={onSelectDebit}
  >
    🛒 Process Sale / Debit
  </button>
)}
```

**D. Update the call site in `VendorTerminal.tsx` (lines 199–207) — use `wristbandData` as the guard condition (not `wristbandUuid`) so that `featuresPaymentsEnabled` and `pfandValuePerItem` are resolved without optional chaining:**

```typescript
{state === 'actionSelect' && wristbandData && (
  <ActionSelector
    wristbandUuid={wristbandUuid!}
    pfandValue={wristbandData.pfandValuePerItem}
    paymentsEnabled={wristbandData.featuresPaymentsEnabled}
    onSelectDebit={() => setState('debit')}
    onSelectCredit={() => setState('credit')}
    onCancel={handleCancel}
  />
)}
```

When `paymentsEnabled` is `false`, only the "Process Return / Pfand Credit" and "Cancel" buttons appear in the ActionSelector overlay.

#### 4.10.3 Vendor POS Flow Matrix

| `featuresPaymentsEnabled` | `featuresTopUpEnabled` | After scan | ActionSelector renders | Debit button visible |
|---|---|---|---|---|
| `true` | `true` | `actionSelect` | Yes — both buttons | Yes |
| `true` | `false` | `actionSelect` | Yes — both buttons | Yes |
| `false` | `true` | `credit` (auto-skip) | Only if `true` flag | No |
| `false` | `false` | `credit` (auto-skip) | Only if `true` flag | No |

### 4.11 Backend Middleware Guards

All guarded endpoints use the same error shape:

```json
{
  "error": "FEATURE_DISABLED",
  "message": "Payments are disabled for this event."
}
```

#### 4.11.1 Guard: `POST /:uuid/debit` — `server/src/modules/wristbands/wristbands.routes.ts`

Insert after Zod parse (line 37) and before the service call (line 39). The Prisma query uses an explicit `select` that matches the schema declaration exactly — `featuresPaymentsEnabled` is extracted from the nested `event` relation using the same field name declared in the model:

```typescript
fastify.post('/:uuid/debit', {
    preValidation: [fastify.authenticate, fastify.requireRole('VENDOR', 'ADMIN'), requireActiveVendor],
  }, async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    const body = DebitSchema.parse(request.body);

    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      select: { event: { select: { featuresPaymentsEnabled: true } } },
    });
    if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
    if (!wristband.event.featuresPaymentsEnabled) {
      return reply.code(400).send({ error: 'FEATURE_DISABLED', message: 'Payments are disabled for this event.' });
    }

    try {
      return await service.debitPurchase(uuid, body.amount);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
```

#### 4.11.2 Guard: `POST /:uuid/topup/intent` — `server/src/modules/wristbands/wristbands.routes.ts`

Insert after the `EVENT_NOT_ACTIVE` check (line 58) and before the `NODE_ENV` branch (line 60):

```typescript
    if (!wristband.event.featuresTopUpEnabled) {
      return reply.code(400).send({ error: 'FEATURE_DISABLED', message: 'Top-up is disabled for this event.' });
    }
```

#### 4.11.3 Guard: `POST /payments/mock/confirm` — `server/src/modules/payments/payments.routes.ts`

Insert after body parse and before the service call. The intent is looked up via `getSandboxIntent`, then `intent.wristbandUuid` (consistent with the `SandboxIntent` interface) is used to query the wristband's event flag:

```typescript
  fastify.post('/mock/confirm', {
    preValidation: [fastify.authenticate, fastify.requireRole('VENDOR', 'ADMIN'), requireActiveVendor],
  }, async (request, reply) => {
    const body = ConfirmSchema.parse(request.body);

    const intent = service.getSandboxIntent(body.intentId);
    if (!intent) return reply.code(404).send({ error: 'INTENT_NOT_FOUND' });

    const wristband = await prisma.wristband.findUnique({
      where: { uuid: intent.wristbandUuid },
      select: { event: { select: { featuresTopUpEnabled: true } } },
    });
    if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
    if (!wristband.event.featuresTopUpEnabled) {
      return reply.code(400).send({ error: 'FEATURE_DISABLED', message: 'Top-up is disabled for this event.' });
    }

    try {
      await service.confirmSandboxIntent(body.intentId);
      return { status: 'ok' };
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
```

#### 4.11.4 Credit Route — `POST /:uuid/credit`

Always allowed. Pfand returns should never be blocked by feature flags — they are the core utility of the platform. No guard needed.

### 4.12 Error Handling — `client/src/api/vendorErrors.ts`

Extend `handleVendorApiError` (lines 1–12) to recognise `FEATURE_DISABLED` and return the descriptive `message` from the API response (no lockout — this is a configuration error, not an auth violation):

```typescript
export function handleVendorApiError(
  err: unknown,
  onLockout: () => void,
): string {
  const msg =
    (err as any)?.response?.data?.error || (err as Error).message || 'UNKNOWN_ERROR';
  if (msg === 'VENDOR_NOT_ACTIVE') {
    onLockout();
    return 'VENDOR_NOT_ACTIVE';
  }
  if (msg === 'FEATURE_DISABLED') {
    return (err as any)?.response?.data?.message || 'This feature is disabled for this event.';
  }
  return msg;
}
```

### 4.13 Implementation Order

1. **Database schema migration** — add columns to `Event`, run `prisma migrate dev`
2. **Admin API endpoint** — add `PATCH /events/:id` route + `updateEvent` service method + `UpdateEventSchema`
3. **Admin Panel UI toggles** — add checkbox toggles in the event header card
4. **API response extension** — add `featuresPaymentsEnabled` / `featuresTopUpEnabled` to `GET /codes/:uuid` response
5. **Customer Portal conditional rendering** — hide cash balance card and top-up button based on `featuresTopUpEnabled`
6. **Vendor Terminal short-circuit** — update `handleScan` to skip `actionSelect` when payments disabled; pass `paymentsEnabled` to `ActionSelector`
7. **Backend middleware guards** — add `FEATURE_DISABLED` checks on debit, topup/intent, and mock/confirm routes
8. **Error handling** — extend `handleVendorApiError` to recognise `FEATURE_DISABLED`
9. **Typecheck + test** — run `npx tsc -b` (client), `npx tsc --noEmit` (server), and full test suite

### 4.14 Key Decisions

- **Credit route always allowed**: The pfand-return flow should never be blocked by feature flags — it's the core utility of the platform.
- **ActionSelector skip vs hide**: When both flags are `true`, ActionSelector shows both buttons normally. When only payments are disabled, ActionSelector renders but hides the debit button. When both are disabled, ActionSelector is skipped entirely and the vendor goes straight to credit. This minimises UI friction in pure-Pfand mode.
- **`featuresTopUpEnabled` controls both topup/intent and mock/confirm**: The mock confirm route is the sandbox equivalent of completing a top-up, so it must be guarded by the same flag.
- **No lockout on `FEATURE_DISABLED`**: This is a configuration error, not an auth violation. The vendor sees a descriptive error message but can continue working.
- **Backend reads `wristband.event` for guard checks**: For debit and topup/intent routes, the wristband is already loaded with its event relation, so no additional query is needed. For mock/confirm, a lookup via `getSandboxIntent` resolves the wristband UUID first, then fetches the flag.
- **Hard unmount of `<CheckoutForm>`**: When top-ups are disabled, the form is completely excluded from the React tree (not hidden). This prevents any internal state, timers, or network calls from executing.

---

## 5. Unified Verification Verdict Step & Test Matrix

### 5.1 State Machine Pipeline — Standard Top-Up Flow

| Step | Component | Action | Outcome |
|---|---|---|---|
| 1 | `CustomerPortal.tsx` | User clicks "Top Up Cash Balance" | `showTopup = true`, inline amount form renders |
| 2 | `CheckoutForm.tsx` | User enters amount (e.g. €10), clicks "Pay" | POST `/codes/:uuid/topup/intent` with `{ amount: 10 }` |
| 3 | Backend (sandbox) | `createSandboxIntent` stores a PENDING record | Returns `{ url: "/payment/mock-checkout?intentId=xyz&amount=10&returnUrl=..." }` |
| 3 | Backend (prod) | `createStripeCheckoutSession` calls Stripe API | Returns `{ url: "https://checkout.stripe.com/c/pay_..." }` |
| 4 | Browser | `window.location.href = data.url` | Full-page redirect away from dashboard |
| 5a | `MockCheckout.tsx` (sandbox) | User fills card fields, clicks "Authorize Mock Payment" | POST `/payments/mock/confirm` → sandbox topup executes → redirect back to `/w/:uuid?payment=success` |
| 5b | Stripe Checkout (prod) | User fills card fields on Stripe-hosted page | Stripe processes payment → redirect back to `/w/:uuid?payment=success` |
| 6 | `CustomerPortal.tsx` | On mount, reads `?payment=success` or `?payment=cancelled` query param | Calls `refetch()` to refresh balances, shows success/cancellation banner, then strips query params via `window.history.replaceState({}, '', window.location.pathname)` |

### 5.2 Feature Flag Combination Matrix

| `featuresPaymentsEnabled` | `featuresTopUpEnabled` | Cash Balance Card | Top-Up Button | `<CheckoutForm>` Mounted | Debit Route | Credit Route | ActionSelector | Ledger Filter |
|---|---|---|---|---|---|---|---|---|---|
| `true` | `true` | Visible | Visible | On click | Allowed | Allowed | Both buttons | All types shown |
| `true` | `false` | **Hidden** | **Hidden** | **Never** | Allowed | Allowed | Both buttons | `TOPUP`/`CASH_DEBIT` hidden |
| `false` | `true` | Visible | Visible | On click | `400 FEATURE_DISABLED` | Allowed | Only "Credit" + "Cancel" | All types shown |
| `false` | `false` | **Hidden** | **Hidden** | **Never** | `400 FEATURE_DISABLED` | Allowed | Skipped (auto-credit) | `TOPUP`/`CASH_DEBIT` hidden |

### 5.3 Consolidated Test Matrix

| # | Domain | Scenario | Expected |
|---|---|---|---|
| 1 | Standard flow | `VITE_SANDBOX_MODE=true`, enter €10, click "Pay" | Redirected to `/payment/mock-checkout?intentId=...&amount=10&returnUrl=...` |
| 2 | Standard flow | On mock page, fill card details, click "Authorize" | Processing overlay appears, POST succeeds, redirect back to `/w/:uuid?payment=success` |
| 3 | Standard flow | On mock page, click "Authorize" with empty fields | Button is disabled (`!cardName \|\| !cardNumber \|\| !expiry \|\| !cvc`) |
| 4 | Standard flow | Backend sandbox intent has expired | Error banner "This payment session has expired" shown |
| 5 | Standard flow | `VITE_SANDBOX_MODE=false`, enter €10, click "Pay" | Redirected to Stripe Checkout `checkout.stripe.com` |
| 6 | Standard flow | Stripe payment succeeds | Redirect to `/w/:uuid?payment=success`, balance updated |
| 7 | Standard flow | Stripe payment cancelled | Redirect to `/w/:uuid?payment=cancelled`, no balance change |
| 8 | Standard flow | Customer portal loads with `?payment=success` | Green success banner displayed, `refetch()` fires, URL cleaned to bare `/w/:uuid` via `replaceState` |
| 9 | Standard flow | User refreshes browser on `/w/:uuid?payment=success` | No duplicate success animation; `refetch()` fires (idempotent) but banner does not reappear because no `payment` param is present after the initial replaceState |
| 10 | Feature flags | Create event with flags disabled via API | Event created; `featuresPaymentsEnabled: false`, `featuresTopUpEnabled: false` |
| 11 | Feature flags | Toggle both flags via `PATCH /events/:id` | Returned event has updated flag values |
| 12 | Feature flags | Debit on payments-disabled event | `400 FEATURE_DISABLED` |
| 13 | Feature flags | Topup on topup-disabled event | `400 FEATURE_DISABLED` |
| 14 | Feature flags | Mock confirm on topup-disabled event | `400 FEATURE_DISABLED` |
| 15 | Feature flags | Credit on payments-disabled event | Succeeds (no guard) |
| 16 | Feature flags | Vendor terminal auto-skips to credit when `featuresPaymentsEnabled: false` | `handleScan` sets `state: 'credit'`, ActionSelector skipped |
| 17 | Feature flags | Customer portal hides cash balance when `featuresTopUpEnabled: false` | Cash balance card absent; pfand balance visible; `<CheckoutForm>` never mounted |
| 18 | Feature flags | Customer portal hides top-up button when `featuresTopUpEnabled: false` | Top-up button absent; refund form unchanged |
| 19 | Feature flags | ActionSelector hides debit button when `paymentsEnabled: false` | Only "Credit" and "Cancel" buttons rendered |
| 20 | Feature flags | Customer portal filters ledger when `featuresTopUpEnabled: false` | `TOPUP` and `CASH_DEBIT` entries excluded from `displayedTransactions`; pfand transactions remain visible |
| 21 | Feature flags | Existing events with default `true` | Behaviour unchanged; all existing tests pass |
| 22 | Build | Client typecheck + build | `npx tsc -b && npx vite build` passes with 0 errors |
| 23 | Build | Server typecheck | `npx tsc --noEmit` passes |
| 24 | Build | Server tests | `npm run --prefix server test` — all pass |

### 5.4 Mobile Viewport Validation

| Viewport | Step | Expected Layout |
|---|---|---|
| 375 × 667 (iPhone SE) | Amount input | Full-width, 16px font (no zoom), label above |
| 375 × 667 | Mock checkout | Centered card, inputs stack vertically within 420px max-width |
| 375 × 667 | Processing overlay | Absolute overlay covers the form, spinner centered |
| 414 × 896 (iPhone 11) | All steps | Same as above, no horizontal scroll |
| 1440 × 900 (desktop) | All steps | Form/sheet centered in viewport, comfortable whitespace |

---

## 6. Consolidated File Change Summary & Checklist

### 6.1 File Change Summary

| File | Change Type | What |
|---|---|---|
| `client/src/components/CheckoutForm.tsx` | Rewrite | Strip card fields, masks, processing overlay; simplify to amount-only + redirect |
| `client/src/components/MockCheckout.tsx` | **New file** | Full card form in isolated page, processing overlay, confirm + redirect |
| `client/src/App.tsx` | Add route | `<Route path="/payment/mock-checkout" element={<MockCheckout />} />` |
| `client/src/api/wristbands.ts` | Update types | `createTopupIntent` returns `{ url: string }`; `WristbandData` gains `featuresPaymentsEnabled` and `featuresTopUpEnabled` |
| `client/src/api/events.ts` | Update types + function | `EventRow` gains flag fields; `updateEventFeatures()` added |
| `client/src/components/CustomerPortal.tsx` | Conditional render + ledger filter | Cash balance card and top-up button hidden when `featuresTopUpEnabled: false`; `<CheckoutForm>` fully unmounted; `TOPUP`/`CASH_DEBIT` transactions filtered from ledger view |
| `client/src/components/VendorTerminal.tsx` | Logic change | `handleScan` auto-skips to `credit` when `featuresPaymentsEnabled: false`; passes `featuresPaymentsEnabled` to `ActionSelector` |
| `client/src/components/ActionSelector.tsx` | Add prop | `paymentsEnabled` prop controls debit button visibility |
| `client/src/components/AdminPanel.tsx` | Add UI | Feature-flag toggle checkboxes in event header; imports `updateEventFeatures` |
| `client/src/api/vendorErrors.ts` | Extend | Recognises `FEATURE_DISABLED` and returns descriptive message |
| `client/package.json` | Remove deps | `@stripe/react-stripe-js`, `@stripe/stripe-js` no longer needed on the client |
| `server/prisma/schema.prisma` | Schema change | `featuresPaymentsEnabled Boolean @default(true)`, `featuresTopUpEnabled Boolean @default(true)` on `Event` |
| `server/src/modules/events/events.schema.ts` | New schema | `UpdateEventSchema`; `CreateEventSchema` extended with optional flag defaults |
| `server/src/modules/events/events.routes.ts` | Add route | `PATCH /:id` accepts `UpdateEventSchema`, calls `updateEvent` |
| `server/src/modules/events/events.service.ts` | Add method | `updateEvent()`; `listAllEvents()` returns flag fields |
| `server/src/modules/wristbands/wristbands.routes.ts` | Rewrite handler + guards | Topup/intent returns `{ url }`; debit and topup/intent guarded by `FEATURE_DISABLED` |
| `server/src/modules/wristbands/wristbands.service.ts` | Extend | `getWristband` returns `featuresPaymentsEnabled` and `featuresTopUpEnabled`; `createStripeCheckoutSession` |
| `server/src/modules/payments/payments.routes.ts` | **New file** | `POST /mock/confirm` with `featuresTopUpEnabled` guard |
| `server/src/modules/payments/payments.service.ts` | **New file** | `createSandboxIntent`, `confirmSandboxIntent`, `getSandboxIntent` |

### 6.2 Structural Regression Checklist

#### Schema & Migration

- [ ] `featuresPaymentsEnabled Boolean @default(true)` added to `Event` model
- [ ] `featuresTopUpEnabled Boolean @default(true)` added to `Event` model
- [ ] Prisma migration generated and applied (`prisma migrate dev`)
- [ ] No backfill required (default `true` matches existing behaviour)

#### Server Routes

- [ ] `PATCH /events/:id` route registered with `UpdateEventSchema`
- [ ] `POST /codes/:uuid/debit` checks `event.featuresPaymentsEnabled` → 400 `FEATURE_DISABLED`
- [ ] `POST /codes/:uuid/topup/intent` checks `event.featuresTopUpEnabled` → 400 `FEATURE_DISABLED`
- [ ] `POST /payments/mock/confirm` checks `event.featuresTopUpEnabled` via `intent.wristbandUuid` → 400 `FEATURE_DISABLED`
- [ ] `GET /codes/:uuid` returns `featuresPaymentsEnabled` and `featuresTopUpEnabled`
- [ ] Credit route (`POST /:uuid/credit`) has no feature-flag guard (always allowed)

#### Event Service

- [ ] `updateEvent()` method added
- [ ] `listAllEvents()` includes flag fields in response
- [ ] `getEventSummary()` includes flag fields in response (automatic via Prisma)

#### Admin Panel

- [ ] `EventRow` interface updated with flag fields
- [ ] `updateEventFeatures()` client API function added
- [ ] Toggle checkboxes rendered in event-management header
- [ ] Toggle change fires `PATCH /events/:id` and reloads event list
- [ ] Toggles disabled while request is in-flight (handled by async/await + catch)

#### Customer Portal

- [ ] Cash balance card hidden when `featuresTopUpEnabled === false`
- [ ] "Top Up" button and `<CheckoutForm>` hidden when `featuresTopUpEnabled === false`
- [ ] `<CheckoutForm>` completely unmounted (not hidden via CSS) when disabled
- [ ] Refund flow unchanged (always available when event is ENDED)
- [ ] Pfand balance + QR code always visible
- [ ] `TOPUP` and `CASH_DEBIT` entries filtered from `displayedTransactions` when `featuresTopUpEnabled === false`

#### Vendor Terminal

- [ ] `fetchWristband` response includes flag fields
- [ ] `ActionSelector` hides "Process Sale / Debit" button when `paymentsEnabled === false`
- [ ] `VendorTerminal.handleScan` auto-skips to `credit` state when `featuresPaymentsEnabled === false`
- [ ] PfandCounter is fully functional in both `actionSelect → credit` and direct `credit` paths

#### Vendor Error Handling

- [ ] `handleVendorApiError` recognises `FEATURE_DISABLED`
- [ ] `FEATURE_DISABLED` shows a dismissable error overlay (not lockout)

#### Test Suite

- [ ] Create event with flags disabled — verify wristband creation works
- [ ] Attempt debit on payments-disabled event — expect 400 `FEATURE_DISABLED`
- [ ] Attempt topup on topup-disabled event — expect 400 `FEATURE_DISABLED`
- [ ] Vendor terminal auto-skips to credit when payments disabled
- [ ] Customer portal hides cash balance and topup button when topup disabled
- [ ] Existing tests unchanged (default `true` preserves current behaviour)

---

## Appendix: Stripe SDK Removal

Once this migration is complete, the following client dependencies become unused and can be removed:

- `@stripe/react-stripe-js` (from `client/package.json`)
- `@stripe/stripe-js` (from `client/package.json`)

The backend retains the Stripe dependency for creating Checkout Sessions via `stripe.checkout.sessions.create()`. The `getStripe()` helper in `server/src/lib/stripe.ts` remains untouched.
