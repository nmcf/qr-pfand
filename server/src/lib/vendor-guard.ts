import { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from './prisma';

export async function requireActiveVendor(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }
  if (request.user.role !== 'VENDOR') {
    return;
  }
  const user = await prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { status: true },
  });
  if (!user || user.status !== 'ACTIVE') {
    return reply.code(403).send({ error: 'VENDOR_NOT_ACTIVE' });
  }
}
