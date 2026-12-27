-- CreateEnum
CREATE TYPE "ExifStatus" AS ENUM ('UNKNOWN', 'VERIFIED', 'STRIPPED', 'INVALID');

-- CreateEnum
CREATE TYPE "MilestoneStage" AS ENUM ('PLANTING', 'SURVIVAL_90D', 'SURVIVAL_365D');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('AWAITING_EVIDENCE', 'AI_SCREENING', 'AI_REJECTED', 'OPEN_LOCAL', 'OPEN_JURY', 'VERIFIED_AUTHENTIC', 'VERIFIED_FAKE', 'EXPIRED_DEAD', 'EXPIRED_UNRESOLVED');

-- CreateEnum
CREATE TYPE "AiScreenVerdict" AS ENUM ('PASS', 'NEEDS_REVIEW', 'REJECT', 'ERROR');

-- CreateEnum
CREATE TYPE "VerificationChannel" AS ENUM ('LOCAL_PHYSICAL', 'STEWARD_JURY');

-- CreateEnum
CREATE TYPE "JuryAssignmentStatus" AS ENUM ('ASSIGNED', 'SUBMITTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TrustTier" AS ENUM ('RESTRICTED', 'SEEDLING', 'PLANTER', 'STEWARD', 'GUARDIAN');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TreeStatus" ADD VALUE 'ESTABLISHED';
ALTER TYPE "TreeStatus" ADD VALUE 'FLAGGED';

-- DropIndex
DROP INDEX "TreeReport_treeId_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "accurateVerifications" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "freeAiRecsRemaining" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastOperationalRefillAt" TIMESTAMP(3),
ADD COLUMN     "referralActivatedAt" TIMESTAMP(3),
ADD COLUMN     "referralSurvivalBonusAt" TIMESTAMP(3),
ADD COLUMN     "stewardSuspendedUntil" TIMESTAMP(3),
ADD COLUMN     "supporterUntil" TIMESTAMP(3),
ADD COLUMN     "totalVerifications" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "trustScore" INTEGER NOT NULL DEFAULT 40,
ADD COLUMN     "trustTier" "TrustTier" NOT NULL DEFAULT 'SEEDLING';

-- AlterTable
ALTER TABLE "Tree" ADD COLUMN     "speciesName" TEXT;

-- AlterTable
ALTER TABLE "TreeReport" ADD COLUMN     "escalatedToAdmin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "milestoneId" TEXT;

-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "capturedAt" TIMESTAMP(3),
ADD COLUMN     "capturedLatitude" DOUBLE PRECISION,
ADD COLUMN     "capturedLongitude" DOUBLE PRECISION,
ADD COLUMN     "exifLatitude" DOUBLE PRECISION,
ADD COLUMN     "exifLongitude" DOUBLE PRECISION,
ADD COLUMN     "exifStatus" "ExifStatus" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "exifTakenAt" TIMESTAMP(3),
ADD COLUMN     "milestoneId" TEXT,
ADD COLUMN     "milestoneVerificationId" TEXT,
ADD COLUMN     "phash" TEXT;

-- CreateTable
CREATE TABLE "DisputePanelVote" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "panelistId" TEXT NOT NULL,
    "vote" "TreeReportStatus" NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisputePanelVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreeMilestone" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "stage" "MilestoneStage" NOT NULL,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'AWAITING_EVIDENCE',
    "windowOpensAt" TIMESTAMP(3),
    "windowClosesAt" TIMESTAMP(3),
    "openedLocalAt" TIMESTAMP(3),
    "escalatedJuryAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "aiVerdict" "AiScreenVerdict",
    "aiConfidence" DOUBLE PRECISION,
    "aiSummary" TEXT,
    "aiRawSignals" JSONB,
    "aiReuploadUsed" BOOLEAN NOT NULL DEFAULT false,
    "legacyGrandfathered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreeMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MilestoneVerification" (
    "id" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "verifierId" TEXT NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "treeIsAuthentic" BOOLEAN NOT NULL,
    "verifierLatitude" DOUBLE PRECISION,
    "verifierLongitude" DOUBLE PRECISION,
    "distanceMeters" DOUBLE PRECISION,
    "stakeDebited" INTEGER NOT NULL,
    "additionalInfo" TEXT,
    "rewardSettled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MilestoneVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryAssignment" (
    "id" TEXT NOT NULL,
    "stewardId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "honeypotMilestoneId" TEXT,
    "isHoneypot" BOOLEAN NOT NULL DEFAULT false,
    "status" "JuryAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "passedHoneypot" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JuryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DisputePanelVote_reportId_panelistId_key" ON "DisputePanelVote"("reportId", "panelistId");

-- CreateIndex
CREATE INDEX "TreeMilestone_status_windowClosesAt_idx" ON "TreeMilestone"("status", "windowClosesAt");

-- CreateIndex
CREATE INDEX "TreeMilestone_status_openedLocalAt_idx" ON "TreeMilestone"("status", "openedLocalAt");

-- CreateIndex
CREATE UNIQUE INDEX "TreeMilestone_treeId_stage_key" ON "TreeMilestone"("treeId", "stage");

-- CreateIndex
CREATE INDEX "MilestoneVerification_verifierId_createdAt_idx" ON "MilestoneVerification"("verifierId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MilestoneVerification_milestoneId_verifierId_key" ON "MilestoneVerification"("milestoneId", "verifierId");

-- CreateIndex
CREATE INDEX "JuryAssignment_stewardId_status_idx" ON "JuryAssignment"("stewardId", "status");

-- CreateIndex
CREATE INDEX "JuryAssignment_status_expiresAt_idx" ON "JuryAssignment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "TreeReport_treeId_idx" ON "TreeReport"("treeId");

-- CreateIndex
CREATE UNIQUE INDEX "TreeReport_milestoneId_reporterId_key" ON "TreeReport"("milestoneId", "reporterId");

-- CreateIndex
CREATE INDEX "Media_phash_idx" ON "Media"("phash");

-- CreateIndex (active-report partial unique index; not expressible in Prisma schema)
CREATE UNIQUE INDEX "TreeReport_one_pending_per_tree" ON "TreeReport" ("treeId") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "TreeReport" ADD CONSTRAINT "TreeReport_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "TreeMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputePanelVote" ADD CONSTRAINT "DisputePanelVote_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "TreeReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputePanelVote" ADD CONSTRAINT "DisputePanelVote_panelistId_fkey" FOREIGN KEY ("panelistId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreeMilestone" ADD CONSTRAINT "TreeMilestone_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilestoneVerification" ADD CONSTRAINT "MilestoneVerification_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "TreeMilestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilestoneVerification" ADD CONSTRAINT "MilestoneVerification_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_stewardId_fkey" FOREIGN KEY ("stewardId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "TreeMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_honeypotMilestoneId_fkey" FOREIGN KEY ("honeypotMilestoneId") REFERENCES "TreeMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "TreeMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_milestoneVerificationId_fkey" FOREIGN KEY ("milestoneVerificationId") REFERENCES "MilestoneVerification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

