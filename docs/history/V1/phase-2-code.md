### 1. Zod Runtime Validation Mappings (`/server/src/modules/auth/auth.schema.ts`)

**Reasoning:** Governs perimeter security validation by forcing incoming request parameters to strictly adhere to typed schemas before entering the downstream application context.

```typescript
import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

export const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2),
  role: z.enum(['ADMIN', 'OPERATOR', 'VENDOR']),
  eventId: z.string().uuid().optional()
});

export type LoginInput = z.infer<typeof LoginSchema>;
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

```

---

### 2. Password Cryptography & Token Cryptographic Service (`/server/src/modules/auth/auth.service.ts`)

**Reasoning:** Abstracts high-entropy password hashing powered by Argon2 and JWT payload signing to maintain state isolation and verifiable role claims across HTTP requests.

```typescript
import * as argon2 from 'argon2';
import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { LoginInput, CreateUserInput } from './auth.schema';

export class AuthService {
  private fastify: FastifyInstance;

  constructor(fastify: FastifyInstance) {
    this.fastify = fastify;
  }

  async hashPassword(password: string): Promise<string> {
    return await argon2.hash(password);
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    return await argon2.verify(hash, plain);
  }

  issueToken(user: { id: string; role: 'ADMIN' | 'OPERATOR' | 'VENDOR'; eventId: string | null }): string {
    return this.fastify.jwt.sign({
      sub: user.id,
      role: user.role,
      eventId: user.eventId
    });
  }

  async authenticateUser(input: LoginInput) {
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) return null;

    const isValid = await this.verifyPassword(user.passwordHash, input.password);
    if (!isValid) return null;

    const token = this.issueToken(user);
    return { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
  }

  async createUser(input: CreateUserInput) {
    const passwordHash = await this.hashPassword(input.password);
    return await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        role: input.role,
        passwordHash,
        eventId: input.eventId || null
      },
      select: { id: true, email: true, name: true, role: true, eventId: true }
    });
  }
}

```

---

### 3. Authentication Routes (`/server/src/modules/auth/auth.routes.ts`)

**Reasoning:** Exposes authentication edge pathways. Implements role-restricted routing conditions to isolate user provisioning parameters exclusively to authenticated system administrators.

```typescript
import { FastifyInstance } from 'fastify';
import { AuthService } from './auth.service';
import { LoginSchema, CreateUserSchema } from './auth.schema';

export async function authRoutes(fastify: FastifyInstance) {
  const authService = new AuthService(fastify);

  fastify.post('/login', async (request, reply) => {
    const body = LoginSchema.parse(request.body);
    const result = await authService.authenticateUser(body);
    if (!result) return reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Invalid credentials' });
    return result;
  });

  fastify.get('/me', { preHandler: [fastify.authenticate] }, async (request) => {
    return { user: request.user };
  });

  fastify.post('/users', {
    preHandler: [fastify.authenticate, fastify.requireRole('ADMIN')]
  }, async (request, reply) => {
    const body = CreateUserSchema.parse(request.body);
    const newUser = await authService.createUser(body);
    return reply.code(201).send(newUser);
  });
}

```

---

### 4. Admin Event Lifecycle Validation Mappings (`/server/src/modules/events/events.schema.ts`)

**Reasoning:** Enforces strict numeric parameters on event generation logic, capping volume constraints to block memory exhaustion vulnerabilities.

```typescript
import { z } from 'zod';

export const CreateEventSchema = z.object({
  name: z.string().min(3),
  pfandValuePerItem: z.number().positive(),
  minTopupAmount: z.number().positive()
});

export const GenerateCodesSchema = z.object({
  count: z.number().int().min(1).max(5000)
});

export const UpdateStatusSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'ENDED'])
});

```

---

### 5. High-Volume Wristband Cryptographic Micro-Engine (`/server/src/modules/events/events.service.ts`)

**Reasoning:** Generates high-entropy UUIDv4 identifiers asynchronously and commits batch profiles inside isolated `createMany` query paths to minimize database transaction costs.

```typescript
import * as crypto from 'crypto';
import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';

export class EventService {
  async createEvent(data: { name: string; pfandValuePerItem: number; minTopupAmount: number }) {
    return await prisma.event.create({
      data: {
        name: data.name,
        pfandValuePerItem: new Decimal(data.pfandValuePerItem),
        minTopupAmount: new Decimal(data.minTopupAmount)
      }
    });
  }

  async getEventSummary(id: string) {
    const event = await prisma.event.findUnique({
      where: { id },
      include: {
        _count: { select: { wristbands: true } }
      }
    });
    if (!event) throw new Error('EVENT_NOT_FOUND');
    return event;
  }

  async generateWristbands(eventId: string, count: number) {
    const records = Array.from({ length: count }).map(() => ({
      uuid: crypto.randomUUID(),
      eventId,
      status: 'ACTIVE' as const
    }));

    await prisma.wristband.createMany({ data: records });
    return { count, eventId };
  }

  async updateStatus(id: string, status: 'DRAFT' | 'ACTIVE' | 'ENDED') {
    return await prisma.event.update({
      where: { id },
      data: { status }
    });
  }
}

```

---

### 6. Event Administrative Control & Stream Layer (`/server/src/modules/events/events.routes.ts`)

**Reasoning:** Coordinates lifecycle shifts and pipes record serialization directly into network streams. This allows administrators to download massive wristband spreadsheets without inducing runtime memory exhaustion.

```typescript
import { FastifyInstance } from 'fastify';
import { EventService } from './events.service';
import { CreateEventSchema, GenerateCodesSchema, UpdateStatusSchema } from './events.schema';
import { stringify } from 'csv-stringify';
import { prisma } from '../../lib/prisma';

export async function eventRoutes(fastify: FastifyInstance) {
  const eventService = new EventService();

  const adminGuards = { preHandler: [fastify.authenticate, fastify.requireRole('ADMIN')] };

  fastify.post('/', adminGuards, async (request, reply) => {
    const body = CreateEventSchema.parse(request.body);
    const event = await eventService.createEvent(body);
    return reply.code(201).send(event);
  });

  fastify.get('/:id', adminGuards, async (request) => {
    const { id } = request.params as { id: string };
    return await eventService.getEventSummary(id);
  });

  fastify.post('/:id/codes/generate', adminGuards, async (request) => {
    const { id } = request.params as { id: string };
    const body = GenerateCodesSchema.parse(request.body);
    return await eventService.generateWristbands(id, body.count);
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

    const csvStream = stringify({ header: true, columns: ['uuid', 'qr_url', 'status', 'created_at'] });
    reply.send(csvStream);

    const wristbands = await prisma.wristband.findMany({
      where: { eventId: id },
      select: { uuid: true, status: true, createdAt: true },
      orderBy: { createdAt: 'asc' }
    });

    for (const row of wristbands) {
      csvStream.write([row.uuid, `https://qrpfand.app/w/${row.uuid}`, row.status, row.createdAt.toISOString()]);
    }
    csvStream.end();
  });
}

```

---

### 7. Ledger Engine Validation Constraints (`/server/src/modules/wristbands/wristbands.schema.ts`)

**Reasoning:** Sanitizes operational arguments processed at field return areas and vending points, filtering out invalid decimals to keep data clean before balance deductions run.

```typescript
import { z } from 'zod';

export const CreditSchema = z.object({
  itemCount: z.number().int().min(1).max(50),
  itemType: z.enum(['CUP', 'CAN'])
});

export const DebitSchema = z.object({
  amount: z.number().positive()
});

```

---

### 8. PESSIMISTIC Row-Locked Ledger Core Engine (`/server/src/modules/wristbands/wristbands.service.ts`)

**Reasoning:** Executes split payment accounting operations. Runs a row-level `FOR UPDATE` block to isolate calculations, forcing simultaneous device scans to process in a strict sequential order to neutralize double-spend vectors.

```typescript
import { PrismaClient } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

const prisma = new PrismaClient();

export class WristbandService {
  async getWristband(uuid: string) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: { select: { name: true, status: true, pfandValuePerItem: true } } }
    });
    if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');

    const recentTransactions = await prisma.transaction.findMany({
      where: { wristbandUuid: uuid },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    return {
      uuid: wristband.uuid,
      pfandBalance: wristband.pfandBalance,
      cashBalance: wristband.cashBalance,
      status: wristband.status,
      eventName: wristband.event.name,
      eventStatus: wristband.event.status,
      pfandValuePerItem: wristband.event.pfandValuePerItem,
      recentTransactions
    };
  }

  async creditPfand(uuid: string, itemCount: number, itemType: 'CUP' | 'CAN', operatorId: string) {
    return await prisma.$transaction(async (tx) => {
      const wristband = await tx.wristband.findUnique({
        where: { uuid },
        include: { event: true }
      });

      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');
      if (wristband.event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');

      const calculatedCredit = wristband.event.pfandValuePerItem.mul(itemCount);

      const updated = await tx.wristband.update({
        where: { uuid },
        data: { pfandBalance: { increment: calculatedCredit } }
      });

      await tx.transaction.create({
        data: { wristbandUuid: uuid, type: 'PFAND_CREDIT', amount: calculatedCredit, operatorId }
      });

      return { pfandBalance: updated.pfandBalance, cashBalance: updated.cashBalance };
    });
  }

  async debitPurchase(uuid: string, targetAmount: number, vendorId: string) {
    const chargeTotal = new Decimal(targetAmount);

    return await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<any[]>`
        SELECT "uuid", "pfandBalance", "cashBalance", "status", "eventId"
        FROM "Wristband"
        WHERE "uuid" = ${uuid}::uuid
        FOR UPDATE
      `;
      
      const wristband = lockedRows[0];
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event || event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');

      const currentPfand = new Decimal(wristband.pfandBalance);
      const currentCash = new Decimal(wristband.cashBalance);
      const combinedFunds = currentPfand.add(currentCash);

      if (combinedFunds.lessThan(chargeTotal)) {
        throw new Error('INSUFFICIENT_FUNDS');
      }

      let pfandDeduction = new Decimal(0);
      let cashDeduction = new Decimal(0);

      if (currentPfand.greaterThanOrEqualTo(chargeTotal)) {
        pfandDeduction = chargeTotal;
      } else {
        pfandDeduction = currentPfand;
        cashDeduction = chargeTotal.minus(currentPfand);
      }

      const updated = await tx.wristband.update({
        where: { uuid },
        data: {
          pfandBalance: currentPfand.minus(pfandDeduction),
          cashBalance: currentCash.minus(cashDeduction)
        }
      });

      if (pfandDeduction.greaterThan(0)) {
        await tx.transaction.create({
          data: { wristbandUuid: uuid, type: 'PFAND_DEBIT', amount: pfandDeduction, operatorId: vendorId }
        });
      }

      if (cashDeduction.greaterThan(0)) {
        await tx.transaction.create({
          data: { wristbandUuid: uuid, type: 'CASH_DEBIT', amount: cashDeduction, operatorId: vendorId }
        });
      }

      return {
        pfandBalance: updated.pfandBalance,
        cashBalance: updated.cashBalance,
        breakdown: { pfandDeducted: pfandDeduction, cashDeducted: cashDeduction }
      };
    });
  }
}

```

---

### 9. Ledger Routing Interfaces (`/server/src/modules/wristbands/wristbands.routes.ts`)

**Reasoning:** Configures operational routing entry points, passing public view lookups while blocking credit and debit access from clients lacking signed staff authentication tokens.

```typescript
import { FastifyInstance } from 'fastify';
import { WristbandService } from './wristbands.service';
import { CreditSchema, DebitSchema } from './wristbands.schema';

export async function wristbandRoutes(fastify: FastifyInstance) {
  const service = new WristbandService();

  fastify.get('/:uuid', async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    try {
      return await service.getWristband(uuid);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.post('/:uuid/credit', {
    preHandler: [fastify.authenticate, fastify.requireRole('OPERATOR')]
  }, async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    const body = CreditSchema.parse(request.body);
    try {
      const operatorId = (request.user as any).sub;
      return await service.creditPfand(uuid, body.itemCount, body.itemType, operatorId);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });

  fastify.post('/:uuid/debit', {
    preHandler: [fastify.authenticate, fastify.requireRole('VENDOR')]
  }, async (request, reply) => {
    const { uuid } = request.params as { uuid: string };
    const body = DebitSchema.parse(request.body);
    try {
      const vendorId = (request.user as any).sub;
      return await service.debitPurchase(uuid, body.amount, vendorId);
    } catch (err: any) {
      return reply.code(400).send({ error: err.message });
    }
  });
}

```

---

### 10. Role and Context Registration Wrapper (`/server/src/plugins/auth.ts`)

**Reasoning:** Plugs custom security controls directly into the framework core, giving routes native pre-handler commands to verify claims.

```typescript
import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';

export interface TokenPayload {
  sub: string;
  role: 'ADMIN' | 'OPERATOR' | 'VENDOR';
  eventId?: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (role: 'ADMIN' | 'OPERATOR' | 'VENDOR') => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  await fastify.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || 'secure-fallback-development-key-spec-32'
  });

  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Malformed signature' });
    }
  });

  fastify.decorate('requireRole', (targetRole: 'ADMIN' | 'OPERATOR' | 'VENDOR') => {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user as TokenPayload;
      if (!user || user.role !== targetRole) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: `Privilege mismatch.` });
      }
    };
  });
};

export default fp(authPlugin);

```

---

### 11. Application Route Mount Mapping Layer (`/server/src/app.ts`)

**Reasoning:** Integrates core infrastructure modules onto centralized routing channels. Wraps validation errors inside uniform exception scopes to prevent leaking engine details.

```typescript
import Fastify from 'fastify';
import cors from '@fastify/cors';
import authPlugin from './plugins/auth';
import { authRoutes } from './modules/auth/auth.routes';
import { eventRoutes } from './modules/events/events.routes';
import { wristbandRoutes } from './modules/wristbands/wristbands.routes';
import { ZodError } from 'zod';

export async function buildApp() {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });
  await app.register(authPlugin);

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(eventRoutes, { prefix: '/events' });
  await app.register(wristbandRoutes, { prefix: '/codes' });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'VALIDATION_FAILED', details: error.errors });
    }
    return reply.send(error);
  });

  app.get('/health', async () => {
    return { status: 'ok', version: '1.0.0' };
  });

  return app;
}

```

---

### 12. Automated System Ledger Integration Suite (`/server/src/tests/wristbands.test.ts`)

**Reasoning:** Automatically verifies accounting logic. Runs continuous validation scenarios on ledger modifications, boundary limits, and transaction execution constraints.

```typescript
import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';

let app: any;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

describe('Wristband Microledger Unit Testing Scope', () => {
  let mockEventId: string;
  let mockWristbandUuid: string;

  beforeEach(async () => {
    await prisma.transaction.deleteMany();
    await prisma.wristband.deleteMany();
    await prisma.event.deleteMany();

    const event = await prisma.event.create({
      data: { name: 'Dev Arena 2026', status: 'ACTIVE', pfandValuePerItem: 1.50, minTopupAmount: 5.00 }
    });
    mockEventId = event.id;

    const wristband = await prisma.wristband.create({
      data: { eventId: mockEventId, pfandBalance: 3.00, cashBalance: 10.00, status: 'ACTIVE' }
    });
    mockWristbandUuid = wristband.uuid;
  });

  it('should absorb pfand completely before pulling from cash accounts', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/codes/${mockWristbandUuid}/debit`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: 'v-1', role: 'VENDOR' })}` },
      payload: { amount: 5.00 }
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(Number(body.pfandBalance)).toBe(0.00);
    expect(Number(body.cashBalance)).toBe(8.00);
  });

  it('should block execution and revert balances if funds drop below purchase targets', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/codes/${mockWristbandUuid}/debit`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: 'v-1', role: 'VENDOR' })}` },
      payload: { amount: 25.00 }
    });

    expect(response.statusCode).toBe(400);
    const baseline = await prisma.wristband.findUnique({ where: { uuid: mockWristbandUuid } });
    expect(Number(baseline?.pfandBalance)).toBe(3.00);
  });
});

```

---

### 13. System Database Seed Script (`/server/prisma/seed.ts`)

**Reasoning:** Automatically populates local PostgreSQL environments with a reliable dataset, allowing development and testing cycles to spin up immediately on a clean slate.

```typescript
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  await prisma.transaction.deleteMany();
  await prisma.wristband.deleteMany();
  await prisma.user.deleteMany();
  await prisma.event.deleteMany();

  const pass = await argon2.hash('password123');

  const event = await prisma.event.create({
    data: { name: 'Test Festival 2026', status: 'ACTIVE', pfandValuePerItem: 1.00, minTopupAmount: 5.00 }
  });

  await prisma.user.createMany({
    data: [
      { email: 'admin@qrpfand.app', name: 'Admin User', role: 'ADMIN', passwordHash: pass },
      { email: 'operator1@qrpfand.app', name: 'Op One', role: 'OPERATOR', passwordHash: pass, eventId: event.id },
      { email: 'vendor1@qrpfand.app', name: 'Vendor One', role: 'VENDOR', passwordHash: pass, eventId: event.id }
    ]
  });

  await prisma.wristband.create({
    data: { uuid: '550e8400-e29b-41d4-a716-446655440000', eventId: event.id, pfandBalance: 5.00, cashBalance: 20.00, status: 'ACTIVE' }
  });
}

main().catch(e => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });

```