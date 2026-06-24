-- Add VendorStatus enum, status column on User, and VendorEvent join table
CREATE TYPE "VendorStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING');

ALTER TABLE "User" ADD COLUMN "status" "VendorStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE "VendorEvent" (
    "id" UUID NOT NULL,
    "vendorId" UUID NOT NULL,
    "eventId" UUID NOT NULL,

    CONSTRAINT "VendorEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VendorEvent_vendorId_eventId_key" ON "VendorEvent"("vendorId", "eventId");

ALTER TABLE "VendorEvent" ADD CONSTRAINT "VendorEvent_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VendorEvent" ADD CONSTRAINT "VendorEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
