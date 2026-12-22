/*
  Warnings:

  - You are about to alter the column `entityId` on the `AuditLog` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(128)`.
  - You are about to alter the column `ip` on the `AuditLog` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(45)`.
  - You are about to alter the column `mime` on the `MediaAsset` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(127)`.
  - You are about to alter the column `deliveryType` on the `MediaAsset` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(20)`.
  - You are about to alter the column `resourceType` on the `MediaAsset` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(20)`.
  - You are about to alter the column `storageProvider` on the `MediaAsset` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(32)`.
  - You are about to alter the column `type` on the `Notification` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(80)`.
  - You are about to alter the column `entityId` on the `Notification` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(128)`.
  - You are about to alter the column `phone` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(20)`.
  - You are about to alter the column `merchantRequestId` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(128)`.
  - You are about to alter the column `checkoutRequestId` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(128)`.
  - You are about to alter the column `mpesaReceipt` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(64)`.
  - You are about to alter the column `resultDesc` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(500)`.
  - You are about to alter the column `idempotencyKey` on the `Payment` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(128)`.

*/
-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_photoId_fkey";

-- DropIndex
DROP INDEX "LedgerEntry_beneficiary_idx";

-- DropIndex
DROP INDEX "MediaAsset_kind_createdAt_idx";

-- DropIndex
DROP INDEX "Notification_userId_seen_idx";

-- DropIndex
DROP INDEX "Photo_galleryId_status_sortOrder_idx";

-- DropIndex
DROP INDEX "Post_likeCount_createdAt_idx";

-- DropIndex
DROP INDEX "Story_createdAt_idx";

-- AlterTable
ALTER TABLE "AuditLog" ALTER COLUMN "entityId" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "ip" SET DATA TYPE VARCHAR(45);

-- AlterTable
ALTER TABLE "MediaAsset" ALTER COLUMN "mime" SET DATA TYPE VARCHAR(127),
ALTER COLUMN "deliveryType" SET DATA TYPE VARCHAR(20),
ALTER COLUMN "resourceType" SET DATA TYPE VARCHAR(20),
ALTER COLUMN "storageProvider" SET DATA TYPE VARCHAR(32);

-- AlterTable
ALTER TABLE "Notification" ALTER COLUMN "type" SET DATA TYPE VARCHAR(80),
ALTER COLUMN "entityId" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "actorIds" SET DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Payment" ALTER COLUMN "phone" SET DATA TYPE VARCHAR(20),
ALTER COLUMN "merchantRequestId" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "checkoutRequestId" SET DATA TYPE VARCHAR(128),
ALTER COLUMN "mpesaReceipt" SET DATA TYPE VARCHAR(64),
ALTER COLUMN "resultDesc" SET DATA TYPE VARCHAR(500),
ALTER COLUMN "idempotencyKey" SET DATA TYPE VARCHAR(128);

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "Comment_postId_deletedAt_createdAt_idx" ON "Comment"("postId", "deletedAt", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Comment_authorId_idx" ON "Comment"("authorId");

-- CreateIndex
CREATE INDEX "Follow_followerId_createdAt_idx" ON "Follow"("followerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Gallery_isPublished_createdAt_idx" ON "Gallery"("isPublished", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LedgerEntry_beneficiary_createdAt_idx" ON "LedgerEntry"("beneficiary", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Like_userId_createdAt_idx" ON "Like"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "MediaAsset_kind_createdAt_idx" ON "MediaAsset"("kind", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_userId_seen_createdAt_idx" ON "Notification"("userId", "seen", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Payment_merchantRequestId_idx" ON "Payment"("merchantRequestId");

-- CreateIndex
CREATE INDEX "Photo_galleryId_status_sortOrder_id_idx" ON "Photo"("galleryId", "status", "sortOrder", "id");

-- CreateIndex
CREATE INDEX "PhotoPurchase_photoId_idx" ON "PhotoPurchase"("photoId");

-- CreateIndex
CREATE INDEX "PhotoPurchase_userId_createdAt_idx" ON "PhotoPurchase"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Post_galleryId_idx" ON "Post"("galleryId");

-- CreateIndex
CREATE INDEX "Post_deletedAt_createdAt_id_idx" ON "Post"("deletedAt", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "Post_authorId_deletedAt_createdAt_idx" ON "Post"("authorId", "deletedAt", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PostMedia_assetId_idx" ON "PostMedia"("assetId");

-- CreateIndex
CREATE INDEX "PostMedia_postId_position_idx" ON "PostMedia"("postId", "position");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE INDEX "Save_postId_idx" ON "Save"("postId");

-- CreateIndex
CREATE INDEX "Story_deletedAt_expiresAt_idx" ON "Story"("deletedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "StoryView_storyId_viewedAt_idx" ON "StoryView"("storyId", "viewedAt" DESC);

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
