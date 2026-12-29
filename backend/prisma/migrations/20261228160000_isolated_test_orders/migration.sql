-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "sandbox" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TestOrderEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" "WalletEntryKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "fee" INTEGER NOT NULL DEFAULT 0,
    "orderId" TEXT NOT NULL,
    "vendorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestOrderEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestOrderHold" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "WalletHoldStatus" NOT NULL DEFAULT 'held',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestOrderHold_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TestOrderEntry_reference_key" ON "TestOrderEntry"("reference");

-- CreateIndex
CREATE INDEX "TestOrderEntry_userId_createdAt_idx" ON "TestOrderEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TestOrderEntry_orderId_idx" ON "TestOrderEntry"("orderId");

-- CreateIndex
CREATE INDEX "TestOrderHold_vendorId_status_idx" ON "TestOrderHold"("vendorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TestOrderHold_orderId_vendorId_key" ON "TestOrderHold"("orderId", "vendorId");

-- AddForeignKey
ALTER TABLE "TestOrderEntry" ADD CONSTRAINT "TestOrderEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestOrderEntry" ADD CONSTRAINT "TestOrderEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestOrderHold" ADD CONSTRAINT "TestOrderHold_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TestOrderEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TestOrderHold" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TestOrderHold" ADD CHECK ("amount" > 0);
ALTER TABLE "TestOrderEntry" ADD CHECK ("fee" >= 0 AND
 (("kind"='checkout_debit' AND "amount"<0) OR
 ("kind" IN ('seller_refund','seller_settlement','service_fee_refund') AND "amount">=0)));
