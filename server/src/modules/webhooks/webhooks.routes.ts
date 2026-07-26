import Stripe from 'stripe';
import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { Prisma } from '@prisma/client';

const { Decimal } = Prisma;
import { getStripe } from '../../lib/stripe';

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

export default async function (fastify: FastifyInstance) {
  // Fail fast on a misconfigured production deploy rather than silently running
  // with an empty secret (which would reject every legitimate Stripe delivery).
  if (process.env.NODE_ENV === 'production' && !webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is required in production');
  }
  fastify.register(async function (scoped) {
    scoped.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => {
      done(null, body);
    });

    scoped.post('/stripe', async (request, reply) => {
      const signature = request.headers['stripe-signature'] as string;
      if (!signature) return reply.code(400).send({ error: 'MISSING_SIGNATURE' });

      const stripe = getStripe();
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(request.body as Buffer, signature, webhookSecret);
      } catch (err) {
        return reply.code(400).send({ error: 'INVALID_SIGNATURE' });
      }

      if (event.type === 'payment_intent.succeeded') {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        const wristbandUuid = paymentIntent.metadata?.wristbandUuid;
        const payerEmail =
          paymentIntent.metadata?.email || paymentIntent.receipt_email || undefined;
        const amount = new Decimal(paymentIntent.amount).div(100);

        if (!wristbandUuid) return reply.code(200).send({ status: 'ignored' });

        await prisma.$transaction(async (tx) => {
          const [wristband] = await tx.$queryRaw<any[]>`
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
              // Bind the ownership email on the first top-up only; never overwrite
              // it, so a later top-up can't change the email used to authorise a refund.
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

      return reply.code(200).send({ status: 'ok' });
    });
  });
}
