import type Stripe from 'stripe';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

const { Decimal } = Prisma;

// All webhook business logic lives here (separate from signature verification in
// the route) so it can be unit-tested by passing plain event objects.

/**
 * Credit a successful top-up. Idempotent on the payment-intent id; binds the
 * payer email to the wristband on the first top-up only. Throws on a
 * misconfigured/ineligible target so Stripe retries.
 */
export async function creditTopup(paymentIntent: {
  id: string;
  amount: number;
  metadata?: Record<string, string> | null;
  receipt_email?: string | null;
}): Promise<void> {
  const wristbandUuid = paymentIntent.metadata?.wristbandUuid;
  if (!wristbandUuid) return;
  const payerEmail = paymentIntent.metadata?.email || paymentIntent.receipt_email || undefined;
  const amount = new Decimal(paymentIntent.amount).div(100);

  await prisma.$transaction(async (tx) => {
    const [wristband] = await tx.$queryRaw<{ email: string | null; eventId: string }[]>`
      SELECT * FROM "Wristband" WHERE "uuid" = ${wristbandUuid}::uuid FOR UPDATE
    `;
    if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');

    const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
    if (!event) throw new Error('EVENT_NOT_FOUND');
    if (event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');
    if (!event.featuresTopUpEnabled) throw new Error('TOPUP_DISABLED');

    const existing = await tx.transaction.findFirst({
      where: { paymentReference: paymentIntent.id },
    });
    if (existing) return;

    await tx.wristband.update({
      where: { uuid: wristbandUuid },
      data: {
        cashBalance: { increment: amount },
        ...(wristband.email || !payerEmail ? {} : { email: payerEmail }),
      },
    });
    await tx.transaction.create({
      data: {
        wristbandUuid,
        eventId: wristband.eventId,
        type: 'TOPUP',
        amount,
        paymentReference: paymentIntent.id,
      },
    });
  });
}

export type ReversalResult = {
  status: 'reversed' | 'ignored' | 'duplicate';
  reversedEur?: Prisma.Decimal;
  shortfallEur?: Prisma.Decimal;
};

/**
 * Reverse (part of) a previously-credited top-up when it is refunded or charged
 * back. Idempotent on `reversalReference`. Policy: clamp the deduction at a zero
 * cash balance (never go negative) and flag any shortfall the event absorbs.
 */
export async function applyTopupReversal(params: {
  paymentIntentId: string | null | undefined;
  amountEur: Prisma.Decimal;
  reversalReference: string;
}): Promise<ReversalResult> {
  const { paymentIntentId, amountEur, reversalReference } = params;
  if (!paymentIntentId) return { status: 'ignored' };

  return prisma.$transaction(async (tx) => {
    // Locate the wristband via the original TOPUP. Unknown/never-credited → no-op
    // (don't 500 on unrelated Stripe events).
    const topup = await tx.transaction.findFirst({
      where: { paymentReference: paymentIntentId, type: 'TOPUP' },
    });
    if (!topup) return { status: 'ignored' as const };

    const already = await tx.transaction.findFirst({
      where: { paymentReference: reversalReference },
    });
    if (already) return { status: 'duplicate' as const };

    const [wristband] = await tx.$queryRaw<{ cashBalance: Prisma.Decimal }[]>`
      SELECT * FROM "Wristband" WHERE "uuid" = ${topup.wristbandUuid}::uuid FOR UPDATE
    `;
    if (!wristband) return { status: 'ignored' as const };

    const currentCash = new Decimal(wristband.cashBalance);
    const reversedEur = amountEur.greaterThan(currentCash) ? currentCash : amountEur;
    const shortfallEur = amountEur.minus(reversedEur);

    await tx.wristband.update({
      where: { uuid: topup.wristbandUuid },
      data: { cashBalance: currentCash.minus(reversedEur) },
    });
    await tx.transaction.create({
      data: {
        wristbandUuid: topup.wristbandUuid,
        eventId: topup.eventId,
        type: 'TOPUP_REVERSAL',
        amount: reversedEur,
        paymentReference: reversalReference,
      },
    });

    if (shortfallEur.greaterThan(0)) {
      // Flag: the attendee had already spent part of the reversed top-up, so the
      // event absorbs the shortfall. Surfaced here for the operator; a dedicated
      // write-off record + admin view is a follow-up (see planning/tasks.md).
      console.warn(
        `[reconcile] shortfall €${shortfallEur.toString()} on ${topup.wristbandUuid} ` +
          `(ref ${reversalReference}); cash clamped at 0`
      );
    }
    return { status: 'reversed' as const, reversedEur, shortfallEur };
  });
}

/** Dispatch a signature-verified Stripe event to the right handler. */
export async function processStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'payment_intent.succeeded':
      await creditTopup(event.data.object as Stripe.PaymentIntent);
      return;

    case 'charge.refunded': {
      const charge = event.data.object as Stripe.Charge;
      const latest = charge.refunds?.data?.[0];
      if (!latest) return;
      await applyTopupReversal({
        paymentIntentId:
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : (charge.payment_intent?.id ?? null),
        amountEur: new Decimal(latest.amount).div(100),
        reversalReference: `reversal:${latest.id}`,
      });
      return;
    }

    case 'charge.dispute.created': {
      const dispute = event.data.object as Stripe.Dispute;
      await applyTopupReversal({
        paymentIntentId:
          typeof dispute.payment_intent === 'string'
            ? dispute.payment_intent
            : (dispute.payment_intent?.id ?? null),
        amountEur: new Decimal(dispute.amount).div(100),
        reversalReference: `dispute:${dispute.id}`,
      });
      return;
    }

    default:
      // e.g. payment_intent.payment_failed — nothing was credited, nothing to do.
      return;
  }
}
