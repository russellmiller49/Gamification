-- DropIndex
DROP INDEX "QuestionResponse_sessionId_activityNodeId_key";

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "mapConfig" JSONB,
ADD COLUMN     "mechanics" JSONB,
ADD COLUMN     "themeConfig" JSONB;

-- AlterTable
ALTER TABLE "QuestionResponse" ADD COLUMN     "attemptNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "QuestionResponse_sessionId_activityNodeId_attemptNumber_key" ON "QuestionResponse"("sessionId", "activityNodeId", "attemptNumber");

