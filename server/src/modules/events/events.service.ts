import * as crypto from 'crypto';
import { prisma } from '../../lib/prisma';
import { Prisma } from '@prisma/client';

const { Decimal } = Prisma;

export class EventService {
  async getEventTransactions(
    eventId: string,
    opts: { page: number; pageSize: number; type?: string; search?: string }
  ) {
    const skip = (opts.page - 1) * opts.pageSize;

    const where: any = { eventId };
    if (opts.type) where.type = opts.type;
    if (opts.search) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        opts.search
      );

      where.OR = [{ paymentReference: { contains: opts.search, mode: 'insensitive' } }];

      if (isUuid) {
        where.OR.push({ wristbandUuid: opts.search });
      }
    }

    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: opts.pageSize,
        select: {
          id: true,
          wristbandUuid: true,
          type: true,
          amount: true,
          operatorId: true,
          paymentReference: true,
          createdAt: true,
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    return { rows, total, page: opts.page, pageSize: opts.pageSize };
  }

  async getEventWristbands(
    eventId: string,
    opts: { page: number; pageSize: number; search?: string }
  ) {
    const skip = (opts.page - 1) * opts.pageSize;

    const where: any = { eventId };
    if (opts.search) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        opts.search
      );

      if (isUuid) {
        where.uuid = opts.search;
      } else {
        return { rows: [], total: 0, page: opts.page, pageSize: opts.pageSize };
      }
    }

    const [rows, total] = await Promise.all([
      prisma.wristband.findMany({
        where,
        orderBy: { uuid: 'asc' },
        skip,
        take: opts.pageSize,
        select: {
          uuid: true,
          cashBalance: true,
          pfandBalance: true,
          status: true,
        },
      }),
      prisma.wristband.count({ where }),
    ]);

    return { rows, total, page: opts.page, pageSize: opts.pageSize };
  }
  async listAllEvents() {
    const events = await prisma.event.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { wristbands: true } },
      },
    });
    return events.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
      pfandValuePerItem: e.pfandValuePerItem,
      minTopupAmount: e.minTopupAmount,
      totalWristbands: e._count.wristbands,
      featuresPaymentsEnabled: e.featuresPaymentsEnabled,
      featuresTopUpEnabled: e.featuresTopUpEnabled,
    }));
  }

  async createEvent(data: { name: string; pfandValuePerItem: number; minTopupAmount: number }) {
    return await prisma.event.create({
      data: {
        name: data.name,
        pfandValuePerItem: new Decimal(data.pfandValuePerItem),
        minTopupAmount: new Decimal(data.minTopupAmount),
      },
    });
  }

  async getEventSummary(id: string) {
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        _count: { select: { wristbands: true } },
      },
    });
    if (!event) throw new Error('EVENT_NOT_FOUND');
    return event;
  }

  async generateWristbands(eventId: string, count: number) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new Error('EVENT_NOT_FOUND');

    const uuids: string[] = [];
    const records = Array.from({ length: count }).map(() => {
      const uuid = crypto.randomUUID();
      uuids.push(uuid);
      return { uuid, eventId, status: 'ACTIVE' as const };
    });

    await prisma.wristband.createMany({ data: records });
    return { count, eventId, uuids };
  }

  async updateEvent(
    id: string,
    data: { featuresPaymentsEnabled?: boolean; featuresTopUpEnabled?: boolean }
  ) {
    return await prisma.event.update({ where: { id }, data });
  }

  async updateStatus(id: string, status: 'DRAFT' | 'ACTIVE' | 'ENDED') {
    return await prisma.event.update({
      where: { id },
      data: { status },
    });
  }

  async getEventStats(id: string) {
    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) throw new Error('EVENT_NOT_FOUND');

    const wristbands = await prisma.wristband.findMany({
      where: { eventId: id },
      select: { pfandBalance: true, cashBalance: true, status: true },
    });

    const totalCash = wristbands.reduce((sum, w) => sum.add(w.cashBalance), new Decimal(0));
    const totalPfand = wristbands.reduce((sum, w) => sum.add(w.pfandBalance), new Decimal(0));
    const refundRequested = wristbands.filter((w) => w.status === 'REFUND_REQUESTED').length;
    const refundPaid = wristbands.filter((w) => w.status === 'REFUND_PAID').length;
    const active = wristbands.filter((w) => w.status === 'ACTIVE').length;

    return {
      totalWristbands: wristbands.length,
      active,
      refundRequested,
      refundPaid,
      totalCashBalance: totalCash,
      totalPfandBalance: totalPfand,
    };
  }
}
