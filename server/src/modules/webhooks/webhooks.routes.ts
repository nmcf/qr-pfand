import Stripe from 'stripe';
import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { getStripe } from '../../lib/stripe';

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

export default async function (fastify: FastifyInstance) {
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => {
    done(null, body);
  });

  fastify.post('/stripe', async (request, reply) => {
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
      const amount = new Decimal(paymentIntent.amount).div(100);

      if (!wristbandUuid) return reply.code(200).send({ status: 'ignored' });

      const existing = await prisma.transaction.findFirst({
        where: { paymentReference: paymentIntent.id },
      });

      if (existing) return reply.code(200).send({ status: 'duplicate' });

      await prisma.$transaction(async (tx) => {
        const [wristband] = await tx.$queryRaw<any[]>`
          SELECT * FROM "Wristband" WHERE "uuid" = ${wristbandUuid}::uuid FOR UPDATE
        `;
        if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');

        await tx.wristband.update({
          where: { uuid: wristbandUuid },
          data: { cashBalance: { increment: amount } },
        });

        await tx.transaction.create({
          data: {
            wristbandUuid,
            type: 'TOPUP',
            amount,
            paymentReference: paymentIntent.id,
          },
        });
      });
    }

    return reply.code(200).send({ status: 'ok' });
  });
}
