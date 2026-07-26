import { FastifyInstance } from 'fastify';
import { PaymentService } from './payments.service';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';

const ConfirmSchema = z.object({
  intentId: z.string().min(1),
  deviceId: z.string().optional(),
});

export default async function (fastify: FastifyInstance) {
  const service = new PaymentService();

  // Sandbox stand-in for the customer completing a Stripe Checkout in
  // non-production. It represents the *customer* finishing payment, so it is not
  // staff-authenticated (mirrors the real webhook, which also has no staff auth).
  // Disabled entirely in production, where real Stripe + the webhook credit.
  fastify.post('/mock/confirm', async (request, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.code(404).send({ error: 'NOT_FOUND' });
    }
    const body = ConfirmSchema.parse(request.body);

    const intent = service.getSandboxIntent(body.intentId);
    if (!intent) return reply.code(404).send({ error: 'INTENT_NOT_FOUND' });

    const wristband = await prisma.wristband.findUnique({
      where: { uuid: intent.wristbandUuid },
      select: { event: { select: { featuresTopUpEnabled: true } } },
    });
    if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
    if (!wristband.event.featuresTopUpEnabled) {
      return reply
        .code(400)
        .send({ error: 'FEATURE_DISABLED', message: 'Top-up is disabled for this event.' });
    }

    try {
      await service.confirmSandboxIntent(body.intentId, undefined, body.deviceId);
      return { status: 'ok' };
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
}
