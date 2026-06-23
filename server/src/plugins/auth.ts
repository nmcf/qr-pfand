import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import { FastifyReply, FastifyRequest } from 'fastify';

export default fp(async (fastify, opts) => {
  fastify.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || 'supersecretkey',
  });

  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  fastify.decorate('requireRole', (role: 'ADMIN' | 'OPERATOR' | 'VENDOR') => {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.user || request.user.role !== role) {
        reply.code(403).send({ error: 'Forbidden' });
      }
    };
  });
});

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (role: 'ADMIN' | 'OPERATOR' | 'VENDOR') => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
