-- Rename stripePaymentIntentId to paymentReference, preserving existing data
ALTER TABLE "Transaction" RENAME COLUMN "stripePaymentIntentId" TO "paymentReference";
