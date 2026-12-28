-- Paystack sandbox ONLY. No real balance changes, wallet posting or transfers.
CREATE TABLE "PaystackSandboxIntent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amountNaira" INTEGER NOT NULL,
    "amountKobo" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'created',
    "providerStatus" TEXT,
    "checkoutUrl" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaystackSandboxIntent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaystackSandboxIntent_amountNaira_check" CHECK ("amountNaira" >= 1000 AND "amountNaira" <= 50000),
    CONSTRAINT "PaystackSandboxIntent_amountKobo_check" CHECK ("amountKobo" = "amountNaira" * 100)
);
CREATE UNIQUE INDEX "PaystackSandboxIntent_reference_key" ON "PaystackSandboxIntent"("reference");
CREATE INDEX "PaystackSandboxIntent_userId_createdAt_idx" ON "PaystackSandboxIntent"("userId", "createdAt");
CREATE INDEX "PaystackSandboxIntent_status_createdAt_idx" ON "PaystackSandboxIntent"("status", "createdAt");
ALTER TABLE "PaystackSandboxIntent" ADD CONSTRAINT "PaystackSandboxIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
