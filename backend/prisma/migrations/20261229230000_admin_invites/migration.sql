ALTER TABLE "Admin" ADD COLUMN "inviteDigest" TEXT, ADD COLUMN "inviteExpiresAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Admin_inviteDigest_key" ON "Admin"("inviteDigest");
