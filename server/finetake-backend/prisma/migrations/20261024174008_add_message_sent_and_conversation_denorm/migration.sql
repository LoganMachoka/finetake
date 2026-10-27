/*
  Warnings:

  - You are about to alter the column `bio` on the `User` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(500)`.
  - You are about to alter the column `location` on the `User` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(120)`.
  - You are about to alter the column `title` on the `conversations` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(120)`.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationEventType" ADD VALUE 'MESSAGE_SENT';
ALTER TYPE "NotificationEventType" ADD VALUE 'CONVERSATION_CREATED';
ALTER TYPE "NotificationEventType" ADD VALUE 'CREATED';
ALTER TYPE "NotificationEventType" ADD VALUE 'UPDATED';
ALTER TYPE "NotificationEventType" ADD VALUE 'DELETED';
ALTER TYPE "NotificationEventType" ADD VALUE 'FOLLOWED';
ALTER TYPE "NotificationEventType" ADD VALUE 'PROFILE_VIEWED';

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "bio" SET DATA TYPE VARCHAR(500),
ALTER COLUMN "location" SET DATA TYPE VARCHAR(120);

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "lastMessageAt" TIMESTAMP(3),
ADD COLUMN     "lastMessageId" UUID,
ALTER COLUMN "title" SET DATA TYPE VARCHAR(120);

-- CreateIndex
CREATE INDEX "conversation_messages_conversationId_senderId_createdAt_idx" ON "conversation_messages"("conversationId", "senderId", "createdAt");

-- CreateIndex
CREATE INDEX "conversation_messages_conversationId_isDeleted_createdAt_id_idx" ON "conversation_messages"("conversationId", "isDeleted", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "conversation_participants_userId_lastReadAt_idx" ON "conversation_participants"("userId", "lastReadAt");

-- CreateIndex
CREATE INDEX "conversations_lastMessageAt_idx" ON "conversations"("lastMessageAt" DESC);
