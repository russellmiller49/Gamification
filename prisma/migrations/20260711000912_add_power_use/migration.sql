-- CreateEnum
CREATE TYPE "PowerKind" AS ENUM ('FIFTY_FIFTY', 'SHIELD', 'SKIP');

-- CreateTable
CREATE TABLE "PowerUse" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "activityNodeId" TEXT NOT NULL,
    "kind" "PowerKind" NOT NULL,
    "payload" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PowerUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PowerUse_sessionId_idx" ON "PowerUse"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "PowerUse_sessionId_idempotencyKey_key" ON "PowerUse"("sessionId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PowerUse_sessionId_activityNodeId_kind_key" ON "PowerUse"("sessionId", "activityNodeId", "kind");

-- AddForeignKey
ALTER TABLE "PowerUse" ADD CONSTRAINT "PowerUse_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

