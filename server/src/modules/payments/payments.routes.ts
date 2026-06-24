import { FastifyInstance } from 'fastify';
import { PaymentService } from './payments.service';
import { z } from 'zod';
import { requireActiveVendor } from '../../lib/vendor-guard';

const ConfirmSchema = z.object({
  intentId: z.string().min(1),
});

export default async function (fastify: FastifyInstance) {
  const service = new PaymentService();

  fastify.post('/mock/confirm', {
    preValidation: [fastify.authenticate, fastify.requireRole('VENDOR', 'ADMIN'), requireActiveVendor],
  }, async (request, reply) => {
    const body = ConfirmSchema.parse(request.body);

    try {
      await service.confirmSandboxIntent(body.intentId);
      return { status: 'ok' };
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
}
