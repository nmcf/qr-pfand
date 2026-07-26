import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import { decryptPII } from '../lib/pii';
import supertest from 'supertest';
import { FastifyInstance } from 'fastify';

// Deterministic 32-byte key so refund PII can be encrypted/decrypted in tests.
process.env.PII_ENCRYPTION_KEY = process.env.PII_ENCRYPTION_KEY || 'a'.repeat(64);

let app: FastifyInstance;
let adminToken: string;
let vendorToken: string;
let endedEventId: string;

const EVENT_NAME_PREFIX = 'Refund Test Event';
const ADMIN_EMAIL = 'admin-refund-test@qrpfand.app';
const VENDOR_EMAIL = 'vendor-refund-test@qrpfand.app';

const OWNER_EMAIL = 'ada@example.com';
const REFUND_BODY = {
  fullName: 'Ada Lovelace',
  iban: 'DE89370400440532013000',
  bic: 'COBADEFFXXX',
  email: OWNER_EMAIL,
};

async function cleanup() {
  await prisma.transaction.deleteMany({
    where: { wristband: { event: { name: { startsWith: EVENT_NAME_PREFIX } } } },
  });
  await prisma.wristband.deleteMany({
    where: { event: { name: { startsWith: EVENT_NAME_PREFIX } } },
  });
  await prisma.event.deleteMany({ where: { name: { startsWith: EVENT_NAME_PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { in: [ADMIN_EMAIL, VENDOR_EMAIL] } } });
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await cleanup();

  const admin = await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      name: 'Admin Refund Test',
      passwordHash: '',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });
  adminToken = app.jwt.sign({ sub: admin.id, role: 'ADMIN' });

  const vendor = await prisma.user.create({
    data: {
      email: VENDOR_EMAIL,
      name: 'Vendor Refund Test',
      passwordHash: '',
      role: 'VENDOR',
      status: 'ACTIVE',
    },
  });
  vendorToken = app.jwt.sign({ sub: vendor.id, role: 'VENDOR' });

  const endedEvent = await prisma.event.create({
    data: {
      name: `${EVENT_NAME_PREFIX} (Ended)`,
      status: 'ENDED',
      pfandValuePerItem: 1.0,
      minTopupAmount: 5.0,
    },
  });
  endedEventId = endedEvent.id;
});

afterAll(async () => {
  await cleanup();
  await app.close();
});

describe('Refund flow', () => {
  describe('request refund — ownership verification', () => {
    it('accepts a request when the email matches the one on file', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 3.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');

      const updated = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(updated?.status).toBe('REFUND_REQUESTED');
      // Stored ciphertext, not plaintext...
      expect(updated?.refundIban).not.toBe(REFUND_BODY.iban);
      expect(updated?.refundIban?.startsWith('v1:')).toBe(true);
      // ...that decrypts back to the submitted values.
      expect(decryptPII(updated?.refundIban)).toBe(REFUND_BODY.iban);
      expect(decryptPII(updated?.refundBic)).toBe(REFUND_BODY.bic);
      expect(decryptPII(updated?.refundName)).toBe(REFUND_BODY.fullName);
    });

    it('matches the email case-insensitively', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send({ ...REFUND_BODY, email: OWNER_EMAIL.toUpperCase() });

      expect(response.status).toBe(200);
    });

    it('rejects a request whose email does not match the one on file', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send({ ...REFUND_BODY, email: 'attacker@example.com' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('EMAIL_VERIFICATION_FAILED');

      const untouched = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(untouched?.status).toBe('ACTIVE');
      expect(untouched?.refundIban).toBeNull();
    });

    it('rejects (fails closed) when no email is on file', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: null,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('EMAIL_VERIFICATION_FAILED');
    });
  });

  describe('request refund — bank detail validation', () => {
    it('rejects a malformed IBAN', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send({ ...REFUND_BODY, iban: 'NOT-AN-IBAN' });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_FAILED');
    });

    it('normalises a spaced / lower-case IBAN before storing', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send({ ...REFUND_BODY, iban: 'de89 3704 0044 0532 0130 00', bic: 'cobadeffxxx' });

      expect(response.status).toBe(200);

      const updated = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(decryptPII(updated?.refundIban)).toBe('DE89370400440532013000');
      expect(decryptPII(updated?.refundBic)).toBe('COBADEFFXXX');
    });
  });

  describe('PII encryption at rest', () => {
    it('stores ciphertext but the admin refunds list returns decrypted values', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY)
        .expect(200);

      // At rest: ciphertext.
      const stored = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(stored?.refundIban?.startsWith('v1:')).toBe(true);

      // Over the admin API: decrypted.
      const list = await supertest(app.server)
        .get(`/events/${endedEventId}/refunds`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(list.status).toBe(200);
      const row = list.body.find((r: { uuid: string }) => r.uuid === wristband.uuid);
      expect(row).toBeTruthy();
      expect(row.refundIban).toBe(REFUND_BODY.iban);
      expect(row.refundName).toBe(REFUND_BODY.fullName);
    });
  });

  describe('request refund — business rules', () => {
    it('rejects a Pfand-only wristband (Pfand is not refundable)', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 5.0,
          cashBalance: 0.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('NO_BALANCE_TO_REFUND');

      const untouched = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(untouched?.status).toBe('ACTIVE');
    });

    it('rejects a second (racing) request once one is already recorded', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'REFUND_REQUESTED',
          refundIban: 'DE00',
          refundBic: 'FIRSTBIC',
          refundName: 'First Claimant',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('WRISTBAND_NOT_ACTIVE');

      // The first claimant's details are preserved, not overwritten.
      const untouched = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(untouched?.refundName).toBe('First Claimant');
    });

    it('rejects a request while the event is still ACTIVE', async () => {
      const activeEvent = await prisma.event.create({
        data: {
          name: `${EVENT_NAME_PREFIX} (Active)`,
          status: 'ACTIVE',
          pfandValuePerItem: 1.0,
          minTopupAmount: 5.0,
        },
      });
      const wristband = await prisma.wristband.create({
        data: {
          eventId: activeEvent.id,
          email: OWNER_EMAIL,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'ACTIVE',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send(REFUND_BODY);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('EVENT_NOT_ENDED');
    });
  });

  describe('top-up binds the ownership email (end to end)', () => {
    it('captures the email on top-up, then uses it to authorise the refund', async () => {
      const activeEvent = await prisma.event.create({
        data: {
          name: `${EVENT_NAME_PREFIX} (Topup)`,
          status: 'ACTIVE',
          pfandValuePerItem: 1.0,
          minTopupAmount: 5.0,
        },
      });
      const wristband = await prisma.wristband.create({
        data: { eventId: activeEvent.id, pfandBalance: 0.0, cashBalance: 0.0, status: 'ACTIVE' },
      });
      const topupEmail = 'topper@example.com';

      // 1. Create a (sandbox) top-up intent carrying the email.
      const intentRes = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/topup/intent`)
        .send({ amount: 12.0, email: topupEmail });
      expect(intentRes.status).toBe(200);
      const intentId = new URL(`http://x${intentRes.body.url}`).searchParams.get('intentId');
      expect(intentId).toBeTruthy();

      // 2. Confirm it (admin bypasses the vendor-active guard).
      const confirmRes = await supertest(app.server)
        .post('/payments/mock/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ intentId });
      expect(confirmRes.status).toBe(200);

      // 3. The email is now bound to the wristband and cash is credited.
      const credited = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(credited?.email).toBe(topupEmail);
      expect(Number(credited?.cashBalance)).toBe(12.0);

      // 4. End the event and request a refund with the bound email — it succeeds.
      await prisma.event.update({ where: { id: activeEvent.id }, data: { status: 'ENDED' } });
      const refundRes = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/refund-request`)
        .send({ ...REFUND_BODY, email: topupEmail });
      expect(refundRes.status).toBe(200);
    });
  });

  describe('mark refunded', () => {
    it('pays out cash only and forfeits Pfand', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          email: OWNER_EMAIL,
          pfandBalance: 3.0,
          cashBalance: 10.0,
          status: 'REFUND_REQUESTED',
          refundName: REFUND_BODY.fullName,
          refundIban: REFUND_BODY.iban,
          refundBic: REFUND_BODY.bic,
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/mark-refunded`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('REFUND_PAID');
      // Payout is the cash balance only — never the Pfand balance.
      expect(Number(response.body.payoutAmount)).toBe(10.0);

      const settled = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(settled?.status).toBe('REFUND_PAID');
      expect(Number(settled?.cashBalance)).toBe(0.0);
      // Pfand is forfeited at event end — left on the record, not paid out.
      expect(Number(settled?.pfandBalance)).toBe(3.0);

      const payout = await prisma.transaction.findFirst({
        where: { wristbandUuid: wristband.uuid, type: 'REFUND_PAYOUT' },
      });
      expect(payout).not.toBeNull();
      expect(Number(payout?.amount)).toBe(10.0);
    });

    it('requires authentication', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          pfandBalance: 0.0,
          cashBalance: 5.0,
          status: 'REFUND_REQUESTED',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/mark-refunded`)
        .send({});

      expect(response.status).toBe(401);
    });

    it('forbids non-admin roles', async () => {
      const wristband = await prisma.wristband.create({
        data: {
          eventId: endedEventId,
          pfandBalance: 0.0,
          cashBalance: 5.0,
          status: 'REFUND_REQUESTED',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/mark-refunded`)
        .set('Authorization', `Bearer ${vendorToken}`)
        .send({});

      expect(response.status).toBe(403);
    });

    it('rejects payout while the event is not ENDED', async () => {
      const activeEvent = await prisma.event.create({
        data: {
          name: `${EVENT_NAME_PREFIX} (MarkActive)`,
          status: 'ACTIVE',
          pfandValuePerItem: 1.0,
          minTopupAmount: 5.0,
        },
      });
      const wristband = await prisma.wristband.create({
        data: {
          eventId: activeEvent.id,
          pfandBalance: 0.0,
          cashBalance: 10.0,
          status: 'REFUND_REQUESTED',
        },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/mark-refunded`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('EVENT_NOT_ENDED');

      const untouched = await prisma.wristband.findUnique({ where: { uuid: wristband.uuid } });
      expect(untouched?.status).toBe('REFUND_REQUESTED');
      expect(Number(untouched?.cashBalance)).toBe(10.0);
    });

    it('rejects a wristband that has not requested a refund', async () => {
      const wristband = await prisma.wristband.create({
        data: { eventId: endedEventId, pfandBalance: 0.0, cashBalance: 10.0, status: 'ACTIVE' },
      });

      const response = await supertest(app.server)
        .post(`/codes/${wristband.uuid}/mark-refunded`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('NOT_REFUND_REQUESTED');
    });
  });
});
