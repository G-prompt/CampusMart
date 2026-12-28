-- Sandbox-only records. No wallet credit, payment or disbursement changes.
CREATE TYPE "MonnifyFundingStatus" AS ENUM ('created', 'checkout_ready', 'verified_paid', 'review_required', 'failed');
CREATE TABLE "MonnifyFundingIntent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "paymentReference" TEXT NOT NULL,
    "monnifyReference" TEXT,
    "requestedCredit" INTEGER NOT NULL,
    "estimatedFee" INTEGER NOT NULL,
    "amountToPay" INTEGER NOT NULL,
    "status" "MonnifyFundingStatus" NOT NULL DEFAULT 'created',
    "providerStatus" TEXT,
    "amountPaid" DECIMAL(18,2),
    "settlementAmount" DECIMAL(18,2),
    "checkoutUrl" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MonnifyFundingIntent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MonnifyFundingIntent_requestedCredit_check" CHECK ("requestedCredit" > 0),
    CONSTRAINT "MonnifyFundingIntent_amountToPay_check" CHECK ("amountToPay" >= "requestedCredit"),
    CONSTRAINT "MonnifyFundingIntent_estimatedFee_check" CHECK ("estimatedFee" >= 0)
);
CREATE UNIQUE INDEX "MonnifyFundingIntent_paymentReference_key" ON "MonnifyFundingIntent"("paymentReference");
CREATE UNIQUE INDEX "MonnifyFundingIntent_monnifyReference_key" ON "MonnifyFundingIntent"("monnifyReference");
CREATE INDEX "MonnifyFundingIntent_userId_createdAt_idx" ON "MonnifyFundingIntent"("userId", "createdAt");
CREATE INDEX "MonnifyFundingIntent_status_createdAt_idx" ON "MonnifyFundingIntent"("status", "createdAt");
ALTER TABLE "MonnifyFundingIntent" ADD CONSTRAINT "MonnifyFundingIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
