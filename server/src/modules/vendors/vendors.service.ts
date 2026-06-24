import { prisma } from '../../lib/prisma';
import { VendorStatus } from '@prisma/client';

export class VendorService {
  async listVendors(opts: { page: number; pageSize: number; search?: string; eventId?: string }) {
    const skip = (opts.page - 1) * opts.pageSize;

    const where: any = { role: 'VENDOR' };
    if (opts.search) {
      where.OR = [
        { name: { contains: opts.search, mode: 'insensitive' } },
        { email: { contains: opts.search, mode: 'insensitive' } },
      ];
    }
    if (opts.eventId) {
      where.events = { some: { eventId: opts.eventId } };
    }

    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: opts.pageSize,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          eventId: true,
          events: {
            select: {
              event: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      rows: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        status: r.status,
        eventId: r.eventId,
        events: r.events.map((e) => e.event),
      })),
      total,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }

  async getVendor(vendorId: string) {
    const vendor = await prisma.user.findUnique({
      where: { id: vendorId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        eventId: true,
        events: {
          select: {
            event: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!vendor || vendor.role !== 'VENDOR') {
      throw new Error('VENDOR_NOT_FOUND');
    }
    return {
      ...vendor,
      events: vendor.events.map((e) => e.event),
    };
  }

  async updateVendor(
    vendorId: string,
    data: { status?: VendorStatus; eventIds?: string[] },
  ) {
    const vendor = await prisma.user.findUnique({ where: { id: vendorId } });
    if (!vendor || vendor.role !== 'VENDOR') {
      throw new Error('VENDOR_NOT_FOUND');
    }

    if (data.eventIds !== undefined && data.eventIds.length > 0) {
      const existing = await prisma.event.findMany({
        where: { id: { in: data.eventIds } },
        select: { id: true },
      });
      if (existing.length !== data.eventIds.length) {
        throw new Error('EVENT_NOT_FOUND');
      }
    }

    return await prisma.$transaction(async (tx) => {
      if (data.eventIds !== undefined) {
        await tx.vendorEvent.deleteMany({ where: { vendorId } });
        if (data.eventIds.length > 0) {
          await tx.vendorEvent.createMany({
            data: data.eventIds.map((eventId) => ({ vendorId, eventId })),
          });
        }
        await tx.user.update({
          where: { id: vendorId },
          data: { eventId: data.eventIds[0] ?? null },
        });
      }

      if (data.status !== undefined) {
        await tx.user.update({
          where: { id: vendorId },
          data: { status: data.status },
        });
      }

      const updated = await tx.user.findUnique({
        where: { id: vendorId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          eventId: true,
          events: {
            select: {
              event: { select: { id: true, name: true } },
            },
          },
        },
      });

      return {
        ...updated!,
        events: updated!.events.map((e) => e.event),
      };
    });
  }

  async getVendorTransactions(
    vendorId: string,
    opts: { page: number; pageSize: number; search?: string },
  ) {
    const vendor = await prisma.user.findUnique({
      where: { id: vendorId },
      select: {
        events: { select: { eventId: true } },
      },
    });
    if (!vendor) throw new Error('VENDOR_NOT_FOUND');

    const eventIds = vendor.events.map((e) => e.eventId);
    if (eventIds.length === 0) {
      return { rows: [], total: 0, page: opts.page, pageSize: opts.pageSize };
    }

    const skip = (opts.page - 1) * opts.pageSize;

    const where: any = {
      wristband: { eventId: { in: eventIds } },
    };

    if (opts.search) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.search);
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
          wristband: {
            select: {
              event: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      rows: rows.map((r) => ({
        id: r.id,
        wristbandUuid: r.wristbandUuid,
        type: r.type,
        amount: r.amount,
        operatorId: r.operatorId,
        paymentReference: r.paymentReference,
        createdAt: r.createdAt,
        eventName: r.wristband.event.name,
        eventId: r.wristband.event.id,
      })),
      total,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }
}
