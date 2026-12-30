CREATE TABLE "PlatformDraw" (
 "id" TEXT PRIMARY KEY,
 "environment" TEXT NOT NULL,
 "reference" TEXT NOT NULL,
 "amountKobo" BIGINT NOT NULL CHECK ("amountKobo" > 0),
 "withdrawnAt" TIMESTAMP(3) NOT NULL,
 "actorAdminId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "PlatformDraw_environment_reference_key" ON "PlatformDraw"("environment","reference");
