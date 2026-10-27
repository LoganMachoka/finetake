/*
  Warnings:

  - You are about to drop the column `kind` on the `MediaUploadAttempt` table. All the data in the column will be lost.
  - You are about to drop the column `storageKey` on the `MediaUploadAttempt` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[publicId]` on the table `MediaUploadAttempt` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `publicId` to the `MediaUploadAttempt` table without a default value. This is not possible if the table is not empty.
  - Added the required column `uploadType` to the `MediaUploadAttempt` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MediaUploadAttemptStatus" ADD VALUE 'COMMITTED';
ALTER TYPE "MediaUploadAttemptStatus" ADD VALUE 'CLEANED';

-- DropIndex
DROP INDEX "MediaUploadAttempt_storageKey_key";

-- AlterTable
ALTER TABLE "MediaUploadAttempt" DROP COLUMN "kind",
DROP COLUMN "storageKey",
ADD COLUMN     "cleanedAt" TIMESTAMP(3),
ADD COLUMN     "committedAt" TIMESTAMP(3),
ADD COLUMN     "publicId" TEXT NOT NULL,
ADD COLUMN     "uploadType" "AssetKind" NOT NULL,
ADD COLUMN     "uploadedAt" TIMESTAMP(3),
ALTER COLUMN "mime" DROP NOT NULL;

-- AlterTable
ALTER TABLE "NotificationOutbox" ADD COLUMN     "deliveredAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "MediaUploadAttempt_publicId_key" ON "MediaUploadAttempt"("publicId");
