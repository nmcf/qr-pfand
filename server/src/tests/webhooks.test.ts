import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { applyTopupReversal, processStripeEvent } from '../modules/webhooks/webhooks.service';

const { Decimal } = Prisma;
const EVENT_NAME = 'Webhook Test Event';

let eventId: string;

async function cleanup() {
  await prisma.transaction.deleteMany({ where: { event: { name: EVENT_NAME } } });
  await prisma.wristband.deleteMany({ where: { event: { name: EVENT_NAME } } });
  await prisma.event.deleteMany({ where: { name: EVENT_NAME } });
}

async function newWristband() {
  return prisma.wristband.create({
    data: { eventId, cashBalance: 0.0, pfandBalance: 0.0, status: 'ACTIVE' },
  });
}

// Build a minimally-typed Stripe event for the dispatcher.
function stripeEvent(type: string, object: unknown) {
  return { type, data: { object } } as unknown as Parameters<typeof processStripeEvent>[0];
}

beforeAll(async () => {
  await cleanup();
  const event = await prisma.event.create({
    data: { name: EVENT_NAME, status: 'ACTIVE', pfandValuePerItem: 1.0, minTopupAmount: 5.0 },
  });
  eventId = event.id;
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe('Stripe webhook processing', () => {
  it('credits a successful top-up, binds the email, and is idempotent', async () => {
    const wb = await newWristband();
    const pi = {
      id: 'pi_credit_1',
      amount: 2000,
      metadata: { wristbandUuid: wb.uuid, email: 'a@b.com' },
    };

    await processStripeEvent(stripeEvent('payment_intent.succeeded', pi));
    await processStripeEvent(stripeEvent('payment_intent.succeeded', pi)); // duplicate delivery

    const after = await prisma.wristband.findUnique({ where: { uuid: wb.uuid } });
    expect(Number(after?.cashBalance)).toBe(20);
    expect(after?.email).toBe('a@b.com');
    const topups = await prisma.transaction.count({
      where: { wristbandUuid: wb.uuid, type: 'TOPUP' },
    });
    expect(topups).toBe(1);
  });

  it('reverses a refund and records a TOPUP_REVERSAL, idempotently', async () => {
    const wb = await newWristband();
    await processStripeEvent(
      stripeEvent('payment_intent.succeeded', {
        id: 'pi_refund_1',
        amount: 2000,
        metadata: { wristbandUuid: wb.uuid },
      })
    );

    const charge = {
      payment_intent: 'pi_refund_1',
      refunds: { data: [{ id: 're_1', amount: 2000 }] },
    };
    await processStripeEvent(stripeEvent('charge.refunded', charge));
    await processStripeEvent(stripeEvent('charge.refunded', charge)); // duplicate delivery

    const after = await prisma.wristband.findUnique({ where: { uuid: wb.uuid } });
    expect(Number(after?.cashBalance)).toBe(0);
    const reversals = await prisma.transaction.findMany({
      where: { wristbandUuid: wb.uuid, type: 'TOPUP_REVERSAL' },
    });
    expect(reversals).toHaveLength(1);
    expect(Number(reversals[0].amount)).toBe(20);
    expect(reversals[0].paymentReference).toBe('reversal:re_1');
  });

  it('clamps the reversal at zero when cash was already spent (flags shortfall)', async () => {
    const wb = await newWristband();
    await processStripeEvent(
      stripeEvent('payment_intent.succeeded', {
        id: 'pi_clamp_1',
        amount: 2000,
        metadata: { wristbandUuid: wb.uuid },
      })
    );
    // Simulate the attendee having spent most of it.
    await prisma.wristband.update({ where: { uuid: wb.uuid }, data: { cashBalance: 5.0 } });

    const result = await applyTopupReversal({
      paymentIntentId: 'pi_clamp_1',
      amountEur: new Decimal(20),
      reversalReference: 'reversal:clamp_1',
    });

    expect(result.status).toBe('reversed');
    expect(Number(result.reversedEur)).toBe(5);
    expect(Number(result.shortfallEur)).toBe(15);
    const after = await prisma.wristband.findUnique({ where: { uuid: wb.uuid } });
    expect(Number(after?.cashBalance)).toBe(0);
  });

  it('reverses a dispute (chargeback)', async () => {
    const wb = await newWristband();
    await processStripeEvent(
      stripeEvent('payment_intent.succeeded', {
        id: 'pi_dispute_1',
        amount: 1500,
        metadata: { wristbandUuid: wb.uuid },
      })
    );

    await processStripeEvent(
      stripeEvent('charge.dispute.created', {
        id: 'dp_1',
        payment_intent: 'pi_dispute_1',
        amount: 1500,
      })
    );

    const after = await prisma.wristband.findUnique({ where: { uuid: wb.uuid } });
    expect(Number(after?.cashBalance)).toBe(0);
    const reversal = await prisma.transaction.findFirst({
      where: { wristbandUuid: wb.uuid, type: 'TOPUP_REVERSAL', paymentReference: 'dispute:dp_1' },
    });
    expect(reversal).not.toBeNull();
    expect(Number(reversal?.amount)).toBe(15);
  });

  it('ignores a reversal for an unknown payment intent', async () => {
    const result = await applyTopupReversal({
      paymentIntentId: 'pi_does_not_exist',
      amountEur: new Decimal(10),
      reversalReference: 'reversal:unknown',
    });
    expect(result.status).toBe('ignored');
    const stray = await prisma.transaction.findFirst({
      where: { paymentReference: 'reversal:unknown' },
    });
    expect(stray).toBeNull();
  });
});
