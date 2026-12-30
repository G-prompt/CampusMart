CREATE TABLE "BuyerOrderMail" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'queued'
);
CREATE UNIQUE INDEX "BuyerOrderMail_orderId_sellerId_event_key" ON "BuyerOrderMail"("orderId","sellerId","event");
CREATE INDEX "BuyerOrderMail_status_nextAt_idx" ON "BuyerOrderMail"("status","nextAt");
