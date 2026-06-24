import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { AuthService } from './auth.service';
import { LoginSchema, CreateUserSchema } from './auth.schema';

export default async function (fastify: FastifyInstance) {
  fastify.post('/login', {
    config: {
      rateLimit: { max: 5, timeWindow: '1 minute' },
    },
  }, async (request, reply) => {
    const data = LoginSchema.parse(request.body);
    
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    const isValid = await AuthService.verifyPassword(user.passwordHash, data.password);
    if (!isValid) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }

    const token = fastify.jwt.sign({ sub: user.id, role: user.role, eventId: user.eventId });
    return { token };
  });

  fastify.get('/users', { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] }, async (_request) => {
    const users = await prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, eventId: true },
      orderBy: { name: 'asc' },
    });
    return users;
  });

  fastify.get('/me', { preValidation: [fastify.authenticate] }, async (request, reply) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.sub } });
    if (!user) {
      return reply.code(404).send({ error: 'User not found' });
    }
    const { passwordHash, ...safeUser } = user;
    return safeUser;
  });

  fastify.post('/users', { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] }, async (request, reply) => {
    const data = CreateUserSchema.parse(request.body);
    
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      return reply.code(400).send({ error: 'Email already exists' });
    }

    const hash = await AuthService.hashPassword(data.password);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        role: data.role,
        passwordHash: hash,
        eventId: data.eventId,
        ...(data.role === 'VENDOR' && data.eventId ? {
          events: { create: { eventId: data.eventId } },
        } : {}),
      }
    });

    const { passwordHash, ...safeUser } = user;
    return safeUser;
  });
}
