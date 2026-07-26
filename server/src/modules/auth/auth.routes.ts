import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { AuthService } from './auth.service';
import { LoginSchema, CreateUserSchema } from './auth.schema';

export default async function (fastify: FastifyInstance) {
  // Pre-computed once so the "user not found" path can still perform an argon2
  // verify of comparable cost, eliminating the timing side-channel that would
  // otherwise let an attacker distinguish registered from unregistered emails.
  const dummyHash = await AuthService.hashPassword('unused-timing-equaliser');

  fastify.post(
    '/login',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const data = LoginSchema.parse(request.body);

      const user = await prisma.user.findUnique({ where: { email: data.email } });
      if (!user) {
        await AuthService.verifyPassword(dummyHash, data.password);
        return reply.code(401).send({ error: 'Invalid credentials' });
      }

      const isValid = await AuthService.verifyPassword(user.passwordHash, data.password);
      if (!isValid) {
        return reply.code(401).send({ error: 'Invalid credentials' });
      }

      // Tokens expire so a leaked credential isn't valid forever. Configurable
      // via JWT_EXPIRES_IN; defaults to 7 days to comfortably cover a multi-day
      // festival without forcing staff to re-authenticate mid-shift.
      const token = fastify.jwt.sign(
        { sub: user.id, role: user.role, eventId: user.eventId },
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
      );
      return { token };
    }
  );

  fastify.get(
    '/users',
    { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] },
    async (_request) => {
      const users = await prisma.user.findMany({
        select: { id: true, email: true, name: true, role: true, eventId: true },
        orderBy: { name: 'asc' },
      });
      return users;
    }
  );

  fastify.get('/me', { preValidation: [fastify.authenticate] }, async (request, reply) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.sub } });
    if (!user) {
      return reply.code(404).send({ error: 'User not found' });
    }
    const { passwordHash, ...safeUser } = user;
    return safeUser;
  });

  fastify.post(
    '/users',
    { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] },
    async (request, reply) => {
      const data = CreateUserSchema.parse(request.body);

      const existing = await prisma.user.findUnique({ where: { email: data.email } });
      if (existing) {
        return reply.code(400).send({ error: 'Email already exists' });
      }

      // Validate the event exists up front so a bad id returns a clean 404 rather
      // than surfacing a Prisma foreign-key violation as a 500.
      if (data.eventId) {
        const event = await prisma.event.findUnique({ where: { id: data.eventId } });
        if (!event) {
          return reply.code(404).send({ error: 'EVENT_NOT_FOUND' });
        }
      }

      const hash = await AuthService.hashPassword(data.password);
      const user = await prisma.user.create({
        data: {
          email: data.email,
          name: data.name,
          role: data.role,
          passwordHash: hash,
          // Only vendors are scoped to an event; don't leave a dangling eventId
          // (and no join row) on ADMIN/OPERATOR accounts.
          eventId: data.role === 'VENDOR' ? (data.eventId ?? null) : null,
          ...(data.role === 'VENDOR' && data.eventId
            ? {
                events: { create: { eventId: data.eventId } },
              }
            : {}),
        },
      });

      const { passwordHash, ...safeUser } = user;
      return safeUser;
    }
  );
}
