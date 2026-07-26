import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import supertest from 'supertest';
import { FastifyInstance } from 'fastify';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await prisma.transaction.deleteMany({
    where: { wristband: { event: { name: 'Concurrency Test Event' } } },
  });
  await prisma.wristband.deleteMany({ where: { event: { name: 'Concurrency Test Event' } } });
  await prisma.event.deleteMany({ where: { name: 'Concurrency Test Event' } });
  await prisma.user.deleteMany({ where: { email: 'vendor-concurrency-test@qrpfand.app' } });
});

afterAll(async () => {
  await prisma.transaction.deleteMany({
    where: { wristband: { event: { name: 'Concurrency Test Event' } } },
  });
  await prisma.wristband.deleteMany({ where: { event: { name: 'Concurrency Test Event' } } });
  await prisma.event.deleteMany({ where: { name: 'Concurrency Test Event' } });
  await prisma.user.deleteMany({ where: { email: 'vendor-concurrency-test@qrpfand.app' } });
  await app.close();
});

describe('Concurrency Double-Spend Protection', () => {
  it('should allow exactly one debit to succeed when 5 race concurrently', async () => {
    const event = await prisma.event.create({
      data: {
        name: 'Concurrency Test Event',
        status: 'ACTIVE',
        pfandValuePerItem: 1.0,
        minTopupAmount: 5.0,
      },
    });

    const wristband = await prisma.wristband.create({
      data: { eventId: event.id, pfandBalance: 0.0, cashBalance: 10.0, status: 'ACTIVE' },
    });

    const vendor = await prisma.user.create({
      data: {
        email: 'vendor-concurrency-test@qrpfand.app',
        name: 'Vendor Race',
        passwordHash: '',
        role: 'VENDOR',
        status: 'ACTIVE',
      },
    });
    const vendorToken = app.jwt.sign({ sub: vendor.id, role: 'VENDOR' });
    const headers = { Authorization: `Bearer ${vendorToken}` };

    const requests = Array.from({ length: 5 }).map(() =>
      supertest(app.server)
        .post(`/codes/${wristband.uuid}/debit`)
        .set(headers)
        .send({ amount: 10.0 })
    );

    const responses = await Promise.all(requests);

    const successes = responses.filter((r) => r.status === 200);
    const failures = responses.filter((r) => r.status === 400);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(4);

    const finalWristband = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
    expect(Number(finalWristband?.cashBalance)).toBe(0.0);
  });
});
