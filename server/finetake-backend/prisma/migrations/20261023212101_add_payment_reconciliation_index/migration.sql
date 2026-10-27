-- CreateIndex
CREATE INDEX "Payment_status_lastQueriedAt_expiresAt_idx" ON "Payment"("status", "lastQueriedAt", "expiresAt");
