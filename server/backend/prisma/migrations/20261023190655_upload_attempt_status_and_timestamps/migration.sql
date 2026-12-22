-- CreateEnum
CREATE TYPE "MediaUploadAttemptStatus" AS ENUM ('PENDING', 'UPLOADING', 'UPLOADED', 'VERIFIED', 'FAILED', 'ABANDONED');

-- AlterEnum
ALTER TYPE "OutboxStatus" ADD VALUE 'DELIVERED';

-- CreateTable
CREATE TABLE "MediaUploadAttempt" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageProvider" VARCHAR(32) NOT NULL DEFAULT 'CLOUDINARY',
    "resourceType" VARCHAR(20) NOT NULL DEFAULT 'image',
    "deliveryType" VARCHAR(20) NOT NULL DEFAULT 'upload',
    "mime" VARCHAR(127) NOT NULL,
    "bytes" INTEGER,
    "status" "MediaUploadAttemptStatus" NOT NULL DEFAULT 'PENDING',
    "assetId" UUID,
    "error" VARCHAR(500),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaUploadAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaUploadAttempt_storageKey_key" ON "MediaUploadAttempt"("storageKey");

-- CreateIndex
CREATE INDEX "MediaUploadAttempt_ownerId_createdAt_idx" ON "MediaUploadAttempt"("ownerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "MediaUploadAttempt_status_availableAt_idx" ON "MediaUploadAttempt"("status", "availableAt");

-- CreateIndex
CREATE INDEX "MediaUploadAttempt_status_updatedAt_idx" ON "MediaUploadAttempt"("status", "updatedAt");
