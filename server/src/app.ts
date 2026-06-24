import Fastify from 'fastify';
import cors from '@fastify/cors';
import authPlugin from './plugins/auth';
import authRoutes from './modules/auth/auth.routes';
import eventRoutes from './modules/events/events.routes';
import wristbandRoutes from './modules/wristbands/wristbands.routes';
import paymentRoutes from './modules/payments/payments.routes';
import webhookRoutes from './modules/webhooks/webhooks.routes';
import vendorRoutes from './modules/vendors/vendors.routes';
import { ZodError } from 'zod';

export async function buildApp() {
  const app = Fastify({ logger: true });

  app.register(cors);

  // Must await the rate-limit registration so its onRoute hook is installed
  // BEFORE any synchronous route definitions (like app.get) or plugin-internal
  // route registrations that happen during ready(). Dynamic import via import()
  // preserves the fp-wrapped CJS default export (module.exports = fp(fn)).
  await app.register(import('@fastify/rate-limit'), {
    global: false,
    max: 5,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many resource access requests. Please wait.',
    }),
  });

  app.register(authPlugin);

  app.get('/health', async () => {
    return { status: 'ok', version: '0.1.0' };
  });

  app.register(authRoutes, { prefix: '/auth' });
  app.register(eventRoutes, { prefix: '/events' });
  app.register(wristbandRoutes, { prefix: '/codes' });
  app.register(paymentRoutes, { prefix: '/payments' });
  app.register(webhookRoutes, { prefix: '/webhooks' });
  app.register(vendorRoutes, { prefix: '/vendors' });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'VALIDATION_FAILED', details: error.issues });
    }
    if (error && typeof error === 'object' && 'statusCode' in error) {
      return reply.code(error.statusCode ?? 500).send(error);
    }
    return reply.send(error);
  });

  return app;
}
