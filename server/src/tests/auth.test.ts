import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import { AuthService } from '../modules/auth/auth.service';
import supertest from 'supertest';
import { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let adminToken = '';

// Scoped to this suite's own accounts. A broad `contains: 'test'` match would
// delete users other (parallel) test files created and are actively referencing
// as a transaction operatorId, tripping the operatorId FK on their inserts.
const AUTH_TEST_EMAILS = [
  'admin_test@qrpfand.app',
  'operator_test@qrpfand.app',
  'vendor_badevent_test@qrpfand.app',
];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  // VendorEvent rows reference users via a FK, so they must be removed before
  // the users themselves, or the deleteMany fails with a constraint violation.
  await prisma.vendorEvent.deleteMany({ where: { vendor: { email: { in: AUTH_TEST_EMAILS } } } });
  await prisma.user.deleteMany({ where: { email: { in: AUTH_TEST_EMAILS } } });

  const hash = await AuthService.hashPassword('password123');
  await prisma.user.create({
    data: {
      email: 'admin_test@qrpfand.app',
      name: 'Test Admin',
      role: 'ADMIN',
      passwordHash: hash,
    },
  });
});

afterAll(async () => {
  await prisma.vendorEvent.deleteMany({ where: { vendor: { email: { in: AUTH_TEST_EMAILS } } } });
  await prisma.user.deleteMany({ where: { email: { in: AUTH_TEST_EMAILS } } });
  await app.close();
});

describe('Auth Module', () => {
  it('should login an existing user and return a JWT', async () => {
    const response = await supertest(app.server)
      .post('/auth/login')
      .send({ email: 'admin_test@qrpfand.app', password: 'password123' });

    expect(response.status).toBe(200);
    expect(response.body.token).toBeDefined();
    adminToken = response.body.token;
  });

  it('should reject login with wrong password', async () => {
    const response = await supertest(app.server)
      .post('/auth/login')
      .send({ email: 'admin_test@qrpfand.app', password: 'wrongpassword' });

    expect(response.status).toBe(401);
  });

  it('should allow fetching /auth/me with valid token', async () => {
    const response = await supertest(app.server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.email).toBe('admin_test@qrpfand.app');
  });

  it('should reject /auth/me without a token', async () => {
    const response = await supertest(app.server).get('/auth/me');

    expect(response.status).toBe(401);
  });

  it('should allow ADMIN to create a new user', async () => {
    const response = await supertest(app.server)
      .post('/auth/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'operator_test@qrpfand.app',
        password: 'password123',
        name: 'Test Operator',
        role: 'OPERATOR',
      });

    expect(response.status).toBe(200);
    expect(response.body.email).toBe('operator_test@qrpfand.app');
  });

  it('should reject creating a user with a non-existent eventId', async () => {
    const response = await supertest(app.server)
      .post('/auth/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'vendor_badevent_test@qrpfand.app',
        password: 'password123',
        name: 'Test Vendor',
        role: 'VENDOR',
        eventId: '00000000-0000-0000-0000-000000000000',
      });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('EVENT_NOT_FOUND');
  });
});
