### 1. Multi-Package Workspace Manifest (`pnpm-workspace.yaml`)

**Reasoning:** Establishes the monorepo root structure, enabling `pnpm` to treat `/server` and `/client` as independent sub-packages while sharing a centralized dependency pool and single root installation command.

```yaml
packages:
  - 'server'
  - 'client'

```

---

### 2. Monorepo Orchestration Control File (`/package.json`)

**Reasoning:** Configures centralized scripts to manage cross-workspace actions simultaneously. The `npm-run-all` dependency (`run-p`) handles streaming standard output feeds concurrently during multi-process execution.

```json
{
  "name": "qr-pfand-monorepo",
  "private": true,
  "engines": {
    "node": ">=20.0.0",
    "pnpm": ">=8.0.0"
  },
  "scripts": {
    "db:up": "docker-compose up -d",
    "db:studio": "pnpm --filter server exec prisma studio",
    "db:migrate": "pnpm --filter server exec prisma migrate dev",
    "dev:server": "pnpm --filter server dev",
    "dev:client": "pnpm --filter client dev",
    "dev": "pnpm db:up && run-p dev:server dev:client"
  },
  "devDependencies": {
    "npm-run-all": "^4.1.5"
  }
}

```

---

### 3. Container Configuration Manifest (`/docker-compose.yml`)

**Reasoning:** Provisions an isolated local instance of PostgreSQL matching the target production environment. Utilizing named volumes ensures testing and seed data persists cleanly through lifecycle disruptions.

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: qr-pfand-postgres
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: qr_pfand_dev
      POSTGRES_USER: qr_admin
      POSTGRES_PASSWORD: secure_dev_password
    volumes:
      - pgdata:/var/lib/postgresql/data

volumes:
  pgdata:

```

---

### 4. Explicit Decimal Precision Database Layer Layout (`/server/prisma/schema.prisma`)

**Reasoning:** Configures data mapping and relationship keys. Explicitly assigning `@db.Decimal(10, 2)` guards against the data corruption risks and systemic rounding errors associated with floating-point calculations.

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum Role {
  ADMIN
  OPERATOR
  VENDOR
}

enum EventStatus {
  DRAFT
  ACTIVE
  ENDED
}

enum WristbandStatus {
  ACTIVE
  DEACTIVATED
  REFUND_REQUESTED
  REFUND_PAID
}

enum TransactionType {
  PFAND_CREDIT
  CASH_DEBIT
  PFAND_DEBIT
  TOPUP
  REFUND_PAYOUT
}

model User {
  id           String        @id @default(uuid()) @db.Uuid
  email        String        @unique
  passwordHash String
  role         Role
  name         String
  eventId      String?       @db.Uuid
  event        Event?        @relation(fields: [eventId], references: [id])
  transactions Transaction[]
  createdAt    DateTime      @default(now())
}

model Event {
  id                String      @id @default(uuid()) @db.Uuid
  name              String
  status            EventStatus @default(DRAFT)
  pfandValuePerItem Decimal     @default(1.00) @db.Decimal(10, 2)
  minTopupAmount    Decimal     @default(5.00) @db.Decimal(10, 2)
  stripeConfig      Json        @default("{}")
  users             User[]
  wristbands        Wristband[]
  createdAt         DateTime    @default(now())
  updatedAt         DateTime    @updatedAt
}

model Wristband {
  uuid         String          @id @default(uuid()) @db.Uuid
  eventId      String          @db.Uuid
  event        Event           @relation(fields: [eventId], references: [id])
  pfandBalance Decimal         @default(0.00) @db.Decimal(10, 2)
  cashBalance  Decimal         @default(0.00) @db.Decimal(10, 2)
  email        String?
  refundName   String?
  refundIban   String?
  refundBic    String?
  status       WristbandStatus @default(ACTIVE)
  transactions Transaction[]
  createdAt    DateTime        @default(now())
  updatedAt    DateTime        @updatedAt
}

model Transaction {
  id                    String          @id @default(uuid()) @db.Uuid
  wristbandUuid         String          @db.Uuid
  wristband             Wristband       @relation(fields: [wristbandUuid], references: [uuid])
  type                  TransactionType
  amount                Decimal         @db.Decimal(10, 2)
  operatorId            String?         @db.Uuid
  operator              User?           @relation(fields: [operatorId], references: [id])
  stripePaymentIntentId String?
  createdAt             DateTime        @default(now())
}

```

---

### 5. Application Lifecycle Factory (`/server/src/app.ts`)

**Reasoning:** Separates routing and parameter parsing middleware implementation configurations from active execution port listeners, enabling immediate programmatic server instantiation execution inside automated unit integration test contexts.

```typescript
import Fastify from 'fastify';
import cors from '@fastify/cors';

export async function buildApp() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: true
  });

  app.get('/health', async () => {
    return { status: 'ok', version: '0.1.0' };
  });

  return app;
}

```

---

### 6. Process Bootstrap Orchestrator (`/server/src/index.ts`)

**Reasoning:** Handles parsing of systemic configurations and binds the running Fastify factory output layout instance to standard processing ports during initial machine cold starts.

```typescript
import { buildApp } from './app';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

async function start() {
  const app = await buildApp();
  try {
    await app.listen({ port: PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();

```

---

### 7. Database Client Access Singleton (`/server/src/lib/prisma.ts`)

**Reasoning:** Encapsulates the execution connection pool instance behind a globally preserved singleton layout, preventing application micro-threads from spawning extraneous TCP pathways to PostgreSQL during server restarts in active development sessions.

```typescript
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['query', 'error', 'warn'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

```

---

### 8. Structural Client Router Foundation (`/client/src/App.tsx`)

**Reasoning:** Standardizes the public navigation mappings across distinct business requirements, parsing out explicit UUID path parameters directly from hardware QR scans.

```typescript
import { BrowserRouter, Routes, Route, useParams } from 'react-router-dom';

const CustomerPortalPlaceholder = () => {
  const { uuid } = useParams<{ uuid: string }>();
  return <div style={{ padding: 20 }}><h1>Customer Portal</h1><p>Wristband: {uuid}</p></div>;
};

const OperatorScannerPlaceholder = () => <div style={{ padding: 20 }}><h1>Operator Terminal</h1></div>;
const LoginPlaceholder = () => <div style={{ padding: 20 }}><h1>Staff Login</h1></div>;
const AdminPanelPlaceholder = () => <div style={{ padding: 20 }}><h1>System Administration Panel</h1></div>;

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/w/:uuid" element={<CustomerPortalPlaceholder />} />
        <Route path="/operator" element={<OperatorScannerPlaceholder />} />
        <Route path="/login" element={<LoginPlaceholder />} />
        <Route path="/admin" element={<AdminPanelPlaceholder />} />
        <Route path="*" element={<div style={{ padding: 20 }}><h1>404 - Destination Not Found</h1></div>} />
      </Routes>
    </BrowserRouter>
  );
}

```