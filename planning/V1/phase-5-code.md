### 1. Unified Backend Core Controllers & Endpoint Mappings (`/server/src/modules/events/events.routes.ts`)

**Reasoning:** Implements the core administrative logic to query financial metrics and export requested cashout flows safely via SEPA/accounting ready CSV streams. It blocks access from non-admin accounts using role middleware.

```typescript
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { stringify } from 'csv-stringify';

const EventIdParamSchema = z.object({ id: z.string().uuid() });
const MarkRefundedParamSchema = z.object({ uuid: z.string().uuid() });

export async function adminPhase5Routes(fastify: FastifyInstance) {
  const adminGuards = { preHandler: [fastify.authenticate, fastify.requireRole('ADMIN')] };

  // Task 5.3: Fetch Pending Refunds
  fastify.get('/:id/refunds', adminGuards, async (request, reply) => {
    const { id } = EventIdParamSchema.parse(request.params);
    
    const refunds = await prisma.wristband.findMany({
      where: { eventId: id, status: 'REFUND_REQUESTED' },
      select: { uuid: true, cashBalance: true, refundName: true, refundIban: true, refundBic: true }
    });
    
    return refunds;
  });

  // Task 5.3: Stream SEPA-compliant CSV Export
  fastify.get('/:id/refunds/export', adminGuards, async (request, reply) => {
    const { id } = EventIdParamSchema.parse(request.params);

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="sepa-refunds-${id}.csv"`);

    const csvStream = stringify({
      header: true,
      columns: ['w_uuid', 'name', 'iban', 'bic', 'amount_eur']
    });
    reply.send(csvStream);

    const pendingRequests = await prisma.wristband.findMany({
      where: { eventId: id, status: 'REFUND_REQUESTED' },
      orderBy: { createdAt: 'asc' }
    });

    for (const row of pendingRequests) {
      csvStream.write([
        row.uuid,
        row.refundName,
        row.refundIban,
        row.refundBic,
        row.cashBalance.toFixed(2)
      ]);
    }
    csvStream.end();
  });

  // Task 5.4: Aggregate High-Level Performance Analytics
  fastify.get('/:id/stats', adminGuards, async (request, reply) => {
    const { id } = EventIdParamSchema.parse(request.params);

    const totalWristbands = await prisma.wristband.count({ where: { eventId: id } });
    
    const aggregations = await prisma.transaction.aggregate({
      where: { wristband: { eventId: id } },
      _sum: { amount: true }
    });

    const txs = await prisma.transaction.findMany({
      where: { wristband: { eventId: id } },
      select: { type: true, amount: true }
    });

    let pfandIssued = 0;
    let pfandRedeemed = 0;
    let totalTopups = 0;
    let totalSpent = 0;

    for (const t of txs) {
      const amt = Number(t.amount);
      if (t.type === 'PFAND_CREDIT') pfandIssued += amt;
      if (t.type === 'PFAND_DEBIT') pfandRedeemed += amt;
      if (t.type === 'TOPUP') totalTopups += amt;
      if (t.type === 'CASH_DEBIT') totalSpent += amt;
    }

    return {
      totalWristbands,
      pfandIssued: pfandIssued.toFixed(2),
      pfandRedeemed: pfandRedeemed.toFixed(2),
      totalTopups: totalTopups.toFixed(2),
      totalSpent: totalSpent.toFixed(2)
    };
  });
}

// Single Wristband Manual Refund Resolution Controller
export async function adminWristbandPayoutRoutes(fastify: FastifyInstance) {
  fastify.post('/:uuid/mark-refunded', {
    preHandler: [fastify.authenticate, fastify.requireRole('ADMIN')]
  }, async (request, reply) => {
    const { uuid } = MarkRefundedParamSchema.parse(request.params);

    return await prisma.$transaction(async (tx) => {
      const wristband = await tx.wristband.findUnique({ where: { uuid } });
      if (!wristband || wristband.status !== 'REFUND_REQUESTED') {
        return reply.code(400).send({ error: 'INVALID_TARGET_STATUS' });
      }

      const payoutAmount = wristband.cashBalance;

      const updated = await tx.wristband.update({
        where: { uuid },
        data: {
          cashBalance: 0.00,
          pfandBalance: 0.00,
          status: 'REFUND_PAID'
        }
      });

      await tx.transaction.create({
        data: {
          wristbandUuid: uuid,
          type: 'REFUND_PAYOUT',
          amount: payoutAmount
        }
      });

      return updated;
    });
  });
}

```

---

### 2. Transaction Freeze Middleware Integration (`/server/src/modules/wristbands/wristbands.service.ts` Enhancements)

**Reasoning:** Updates the core backend service engine from Phase 2. It introduces runtime lifecycle state validations that freeze all scanning operations, credits, debits, and top-ups the moment an event is marked as `ENDED`.

```typescript
// Insert this verification code block directly into the prisma.$transaction 
// routines of 'creditPfand', 'debitPurchase', and 'paymentRoutes/intent' mechanisms:

const targetEventContext = await tx.event.findUnique({
  where: { id: wristband.eventId }
});

if (!targetEventContext || targetEventContext.status === 'ENDED') {
  throw new Error('EVENT_STRICT_FROZEN_LIFECYCLE');
}

```

---

### 3. Registration & Payout Input Endpoints (`/server/src/modules/wristbands/wristbands.routes.ts`)

**Reasoning:** Exposes unauthenticated routes that allow festival attendees to securely save their contact details and submit bank info for manual cashouts.

```typescript
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';

const BaseParamsSchema = z.object({ uuid: z.string().uuid() });
const RegisterEmailSchema = z.object({ email: z.string().email() });
const RefundRequestSchema = z.object({
  name: z.string().min(3),
  iban: z.string().min(15).max(34),
  bic: z.string().min(8).max(11)
});

export async function customerRefundRoutes(fastify: FastifyInstance) {
  
  // Task 5.2: Pre-End Email Registration
  fastify.post('/:uuid/register-email', async (request, reply) => {
    const { uuid } = BaseParamsSchema.parse(request.params);
    const { email } = RegisterEmailSchema.parse(request.body);

    const updated = await prisma.wristband.update({
      where: { uuid },
      data: { email }
    });

    return { success: true, email: updated.email };
  });

  // Task 5.2: Post-End IBAN Manual Processing Intent
  fastify.post('/:uuid/refund-request', async (request, reply) => {
    const { uuid } = BaseParamsSchema.parse(request.params);
    const body = RefundRequestSchema.parse(request.body);

    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: true }
    });

    if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
    if (wristband.event.status !== 'ENDED') {
      return reply.code(400).send({ error: 'REFUND_WINDOW_CLOSED' });
    }
    if (wristband.status !== 'ACTIVE') {
      return reply.code(400).send({ error: 'REFUND_ALREADY_FILED' });
    }

    const updated = await prisma.wristband.update({
      where: { uuid },
      data: {
        refundName: body.name,
        refundIban: body.iban,
        refundBic: body.bic,
        status: 'REFUND_REQUESTED'
      }
    });

    return updated;
  });
}

```

---

### 4. Consolidated Customer Dashboard View with Conditional Handling (`/client/src/components/CustomerPortal.tsx`)

**Reasoning:** Enhances the portal interface from Phase 3. It checks the event state at runtime to replace live top-up elements with a validated bank collection interface once the festival has concluded.

```typescript
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWristband } from '../api/wristbands';
import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export function CustomerPortal() {
  const { uuid } = useParams<{ uuid: string }>();
  const { data, isLoading, error, refetch } = useWristband(uuid);
  const [email, setEmail] = useState('');
  const [emailSaved, setEmailSaved] = useState(false);
  
  // Bank fields state variables
  const [name, setName] = useState('');
  const [iban, setIban] = useState('');
  const [bic, setBic] = useState('');

  if (isLoading) return <div className="loader" />;
  if (error || !data) return <div className="card"><h3>Error downloading wristband criteria profiles</h3></div>;

  const handleRegisterEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    await axios.post(`${API_BASE}/codes/${uuid}/register-email`, { email });
    setEmailSaved(true);
  };

  const handleFileRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post(`${API_BASE}/codes/${uuid}/refund-request`, { name, iban, bic });
      refetch();
    } catch (err) {
      alert('Failed to transmit operational cashout metadata.');
    }
  };

  const isEnded = data.eventStatus === 'ENDED';

  return (
    <div style={{ padding: '1rem' }}>
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>{data.eventName}</h2>
        <p style={{ color: 'var(--text-secondary)' }}>Status: <b>{data.eventStatus}</b></p>
      </div>

      <div className="card" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <div>
          <div>Prepaid Cash Balance</div>
          <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>€{parseFloat(data.cashBalance).toFixed(2)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div>Pfand Balance</div>
          <div style={{ fontSize: '2rem', fontWeight: 'bold', color: isEnded ? 'var(--text-secondary)' : 'var(--accent-primary)' }}>
            €{isEnded ? '0.00 (EXPIRED)' : parseFloat(data.pfandBalance).toFixed(2)}
          </div>
        </div>
      </div>

      {/* Task 5.2: Conditional Render Block Strategy */}
      {!isEnded ? (
        <div className="card">
          <h3>Notification Opt-In</h3>
          {emailSaved ? (
            <p style={{ color: 'var(--accent-primary)' }}>✓ Registered for refund window alerts.</p>
          ) : (
            <form onSubmit={handleRegisterEmail} style={{ display: 'flex', gap: '0.5rem' }}>
              <input type="email" required placeholder="Enter email" value={email} onChange={e => setEmail(e.target.value)} style={{ flex: 1, padding: '0.5rem' }} />
              <button className="btn btn-primary" type="submit" style={{ width: 'auto' }}>Notify Me</button>
            </form>
          )}
        </div>
      ) : (
        <div className="card">
          <h3>Post-Event Refund Request</h3>
          {data.status === 'REFUND_REQUESTED' && (
            <div style={{ color: 'var(--accent-primary)', fontWeight: 'bold', textAlign: 'center', padding: '1rem' }}>
              ✓ Refund processing requested. Funds are locked pending transfer settlement.
            </div>
          )}
          {data.status === 'REFUND_PAID' && (
            <div style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '1rem' }}>
              This profile has been settled. Funds were transferred to your bank account.
            </div>
          )}
          {data.status === 'ACTIVE' && (
            <form onSubmit={handleFileRefund} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <label>Beneficiary Name</label>
              <input type="text" required placeholder="John Doe" value={name} onChange={e => setName(e.target.value)} style={{ padding: '0.5rem' }} />
              
              <label>IBAN Routing Vector</label>
              <input type="text" required placeholder="DE89..." value={iban} onChange={e => setIban(e.target.value)} style={{ padding: '0.5rem' }} />
              
              <label>BIC Identifier Code</label>
              <input type="text" required placeholder="XDEV..." value={bic} onChange={e => setBic(e.target.value)} style={{ padding: '0.5rem' }} />

              <button className="btn btn-primary" type="submit" style={{ marginTop: '0.5rem' }}>Submit Payout Claim Request</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

```

---

### 5. Consolidated Central Admin Interface (`/client/src/components/AdminPanel.tsx`)

**Reasoning:** Provides a high-contrast administration space. It combines lifecycle toggle switches, database status streams, single-click payouts, aggregate diagnostics charts, and download links into a single unified layout.

```typescript
import { useEffect, useState } from 'react';
import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export function AdminPanel({ eventId }: { eventId: string }) {
  const [status, setStatus] = useState<string>('DRAFT');
  const [stats, setStats] = useState<any>(null);
  const [refunds, setRefunds] = useState<any[]>([]);

  const config = { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } };

  const loadAdminData = async () => {
    const statusRes = await axios.get(`${API_BASE}/events/${eventId}`, config);
    setStatus(statusRes.data.status);

    const statsRes = await axios.get(`${API_BASE}/events/${eventId}/stats`, config);
    setStats(statsRes.data);

    const refundsRes = await axios.get(`${API_BASE}/events/${eventId}/refunds`, config);
    setRefunds(refundsRes.data);
  };

  useEffect(() => {
    loadAdminData();
  }, [eventId]);

  const handleUpdateStatus = async (target: 'ACTIVE' | 'ENDED') => {
    await axios.patch(`${API_BASE}/events/${eventId}/status`, { status: target }, config);
    loadAdminData();
  };

  const handleProcessSinglePayout = async (uuid: string) => {
    await axios.post(`${API_BASE}/codes/${uuid}/mark-refunded`, {}, config);
    loadAdminData();
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', color: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid var(--bg-surface-elevated)', paddingBottom: '1rem' }}>
        <h1>System Administration Dashboard</h1>
        <div>
          <span style={{ marginRight: '1rem', fontSize: '1.25rem' }}>Lifecycle State: <b>{status}</b></span>
          {status === 'DRAFT' && <button className="btn btn-primary" style={{ width: 'auto' }} onClick={() => handleUpdateStatus('ACTIVE')}>Activate Event</button>}
          {status === 'ACTIVE' && <button className="btn" style={{ width: 'auto', backgroundColor: 'var(--accent-danger)' }} onClick={() => handleUpdateStatus('ENDED')}>Freeze & End Event</button>}
        </div>
      </div>

      {/* Task 5.4: Analytics Dashboard Metrics Display Row */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem', margin: '2rem 0' }}>
          <div className="card" style={{ textAlign: 'center' }}><h3>Wristbands Issued</h3><p style={{ fontSize: '2rem', margin: 0 }}>{stats.totalWristbands}</p></div>
          <div className="card" style={{ textAlign: 'center' }}><h3>Total Topups Captured</h3><p style={{ fontSize: '2rem', margin: 0, color: 'var(--accent-primary)' }}>€{stats.totalTopups}</p></div>
          <div className="card" style={{ textAlign: 'center' }}><h3>Vendor Spend Volume</h3><p style={{ fontSize: '2rem', margin: 0 }}>€{stats.totalSpent}</p></div>
          <div className="card" style={{ textAlign: 'center' }}><h3>Unredeemed Pfand Escrow</h3><p style={{ fontSize: '2rem', margin: 0, color: 'var(--accent-secondary)' }}>€{(stats.pfandIssued - stats.pfandRedeemed).toFixed(2)}</p></div>
        </div>
      )}

      {/* Task 5.3: Manual Payout Queue Interface */}
      <div className="card" style={{ marginTop: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <h3>Pending Bank Processing Payout Distribution Queue ({refunds.length} Requests)</h3>
          <a href={`${API_BASE}/events/${eventId}/refunds/export?token=${localStorage.getItem('token')}`} download className="btn btn-primary" style={{ width: 'auto', textDecoration: 'none', display: 'inline-block' }}>
            Download SEPA CSV Bank Transmission Feed
          </a>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', marginTop: '1rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid var(--bg-surface-elevated)', color: 'var(--text-secondary)' }}>
              <th style={{ padding: '0.75rem' }}>Wristband Target Uuid</th>
              <th>Beneficiary Legal Identity Name</th>
              <th>IBAN</th>
              <th>BIC Vector</th>
              <th>Capital Valuation</th>
              <th style={{ textAlign: 'right' }}>Actions Execution Core</th>
            </tr>
          </thead>
          <tbody>
            {refunds.map((r) => (
              <tr key={r.uuid} style={{ borderBottom: '1px solid var(--bg-surface-elevated)' }}>
                <td style={{ padding: '0.75rem', fontFamily: 'monospace' }}>{r.uuid.slice(0, 16)}...</td>
                <td>{r.refundName}</td>
                <td style={{ fontFamily: 'monospace' }}>{r.refundIban}</td>
                <td style={{ fontFamily: 'monospace' }}>{r.refundBic}</td>
                <td style={{ fontWeight: 'bold', color: 'var(--accent-danger)' }}>€{parseFloat(r.cashBalance).toFixed(2)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button className="btn btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.875rem' }} onClick={() => handleProcessSinglePayout(r.uuid)}>
                    Mark Refund Settled
                  </button>
                </td>
              </tr>
            ))}
            {refunds.length === 0 && (
              <tr><td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>No outstanding cashout requests waiting in processing buffers.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

```