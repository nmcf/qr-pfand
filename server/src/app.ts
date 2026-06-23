import Fastify from 'fastify';
import cors from '@fastify/cors';
import authPlugin from './plugins/auth';
import authRoutes from './modules/auth/auth.routes';

export function buildApp() {
  const app = Fastify({ logger: true });

  app.register(cors);
  app.register(authPlugin);

  app.get('/health', async () => {
    return { status: 'ok', version: '0.1.0' };
  });

  app.register(authRoutes, { prefix: '/auth' });

  return app;
}
