-- Timestamps for the remaining models. `createdAt` keeps a DB default (matches
-- @default(now())). `updatedAt` (@updatedAt, managed by Prisma at write time) is
-- added WITH a default so existing rows backfill, then the default is dropped so
-- the column matches the Prisma schema and produces no drift.

-- User
ALTER TABLE "User" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Event
ALTER TABLE "Event" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Event" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Event" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- VendorEvent
ALTER TABLE "VendorEvent" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "VendorEvent" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "VendorEvent" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Wristband
ALTER TABLE "Wristband" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Wristband" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Wristband" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Indexes for hot query paths: Wristband filtered by event in admin/stats
-- queries, and a wristband's transactions read newest-first in the portal/ledger.
CREATE INDEX "Wristband_eventId_idx" ON "Wristband"("eventId");
CREATE INDEX "Transaction_wristbandUuid_createdAt_idx" ON "Transaction"("wristbandUuid", "createdAt");

-- Enforce a real foreign key on the operator reference. Clear any orphaned ids
-- first (e.g. transactions whose operator user was later deleted) so the
-- constraint can be added, and SET NULL on future operator deletions.
UPDATE "Transaction" SET "operatorId" = NULL
WHERE "operatorId" IS NOT NULL
  AND "operatorId" NOT IN (SELECT "id" FROM "User");

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_operatorId_fkey"
  FOREIGN KEY ("operatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
