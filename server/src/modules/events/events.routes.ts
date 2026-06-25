import { FastifyInstance } from 'fastify';
import { EventService } from './events.service';
import { CreateEventSchema, GenerateCodesSchema, UpdateStatusSchema, UpdateEventSchema, TransactionQuerySchema, WristbandQuerySchema } from './events.schema';
import { stringify } from 'csv-stringify';
import { prisma } from '../../lib/prisma';

export default async function (fastify: FastifyInstance) {
  const eventService = new EventService();
  const adminGuards = { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] };

  fastify.post('/', adminGuards, async (request, reply) => {
    const body = CreateEventSchema.parse(request.body);
    const event = await eventService.createEvent(body);
    return reply.code(201).send(event);
  });

  fastify.get('/', adminGuards, async (_request) => {
    return await eventService.listAllEvents();
  });

  fastify.get('/:id', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      return await eventService.getEventSummary(id);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.post('/:id/codes/generate', adminGuards, async (request) => {
    const { id } = request.params as { id: string };
    const body = GenerateCodesSchema.parse(request.body);
    return await eventService.generateWristbands(id, body.count);
  });

  fastify.patch('/:id', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = UpdateEventSchema.parse(request.body);
    try {
      return await eventService.updateEvent(id, body);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.patch('/:id/status', adminGuards, async (request) => {
    const { id } = request.params as { id: string };
    const body = UpdateStatusSchema.parse(request.body);
    return await eventService.updateStatus(id, body.status);
  });

  fastify.get('/:id/codes/export', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };

    const eventExists = await prisma.event.findUnique({ where: { id } });
    if (!eventExists) return reply.code(404).send({ error: 'EVENT_NOT_FOUND' });

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="wristbands-${id}.csv"`);

    const csvStream = stringify({ header: true, columns: ['uuid', 'qr_url', 'status'] });
    reply.send(csvStream);

    const wristbands = await prisma.wristband.findMany({
      where: { eventId: id },
      select: { uuid: true, status: true },
      orderBy: { uuid: 'asc' },
    });

    for (const row of wristbands) {
      csvStream.write([row.uuid, `https://qrpfand.app/w/${row.uuid}`, row.status]);
    }
    csvStream.end();
  });

  fastify.get('/:id/stats', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      return await eventService.getEventStats(id);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.get('/:id/refunds', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    const refunds = await prisma.wristband.findMany({
      where: { eventId: id, status: 'REFUND_REQUESTED' },
      select: {
        uuid: true,
        refundName: true,
        refundIban: true,
        refundBic: true,
        pfandBalance: true,
        cashBalance: true,
        email: true,
      },
    });
    return refunds;
  });

  fastify.get('/:id/transactions', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = TransactionQuerySchema.parse(request.query);
    try {
      return await eventService.getEventTransactions(id, query);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.get('/:id/wristbands', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = WristbandQuerySchema.parse(request.query);
    try {
      return await eventService.getEventWristbands(id, query);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.get('/:id/refunds/export', adminGuards, async (request, reply) => {
    const { id } = request.params as { id: string };

    const eventExists = await prisma.event.findUnique({ where: { id } });
    if (!eventExists) return reply.code(404).send({ error: 'EVENT_NOT_FOUND' });

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="sepa-payouts-event-${id}.csv"`);

    const csvStream = stringify({ header: true, columns: ['Name', 'IBAN', 'BIC', 'Amount'] });
    reply.send(csvStream);

    const refunds = await prisma.wristband.findMany({
      where: { eventId: id, status: 'REFUND_REQUESTED' },
      select: { refundName: true, refundIban: true, refundBic: true, cashBalance: true },
    });

    const sanitize = (v: string) => {
      if (/^[=+\-@]/.test(v)) return `\t${v}`;
      return v;
    };

    for (const row of refunds) {
      csvStream.write([sanitize(row.refundName || ''), sanitize(row.refundIban || ''), sanitize(row.refundBic || ''), row.cashBalance.toString()]);
    }
    csvStream.end();
  });
}
