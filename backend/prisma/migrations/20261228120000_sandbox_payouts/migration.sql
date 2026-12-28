CREATE TABLE "SandboxPayout" (
 "reference" TEXT PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "amount" INTEGER NOT NULL CHECK ("amount" BETWEEN 100 AND 50000),
 "fee" INTEGER NOT NULL CHECK ("fee" >= 0),
 "bankCode" TEXT NOT NULL, "lastFour" TEXT NOT NULL, "recipient" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','success','failed','reversed','review')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "SandboxPayout_userId_createdAt_idx" ON "SandboxPayout"("userId","createdAt");
CREATE INDEX "SandboxPayout_status_createdAt_idx" ON "SandboxPayout"("status","createdAt");
ALTER TABLE "SandboxPayout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaystackSandboxIntent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaystackWebhookEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WalletSecurity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Wallet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WalletEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WalletHold" ENABLE ROW LEVEL SECURITY;
