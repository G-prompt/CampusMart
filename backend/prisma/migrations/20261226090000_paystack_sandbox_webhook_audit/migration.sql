-- Only signed sandbox webhook audit records. No modification to Wallet or WalletEntry.
CREATE TABLE "PaystackWebhookEvent" (
  "id" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "reference" TEXT,
  "userId" TEXT,
  "providerTransactionId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'received',
  "detail" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaystackWebhookEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaystackWebhookEvent_payloadHash_key" ON "PaystackWebhookEvent"("payloadHash");
CREATE INDEX "PaystackWebhookEvent_reference_receivedAt_idx" ON "PaystackWebhookEvent"("reference", "receivedAt");
CREATE INDEX "PaystackWebhookEvent_status_receivedAt_idx" ON "PaystackWebhookEvent"("status", "receivedAt");
CREATE INDEX "PaystackWebhookEvent_userId_receivedAt_idx" ON "PaystackWebhookEvent"("userId", "receivedAt");
ALTER TABLE "PaystackWebhookEvent" ADD CONSTRAINT "PaystackWebhookEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
