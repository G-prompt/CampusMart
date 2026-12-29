-- AlterTable
ALTER TABLE "Admin" ADD COLUMN     "grants" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "scoped" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "VendorProfile" ADD COLUMN     "adImage" TEXT,
ADD COLUMN     "promotedAt" TIMESTAMP(3),
ADD COLUMN     "shopLogo" TEXT;

-- CreateTable
CREATE TABLE "SellerMail" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "providerId" TEXT,

    CONSTRAINT "SellerMail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SellerMail_status_nextAt_idx" ON "SellerMail"("status", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "SellerMail_orderId_sellerId_key" ON "SellerMail"("orderId", "sellerId");

-- CreateIndex
CREATE INDEX "VendorProfile_promotedAt_idx" ON "VendorProfile"("promotedAt");

ALTER TABLE "SellerMail" ENABLE ROW LEVEL SECURITY;
