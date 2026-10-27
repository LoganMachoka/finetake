-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('POST_LIKED', 'POST_COMMENTED', 'POST_SAVED', 'USER_FOLLOWED');

-- CreateTable
CREATE TABLE "NotificationOutbox" (
    "id" UUID NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotificationOutbox_processedAt_createdAt_idx" ON "NotificationOutbox"("processedAt", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_eventType_processedAt_idx" ON "NotificationOutbox"("eventType", "processedAt");
