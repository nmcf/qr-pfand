import Stripe from 'stripe';
import { FastifyInstance } from 'fastify';
import { getStripe } from '../../lib/stripe';
import { processStripeEvent } from './webhooks.service';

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
      } catch {
        return reply.code(400).send({ error: 'INVALID_SIGNATURE' });
      }

      try {
        await processStripeEvent(event);
      } catch (err) {
        // Signature was valid but processing failed (e.g. a transient DB error, or
        // an ineligible target). Return 500 so Stripe retries the delivery.
        request.log.error(err, 'stripe webhook processing failed');
        return reply.code(500).send({ error: 'WEBHOOK_PROCESSING_FAILED' });
      }

      return reply.code(200).send({ status: 'ok' });
    });
  });
}
