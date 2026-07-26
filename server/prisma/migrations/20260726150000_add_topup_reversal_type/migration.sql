-- New transaction type recorded when a Stripe top-up is later refunded or
-- charged back and the wristband's cash balance is reconciled down.
-- Idempotent + safe to run standalone (PG12+ allows ADD VALUE outside a used-in tx).
ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'TOPUP_REVERSAL';
