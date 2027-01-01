-- AlterEnum
ALTER TYPE "MilestoneStatus" ADD VALUE 'AI_PENDING_RETRY';

-- AlterTable
ALTER TABLE "LocalBounty" ADD COLUMN     "maxRolloverCycles" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "rolledFromBountyId" TEXT,
ADD COLUMN     "rolledFromStage" "MilestoneStage",
ADD COLUMN     "rolloverCycle" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sweepEmptyTranchesToGlobal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxRateApplied" DOUBLE PRECISION NOT NULL DEFAULT 0.1;

-- AlterTable
ALTER TABLE "RewardEpoch" ADD COLUMN     "claimExpiryDays" INTEGER,
ADD COLUMN     "concentrationCap" DOUBLE PRECISION,
ADD COLUMN     "concentrationMinEarners" INTEGER,
ADD COLUMN     "epochDurationDays" INTEGER,
ADD COLUMN     "minClaimPi" DOUBLE PRECISION,
ADD COLUMN     "minPotPi" DOUBLE PRECISION,
ADD COLUMN     "policingCapPerSharePi" DOUBLE PRECISION,
ADD COLUMN     "potReleaseFraction" DOUBLE PRECISION,
ADD COLUMN     "referralCapPerSharePi" DOUBLE PRECISION,
ADD COLUMN     "workCapPerSharePi" DOUBLE PRECISION,
ADD COLUMN     "workWeightsJson" JSONB;

-- AlterTable
ALTER TABLE "TreeMilestone" ADD COLUMN     "aiAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "aiNextRetryAt" TIMESTAMP(3),
ADD COLUMN     "aiUnverifiedFlag" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requiresLandmarkPhoto" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MilestoneVerification" ADD COLUMN     "aiContinuityCheckedAt" TIMESTAMP(3),
ADD COLUMN     "aiContinuityMatched" BOOLEAN,
ADD COLUMN     "appliedMaxDistanceMeters" DOUBLE PRECISION,
ADD COLUMN     "captureWarnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "gpsAccuracyMeters" DOUBLE PRECISION,
ADD COLUMN     "gpsAltitudeMeters" DOUBLE PRECISION,
ADD COLUMN     "gpsSpeedMps" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "captureWarnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "gpsAccuracyMeters" DOUBLE PRECISION,
ADD COLUMN     "gpsAltitudeMeters" DOUBLE PRECISION,
ADD COLUMN     "gpsSpeedMps" DOUBLE PRECISION,
ADD COLUMN     "isLandmarkPhoto" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "collusionClusterKey" TEXT,
ADD COLUMN     "collusionFlaggedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CollusionClusterFlag" (
    "id" TEXT NOT NULL,
    "clusterKey" TEXT NOT NULL,
    "userIds" TEXT[],
    "internalEdgeRatio" DOUBLE PRECISION NOT NULL,
    "windowDays" INTEGER NOT NULL,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "clearedAt" TIMESTAMP(3),
    "clearedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollusionClusterFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CollusionClusterFlag_clusterKey_expiresAt_idx" ON "CollusionClusterFlag"("clusterKey", "expiresAt");

-- CreateIndex
CREATE INDEX "CollusionClusterFlag_expiresAt_clearedAt_idx" ON "CollusionClusterFlag"("expiresAt", "clearedAt");

-- CreateIndex
CREATE INDEX "LocalBounty_creatorId_mode_createdAt_idx" ON "LocalBounty"("creatorId", "mode", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LocalBounty_rolledFromBountyId_rolledFromStage_key" ON "LocalBounty"("rolledFromBountyId", "rolledFromStage");

-- CreateIndex
CREATE INDEX "TreeMilestone_status_aiNextRetryAt_idx" ON "TreeMilestone"("status", "aiNextRetryAt");

-- CreateIndex
CREATE INDEX "User_collusionFlaggedUntil_idx" ON "User"("collusionFlaggedUntil");
