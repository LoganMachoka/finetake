-- CreateEnum
CREATE TYPE "PhotographyServiceStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'ACCEPTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BookingPaymentType" AS ENUM ('DEPOSIT', 'FULL_PAYMENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentPurpose" ADD VALUE 'BOOKING_DEPOSIT';
ALTER TYPE "PaymentPurpose" ADD VALUE 'BOOKING_FULL_PAYMENT';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "bookingId" UUID;

-- CreateTable
CREATE TABLE "PhotographyService" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "location" VARCHAR(120),
    "status" "PhotographyServiceStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "PhotographyService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhotographyServicePackage" (
    "id" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(1000),
    "priceKes" INTEGER NOT NULL,
    "depositKes" INTEGER,
    "durationMinutes" INTEGER NOT NULL,
    "maxEditedPhotos" INTEGER NOT NULL DEFAULT 0,
    "includesTravel" BOOLEAN NOT NULL DEFAULT false,
    "deliverables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhotographyServicePackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhotographerAvailabilityRule" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhotographerAvailabilityRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhotographerAvailabilityException" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT false,
    "reason" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhotographerAvailabilityException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(30) NOT NULL,
    "customerId" UUID NOT NULL,
    "photographerId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "packageId" UUID,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "eventTitle" VARCHAR(150) NOT NULL,
    "eventDetails" VARCHAR(2000),
    "location" VARCHAR(200) NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',
    "totalAmountKes" INTEGER NOT NULL,
    "depositKes" INTEGER NOT NULL,
    "amountPaidKes" INTEGER NOT NULL DEFAULT 0,
    "customerNotes" VARCHAR(1000),
    "photographerNotes" VARCHAR(1000),
    "expiresAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingStatusHistory" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "changedById" UUID NOT NULL,
    "fromStatus" "BookingStatus",
    "toStatus" "BookingStatus" NOT NULL,
    "reason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PhotographyService_ownerId_status_createdAt_idx" ON "PhotographyService"("ownerId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PhotographyService_status_category_createdAt_idx" ON "PhotographyService"("status", "category", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PhotographyService_deletedAt_idx" ON "PhotographyService"("deletedAt");

-- CreateIndex
CREATE INDEX "PhotographyServicePackage_serviceId_isActive_idx" ON "PhotographyServicePackage"("serviceId", "isActive");

-- CreateIndex
CREATE INDEX "PhotographerAvailabilityRule_ownerId_isActive_idx" ON "PhotographerAvailabilityRule"("ownerId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "PhotographerAvailabilityRule_ownerId_dayOfWeek_key" ON "PhotographerAvailabilityRule"("ownerId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "PhotographerAvailabilityException_ownerId_startAt_endAt_idx" ON "PhotographerAvailabilityException"("ownerId", "startAt", "endAt");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_reference_key" ON "Booking"("reference");

-- CreateIndex
CREATE INDEX "Booking_customerId_createdAt_idx" ON "Booking"("customerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Booking_photographerId_status_startAt_idx" ON "Booking"("photographerId", "status", "startAt");

-- CreateIndex
CREATE INDEX "Booking_serviceId_idx" ON "Booking"("serviceId");

-- CreateIndex
CREATE INDEX "Booking_status_expiresAt_idx" ON "Booking"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Booking_startAt_endAt_idx" ON "Booking"("startAt", "endAt");

-- CreateIndex
CREATE INDEX "BookingStatusHistory_bookingId_createdAt_idx" ON "BookingStatusHistory"("bookingId", "createdAt");

-- CreateIndex
CREATE INDEX "BookingStatusHistory_changedById_createdAt_idx" ON "BookingStatusHistory"("changedById", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_bookingId_idx" ON "Payment"("bookingId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotographyService" ADD CONSTRAINT "PhotographyService_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotographyServicePackage" ADD CONSTRAINT "PhotographyServicePackage_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "PhotographyService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotographerAvailabilityRule" ADD CONSTRAINT "PhotographerAvailabilityRule_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhotographerAvailabilityException" ADD CONSTRAINT "PhotographerAvailabilityException_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_photographerId_fkey" FOREIGN KEY ("photographerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "PhotographyService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PhotographyServicePackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingStatusHistory" ADD CONSTRAINT "BookingStatusHistory_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingStatusHistory" ADD CONSTRAINT "BookingStatusHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
