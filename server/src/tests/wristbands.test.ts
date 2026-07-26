import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import supertest from 'supertest';
import { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let vendorToken: string;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await prisma.transaction.deleteMany({
    where: { wristband: { event: { name: 'Wristbands Test Event' } } },
  });
  await prisma.wristband.deleteMany({ where: { event: { name: 'Wristbands Test Event' } } });
  await prisma.event.deleteMany({ where: { name: 'Wristbands Test Event' } });
  await prisma.user.deleteMany({ where: { email: 'vendor-wristbands-test@qrpfand.app' } });

  const vendor = await prisma.user.create({
    data: {
      email: 'vendor-wristbands-test@qrpfand.app',
      name: 'Vendor WB Test',
      passwordHash: '',
      role: 'VENDOR',
      status: 'ACTIVE',
    },
  });
  vendorToken = app.jwt.sign({ sub: vendor.id, role: 'VENDOR' });
});

afterAll(async () => {
  await prisma.transaction.deleteMany({
    where: { wristband: { event: { name: 'Wristbands Test Event' } } },
  });
  await prisma.wristband.deleteMany({ where: { event: { name: 'Wristbands Test Event' } } });
  await prisma.event.deleteMany({ where: { name: 'Wristbands Test Event' } });
  await prisma.user.deleteMany({ where: { email: 'vendor-wristbands-test@qrpfand.app' } });
  await app.close();
});

describe('Wristband Ledger', () => {
  it('should deplete pfand before cash and return correct breakdown', async () => {
    const event = await prisma.event.create({
      data: {
        name: 'Wristbands Test Event',
        status: 'ACTIVE',
        pfandValuePerItem: 1.0,
        minTopupAmount: 5.0,
      },
    });

    const wristband = await prisma.wristband.create({
      data: { eventId: event.id, pfandBalance: 2.0, cashBalance: 10.0, status: 'ACTIVE' },
    });

    const response = await supertest(app.server)
      .post(`/codes/${wristband.uuid}/debit`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ amount: 5.0 });

    expect(response.status).toBe(200);
    expect(Number(response.body.newPfandBalance)).toBe(0.0);
    expect(Number(response.body.newCashBalance)).toBe(7.0);
    expect(Number(response.body.pfandDeducted)).toBe(2.0);
    expect(Number(response.body.cashDeducted)).toBe(3.0);
  });
});
