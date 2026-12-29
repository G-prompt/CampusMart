-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "live" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "LiveWallet" (
    "userId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveWallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "LiveEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "orderId" TEXT,
    "vendorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiveEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiveHold" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "WalletHoldStatus" NOT NULL DEFAULT 'held',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyRequest" (
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "feeKobo" INTEGER NOT NULL,
    "email" TEXT,
    "recipient" TEXT,
    "lastFour" TEXT,
    "providerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyRequest_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "MoneyEnvironment" (
    "id" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,

    CONSTRAINT "MoneyEnvironment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LiveEntry_reference_key" ON "LiveEntry"("reference");

-- CreateIndex
CREATE INDEX "LiveEntry_userId_createdAt_idx" ON "LiveEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "LiveEntry_orderId_idx" ON "LiveEntry"("orderId");

-- CreateIndex
CREATE INDEX "LiveHold_vendorId_status_idx" ON "LiveHold"("vendorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LiveHold_orderId_vendorId_key" ON "LiveHold"("orderId", "vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "MoneyRequest_providerId_key" ON "MoneyRequest"("providerId");

-- CreateIndex
CREATE INDEX "MoneyRequest_userId_createdAt_idx" ON "MoneyRequest"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MoneyRequest_status_createdAt_idx" ON "MoneyRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "LiveWallet" ADD CONSTRAINT "LiveWallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveEntry" ADD CONSTRAINT "LiveEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveHold" ADD CONSTRAINT "LiveHold_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyRequest" ADD CONSTRAINT "MoneyRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LiveWallet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LiveEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LiveHold" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MoneyRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MoneyEnvironment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LiveWallet" ADD CHECK ("balance">=0);
ALTER TABLE "Order" ADD CHECK (NOT ("sandbox" AND "live"));
ALTER TABLE "MoneyRequest" ADD CHECK ("amount">0 AND "feeKobo">=0 AND "kind" IN ('deposit','withdrawal'));
ALTER TABLE "MoneyEnvironment" ADD CHECK ("id"=1 AND "mode" IN ('sandbox','live'));
INSERT INTO "LiveWallet" ("userId","updatedAt") SELECT "id",NOW() FROM "User";
