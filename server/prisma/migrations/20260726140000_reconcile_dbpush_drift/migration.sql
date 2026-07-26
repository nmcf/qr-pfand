-- Reconcile schema objects that were historically applied via `prisma db push`
-- but never captured in a migration, so a fresh `prisma migrate deploy` (e.g. in
-- CI) produced a database missing them (Event feature flags and Transaction.eventId).
--
-- Written idempotently so it is a clean no-op on databases that already have
-- these objects from the earlier db push (local dev), and creates them on a
-- fresh database (CI / new deploys).

ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "featuresPaymentsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "featuresTopUpEnabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "eventId" UUID NOT NULL;

CREATE INDEX IF NOT EXISTS "Transaction_eventId_idx" ON "Transaction"("eventId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Transaction_eventId_fkey') THEN
    ALTER TABLE "Transaction"
      ADD CONSTRAINT "Transaction_eventId_fkey"
      FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
