-- AlterTable
ALTER TABLE "GameSession" ADD COLUMN     "activityPlan" JSONB;

-- AlterTable
ALTER TABLE "Quest" ADD COLUMN     "encounterConfig" JSONB;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "hint" TEXT;

-- AlterTable
ALTER TABLE "QuestionResponse" ADD COLUMN     "hintUsed" BOOLEAN NOT NULL DEFAULT false;
