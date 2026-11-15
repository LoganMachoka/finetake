-- CreateEnum
CREATE TYPE "CreatorPayoutStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCESS', 'FAILED', 'REVERSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "CreatorPayout" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "status" "CreatorPayoutStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "conversationId" VARCHAR(128),
    "originatorConversationId" VARCHAR(128),
    "mpesaReceipt" VARCHAR(64),
    "resultCode" INTEGER,
    "resultDesc" VARCHAR(500),
    "rawResponse" JSONB,
    "rawResult" JSONB,
    "rawTimeout" JSONB,
    "requestAttempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreatorPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreatorPayoutAllocation" (
    "id" UUID NOT NULL,
    "payoutId" UUID NOT NULL,
    "ledgerEntryId" UUID NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreatorPayoutAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CreatorPayout_conversationId_key" ON "CreatorPayout"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorPayout_originatorConversationId_key" ON "CreatorPayout"("originatorConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorPayout_mpesaReceipt_key" ON "CreatorPayout"("mpesaReceipt");

-- CreateIndex
CREATE INDEX "CreatorPayout_creatorId_status_createdAt_idx" ON "CreatorPayout"("creatorId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "CreatorPayout_status_createdAt_idx" ON "CreatorPayout"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CreatorPayout_status_lastAttemptAt_idx" ON "CreatorPayout"("status", "lastAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorPayout_creatorId_idempotencyKey_key" ON "CreatorPayout"("creatorId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "CreatorPayoutAllocation_ledgerEntryId_idx" ON "CreatorPayoutAllocation"("ledgerEntryId");

-- CreateIndex
CREATE INDEX "CreatorPayoutAllocation_payoutId_idx" ON "CreatorPayoutAllocation"("payoutId");

-- CreateIndex
CREATE UNIQUE INDEX "CreatorPayoutAllocation_payoutId_ledgerEntryId_key" ON "CreatorPayoutAllocation"("payoutId", "ledgerEntryId");

-- AddForeignKey
ALTER TABLE "CreatorPayout" ADD CONSTRAINT "CreatorPayout_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorPayoutAllocation" ADD CONSTRAINT "CreatorPayoutAllocation_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "CreatorPayout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreatorPayoutAllocation" ADD CONSTRAINT "CreatorPayoutAllocation_ledgerEntryId_fkey" FOREIGN KEY ("ledgerEntryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
