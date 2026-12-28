-- Wallet PIN authentication only; does not create payouts or financial credits.
CREATE TABLE "WalletSecurity" (
    "userId" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "pinSetAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WalletSecurity_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "WalletSecurity" ADD CONSTRAINT "WalletSecurity_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
