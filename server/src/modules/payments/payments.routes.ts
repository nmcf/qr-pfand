import { FastifyInstance } from 'fastify';
import { PaymentService } from './payments.service';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { requireActiveVendor } from '../../lib/vendor-guard';

const ConfirmSchema = z.object({
  intentId: z.string().min(1),
  deviceId: z.string().optional(),
});

export default async function (fastify: FastifyInstance) {
  const service = new PaymentService();

  fastify.post(
    '/mock/confirm',
    {
      preValidation: [
        fastify.authenticate,
        fastify.requireRole('VENDOR', 'ADMIN'),
        requireActiveVendor,
      ],
    },
    async (request, reply) => {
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
        await service.confirmSandboxIntent(body.intentId, request.user.sub, body.deviceId);
        return { status: 'ok' };
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );
}
