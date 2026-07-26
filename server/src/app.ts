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
import { assertPiiKey } from './lib/pii';

export async function buildApp() {
  // Fail fast on a misconfigured production deploy: refund PII cannot be
  // encrypted/decrypted without the key. In dev/test the key is validated lazily
  // on first use, so suites that never touch refund PII don't need it set.
  if (process.env.NODE_ENV === 'production') {
    assertPiiKey();
  }

  const app = Fastify({ logger: true });

  // Lock CORS to an explicit allowlist in production (comma-separated origins in
  // CORS_ORIGIN). Same-origin deployments (client served by nginx that proxies
  // /api) need no cross-origin access, so the default is to deny it; dev reflects
  // any origin for convenience.
  const corsOrigins = process.env.CORS_ORIGIN?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.register(cors, {
    origin:
      corsOrigins && corsOrigins.length > 0
        ? corsOrigins
        : process.env.NODE_ENV === 'production'
          ? false
          : true,
  });

  // Must await the rate-limit registration so its onRoute hook is installed
  // BEFORE any synchronous route definitions (like app.get) or plugin-internal
  // route registrations that happen during ready(). Dynamic import via import()
  // preserves the fp-wrapped CJS default export (module.exports = fp(fn)).
  await app.register(import('@fastify/rate-limit'), {
    global: false,
    max: 5,
    timeWindow: '1 minute',
    // Exempt the test environment so suites can exercise rate-limited routes
    // (login, top-up, refund-request) repeatedly from the same loopback IP.
    allowList: () => process.env.NODE_ENV === 'test',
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
    // Client errors carrying an explicit 4xx status (e.g. rate limit) are safe to
    // relay. Anything else is an unexpected server fault: log it server-side and
    // return a generic message so internal details/stack traces never leak.
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode && statusCode < 500) {
      return reply.code(statusCode).send({ error: error.name, message: error.message });
    }
    request.log.error(error);
    return reply.code(statusCode ?? 500).send({ error: 'INTERNAL_SERVER_ERROR' });
  });

  return app;
}
