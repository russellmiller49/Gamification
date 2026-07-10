-- CreateEnum
CREATE TYPE "AccessMode" AS ENUM ('PUBLIC', 'PASSWORD', 'ACCESS_CODE');

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "accessCode" TEXT,
ADD COLUMN     "accessMode" "AccessMode" NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN     "accessPasswordHash" TEXT,
ADD COLUMN     "availableFrom" TIMESTAMP(3),
ADD COLUMN     "availableUntil" TIMESTAMP(3),
ADD COLUMN     "embedAllowedOrigins" TEXT[] DEFAULT ARRAY[]::TEXT[];
