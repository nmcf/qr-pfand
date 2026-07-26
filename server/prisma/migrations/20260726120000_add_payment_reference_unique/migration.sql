-- Enforce idempotency of top-ups at the database level: a Stripe payment intent
-- or sandbox intent id can only ever be recorded once. Backstops the in-code
-- FOR UPDATE + findFirst check against duplicate webhook/confirm deliveries.
-- NULLs remain distinct in Postgres, so non-top-up transactions are unaffected.
CREATE UNIQUE INDEX "Transaction_paymentReference_key" ON "Transaction"("paymentReference");
