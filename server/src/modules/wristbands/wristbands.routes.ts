import { FastifyInstance } from 'fastify';
import { WristbandService } from './wristbands.service';
import { PaymentService } from '../payments/payments.service';
import {
  CreditSchema,
  DebitSchema,
  TopupSchema,
  RefundRequestSchema,
  MarkRefundedSchema,
} from './wristbands.schema';
import { prisma } from '../../lib/prisma';
import { requireActiveVendor } from '../../lib/vendor-guard';

export default async function (fastify: FastifyInstance) {
  const service = new WristbandService();
  const paymentService = new PaymentService();

  fastify.get('/:uuid', async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    try {
      return await service.getWristband(uuid);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.post(
    '/:uuid/credit',
    {
      preValidation: [
        fastify.authenticate,
        fastify.requireRole('VENDOR', 'OPERATOR', 'ADMIN'),
        requireActiveVendor,
      ],
    },
    async (request, reply) => {
      const { uuid } = request.params as { uuid: string };
      const body = CreditSchema.parse(request.body);
      try {
        return await service.creditPfand(
          uuid,
          body.itemCount,
          body.itemType,
          request.user.sub,
          body.deviceId
        );
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  fastify.post(
    '/:uuid/debit',
    {
      preValidation: [
        fastify.authenticate,
        fastify.requireRole('VENDOR', 'ADMIN'),
        requireActiveVendor,
      ],
    },
    async (request, reply) => {
      const { uuid } = request.params as { uuid: string };
      const body = DebitSchema.parse(request.body);

      const wristband = await prisma.wristband.findUnique({
        where: { uuid },
        select: { event: { select: { featuresPaymentsEnabled: true } } },
      });
      if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
      if (!wristband.event.featuresPaymentsEnabled) {
        return reply
          .code(400)
          .send({ error: 'FEATURE_DISABLED', message: 'Payments are disabled for this event.' });
      }

      try {
        return await service.debitPurchase(uuid, body.amount, request.user.sub, body.deviceId);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  fastify.post(
    '/:uuid/topup/intent',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { uuid } = request.params as { uuid: string };
      const body = TopupSchema.parse(request.body);

      const wristband = await prisma.wristband.findUnique({
        where: { uuid },
        include: { event: true },
      });
      if (!wristband) return reply.code(404).send({ error: 'WRISTBAND_NOT_FOUND' });
      if (wristband.event.status !== 'ACTIVE')
        return reply.code(400).send({ error: 'EVENT_NOT_ACTIVE' });
      if (!wristband.event.featuresTopUpEnabled) {
        return reply
          .code(400)
          .send({ error: 'FEATURE_DISABLED', message: 'Top-up is disabled for this event.' });
      }

      if (process.env.NODE_ENV !== 'production') {
        const intentId = paymentService.createSandboxIntent(uuid, body.amount, body.email);
        const returnUrl = `/w/${uuid}`;
        return {
          url: `/payment/mock-checkout?intentId=${intentId}&amount=${body.amount}&returnUrl=${encodeURIComponent(returnUrl)}`,
        };
      }

      // Use the Host header so the origin keeps any non-standard port
      // (request.hostname strips it); fall back to hostname if absent.
      const host = request.headers.host || request.hostname;
      const origin = `${request.protocol}://${host}`;
      const url = await service.createStripeCheckoutSession(uuid, body.amount, origin, body.email);
      return { url };
    }
  );

  fastify.post(
    '/:uuid/refund-request',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { uuid } = request.params as { uuid: string };
      const body = RefundRequestSchema.parse(request.body);
      try {
        await service.requestRefund(uuid, body.fullName, body.iban, body.bic, body.email);
        return { status: 'ok' };
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );

  fastify.post(
    '/:uuid/mark-refunded',
    {
      preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')],
    },
    async (request, reply) => {
      const { uuid } = request.params as { uuid: string };
      const body = MarkRefundedSchema.parse(request.body ?? {});
      try {
        return await service.markRefunded(uuid, request.user.sub, body.deviceId);
      } catch (err: any) {
        return reply.code(400).send({ error: err.message });
      }
    }
  );
}
