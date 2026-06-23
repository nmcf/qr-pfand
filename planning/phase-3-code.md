### 1. Global CSS Styling Foundation (`/client/src/index.css`)

**Reasoning:** Establishes a cohesive dark-mode aesthetic utilizing low-latency modern CSS layouts, interactive micro-transitions, and reusable utility metrics.

```css
:root {
  --bg-primary: #0b0f19;
  --bg-surface: #151d30;
  --bg-surface-elevated: #1e2942;
  --text-primary: #f8fafc;
  --text-secondary: #94a3b8;
  --accent-primary: #10b981;
  --accent-secondary: #3b82f6;
  --accent-danger: #ef4444;
  --border-radius: 12px;
  --transition-smooth: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  background-color: var(--bg-primary);
  color: var(--text-primary);
}

body {
  margin: 0;
  padding: 0;
  min-height: 100vh;
  display: flex;
  justify-content: center;
}

#root {
  width: 100%;
  max-width: 480px;
  min-height: 100vh;
  padding: 1rem;
  box-sizing: border-box;
  background: linear-gradient(180deg, var(--bg-primary) 0%, #060911 100%);
}

.card {
  background-color: var(--bg-surface);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: var(--border-radius);
  padding: 1.5rem;
  margin-bottom: 1rem;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.2);
  transition: var(--transition-smooth);
}

.card:hover {
  transform: translateY(-2px);
  border-color: rgba(255, 255, 255, 0.08);
}

.btn {
  width: 100%;
  padding: 0.875rem;
  border-radius: var(--border-radius);
  border: none;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.btn-primary {
  background-color: var(--accent-primary);
  color: #ffffff;
}

.btn-primary:active {
  transform: scale(0.98);
  opacity: 0.9;
}

.loader {
  border: 3px solid var(--bg-surface-elevated);
  border-top: 3px solid var(--accent-primary);
  border-radius: 50%;
  width: 24px;
  height: 24px;
  animation: spin 1s linear infinite;
  margin: 2rem auto;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

```

---

### 2. Frontend API client & React Query Hooks (`/client/src/api/wristbands.ts`)

**Reasoning:** Abstracts wire transport mechanics cleanly behind TanStack Query, offering automated cache warming, request state state management, and real-time refresh controls inside individual visual render elements.

```typescript
import axios from 'axios';
import { useQuery } from '@tanstack/react-query';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export interface Transaction {
  id: string;
  type: 'PFAND_CREDIT' | 'CASH_DEBIT' | 'PFAND_DEBIT' | 'TOPUP' | 'REFUND_PAYOUT';
  amount: string;
  createdAt: string;
}

export interface WristbandData {
  uuid: string;
  pfandBalance: string;
  cashBalance: string;
  status: string;
  eventName: string;
  eventStatus: string;
  pfandValuePerItem: string;
  recentTransactions: Transaction[];
}

export const fetchWristbandData = async (uuid: string): Promise<WristbandData> => {
  const { data } = await axios.get(`${API_BASE}/codes/${uuid}`);
  return data;
};

export function useWristband(uuid: string | undefined) {
  return useQuery<WristbandData, Error>({
    queryKey: ['wristband', uuid],
    queryFn: () => fetchWristbandData(uuid!),
    enabled: !!uuid,
    refetchInterval: 5000 // Poll changes regularly
  });
}

```

---

### 3. Central Router Orchestration & Context Configuration (`/client/src/App.tsx`)

**Reasoning:** Configures global network request states and provides structural URL-parameter parsing patterns to drive sub-view mounting targets safely.

```typescript
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CustomerPortal } from './components/CustomerPortal';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const NotFound = () => (
  <div className="card" style={{ textAlign: 'center', marginTop: '4rem' }}>
    <h2 style={{ color: 'var(--accent-danger)' }}>Invalid Access Link</h2>
    <p style={{ color: 'var(--text-secondary)' }}>Please verify your wristband QR code scan parameter metrics.</p>
  </div>
);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/w/:uuid" element={<CustomerPortal />} />
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

```

---

### 4. Stripe Intention Pipeline Routes (`/server/src/modules/wristbands/wristbands.routes.ts`)

**Reasoning:** Emits valid Stripe cryptographic tokens to the frontend client layout. Attaching the corresponding wristband UUID metadata directly onto the session allows asynchronous identification down the line.

```typescript
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import Stripe from 'stripe';
import { prisma } from '../../lib/prisma';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', { apiVersion: '2023-10-16' as any });

const IntentInputSchema = z.object({
  amount: z.number().positive()
});

export async function paymentRoutes(fastify: FastifyInstance) {
  fastify.post('/:uuid/topup/intent', async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    const { amount } = IntentInputSchema.parse(request.body);

    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: true }
    });

    if (!wristband || wristband.status !== 'ACTIVE' || wristband.event.status !== 'ACTIVE') {
      return reply.code(400).send({ error: 'INVALID_TARGET_CONTEXT' });
    }

    if (wristband.event.minTopupAmount.greaterThan(amount)) {
      return reply.code(400).send({ error: 'BELOW_MINIMUM_LIMIT' });
    }

    // Convert to cents for calculation
    const amountInCents = Math.round(amount * 100);

    const intent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: 'eur',
      automatic_payment_methods: { enabled: true },
      metadata: { wristbandUuid: uuid }
    });

    return { clientSecret: intent.client_secret };
  });
}

```

---

### 5. Signature-Verifying Raw Webhook Controller (`/server/src/modules/webhooks/webhooks.routes.ts`)

**Reasoning:** Bypasses conventional application content parsers to verify binary signature structures using raw payload reads, processing ledger updates safely inside atomic database execution frames.

```typescript
import { FastifyInstance } from 'fastify';
import Stripe from 'stripe';
import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', { apiVersion: '2023-10-16' as any });

export async function webhookRoutes(fastify: FastifyInstance) {
  // Register raw body parser required explicitly for payload cryptographic validation tasks
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
    done(null, body);
  });

  fastify.post('/stripe', async (request, reply) => {
    const sig = request.headers['stripe-signature'];
    const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(request.body as Buffer, sig || '', endpointSecret || '');
    } catch (err: any) {
      return reply.code(400).send({ error: `Webhook Verification Error: ${err.message}` });
    }

    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object as Stripe.PaymentIntent;
      const uuid = intent.metadata.wristbandUuid;
      const creditAmount = new Decimal(intent.amount).div(100); // Back to Euros representation

      if (uuid) {
        await prisma.$transaction(async (tx) => {
          await tx.wristband.update({
            where: { uuid },
            data: { cashBalance: { increment: creditAmount } }
          });

          await tx.transaction.create({
            data: {
              wristbandUuid: uuid,
              type: 'TOPUP',
              amount: creditAmount,
              stripePaymentIntentId: intent.id
            }
          });
        });
      }
    }

    return { received: true };
  });
}

```

---

### 6. Embedded Stripe Checkout Form Component (`/client/src/components/CheckoutForm.tsx`)

**Reasoning:** Integrates directly with Stripe Elements to handle inputs securely while offloading cross-platform token management (such as Apple or Google Pay formats) directly to internal Stripe abstractions.

```typescript
import React, { useState } from 'react';
import { PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';

interface CheckoutFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function CheckoutForm({ onSuccess, onCancel }: CheckoutFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) return;

    setIsProcessing(true);
    setErrorMessage(null);

    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: window.location.href, // Returns straight back to verification screen
      },
      redirect: 'if_required'
    });

    if (error) {
      setErrorMessage(error.message || 'An unexpected payment anomaly materialized.');
      setIsProcessing(false);
    } else {
      onSuccess();
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem' }}>
      <PaymentElement />
      {errorMessage && <div style={{ color: 'var(--accent-danger)', marginTop: '0.5rem', fontSize: '0.875rem' }}>{errorMessage}</div>}
      <button className="btn btn-primary" type="submit" disabled={isProcessing || !stripe} style={{ marginTop: '1rem' }}>
        {isProcessing ? 'Processing Transaction...' : 'Authorize Balance Capture'}
      </button>
      <button className="btn" type="button" onClick={onCancel} style={{ marginTop: '0.5rem', background: 'transparent', color: var(--text-secondary) }}>
        Cancel
      </button>
    </form>
  );
}

```

---

### 7. Core Interactive Customer View System (`/client/src/components/CustomerPortal.tsx`)

**Reasoning:** Ties data-fetching states, real-time balances, and secure top-up selection panels together in a single high-performance layout.

```typescript
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWristband } from '../api/wristbands';
import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import { CheckoutForm } from './CheckoutForm';
import axios from 'axios';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '');

export function CustomerPortal() {
  const { uuid } = useParams<{ uuid: string }>();
  const { data, isLoading, error, refetch } = useWristband(uuid);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState<string>('');

  if (isLoading) return <div className="loader" />;
  if (error || !data) return <div className="card"><h3 style={{ color: 'var(--accent-danger)' }}>Error loading wristband metadata.</h3></div>;

  const handleInitializeTopup = async (amount: number) => {
    try {
      const response = await axios.post(`${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/codes/${uuid}/topup/intent`, { amount });
      setClientSecret(response.data.clientSecret);
    } catch (err) {
      alert('Failed to formulate safe intent mapping criteria structures.');
    }
  };

  return (
    <div>
      <div style={{ textAlign: 'center', margin: '1.5rem 0' }}>
        <h2 style={{ margin: 0, fontSize: '1.5rem' }}>{data.eventName}</h2>
        <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>ID: {data.uuid.slice(0, 8)}...</span>
      </div>

      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', background: 'linear-gradient(135deg, var(--bg-surface) 0%, #1c263f 100%)' }}>
        <div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', fontWeight: 500 }}>Prepaid Cash</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#ffffff', marginTop: '0.25rem' }}>€{parseFloat(data.cashBalance).toFixed(2)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', fontWeight: 500 }}>Pfand Refund Credit</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent-primary)', marginTop: '0.25rem' }}>€{parseFloat(data.pfandBalance).toFixed(2)}</div>
        </div>
      </div>

      {!clientSecret ? (
        <div className="card">
          <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Top Up Cash Balance</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem', marginBottom: '1rem' }}>
            {[10, 20, 50].map((amt) => (
              <button key={amt} className="btn" style={{ backgroundColor: 'var(--bg-surface-elevated)', color: '#ffffff' }} onClick={() => handleInitializeTopup(amt)}>
                +€{amt}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input type="number" placeholder="Custom Amount" value={customAmount} onChange={(e) => setCustomAmount(e.target.value)} style={{ flex: 1, padding: '0.75rem', borderRadius: 'var(--border-radius)', border: '1px solid var(--bg-surface-elevated)', backgroundColor: 'var(--bg-primary)', color: '#fff' }} />
            <button className="btn btn-primary" style={{ width: 'auto' }} onClick={() => handleInitializeTopup(parseFloat(customAmount))}>Submit</button>
          </div>
        </div>
      ) : (
        <div className="card">
          <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Complete Checkout Processing</h3>
          <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: 'night' } }}>
            <CheckoutForm onSuccess={() => { setClientSecret(null); refetch(); }} onCancel={() => setClientSecret(null)} />
          </Elements>
        </div>
      )}

      <div className="card">
        <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Transaction Feed History</h3>
        {data.recentTransactions.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', margin: 0 }}>No record movements logged to date.</p>
        ) : (
          data.recentTransactions.map((tx) => (
            <div key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>{tx.type.replace('_', ' ')}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{new Date(tx.createdAt).toLocaleTimeString()}</div>
              </div>
              <div style={{ fontWeight: '600', color: tx.type.includes('CREDIT') || tx.type === 'TOPUP' ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                {tx.type.includes('CREDIT') || tx.type === 'TOPUP' ? '+' : '-'}€{parseFloat(tx.amount).toFixed(2)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

```