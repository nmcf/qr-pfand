-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'OPERATOR', 'VENDOR');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "WristbandStatus" AS ENUM ('ACTIVE', 'REFUND_REQUESTED', 'REFUND_PAID');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('PFAND_CREDIT', 'CASH_DEBIT', 'PFAND_DEBIT', 'TOPUP', 'REFUND_PAYOUT');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "eventId" UUID,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "pfandValuePerItem" DECIMAL(65,30) NOT NULL,
    "minTopupAmount" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wristband" (
    "uuid" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "pfandBalance" DECIMAL(65,30) NOT NULL DEFAULT 0.00,
    "cashBalance" DECIMAL(65,30) NOT NULL DEFAULT 0.00,
    "status" "WristbandStatus" NOT NULL DEFAULT 'ACTIVE',
    "email" TEXT,
    "refundName" TEXT,
    "refundIban" TEXT,
    "refundBic" TEXT,

    CONSTRAINT "Wristband_pkey" PRIMARY KEY ("uuid")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "wristbandUuid" UUID NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "operatorId" UUID,
    "stripePaymentIntentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- AddForeignKey
ALTER TABLE "Wristband" ADD CONSTRAINT "Wristband_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_wristbandUuid_fkey" FOREIGN KEY ("wristbandUuid") REFERENCES "Wristband"("uuid") ON DELETE RESTRICT ON UPDATE CASCADE;
