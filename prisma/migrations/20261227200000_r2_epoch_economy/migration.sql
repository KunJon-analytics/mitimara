-- CreateEnum
CREATE TYPE "EpochStatus" AS ENUM ('OPEN', 'SETTLING', 'SETTLED');

-- CreateEnum
CREATE TYPE "EpochPool" AS ENUM ('WORK', 'POLICING', 'REFERRAL');

-- CreateEnum
CREATE TYPE "EpochShareSource" AS ENUM ('MILESTONE_PLANTING', 'MILESTONE_90D', 'MILESTONE_365D', 'LOCAL_VERIFY', 'JURY_VERIFY', 'HONEYPOT_PASS', 'POLICING_REPORT', 'DISPUTE_PANEL', 'REFERRAL_ACTIVATE', 'REFERRAL_90D', 'ROLLOVER', 'GENESIS_MIGRATION');

-- CreateEnum
CREATE TYPE "EpochShareStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "EpochPayoutStatus" AS ENUM ('CLAIMABLE', 'CLAIMED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LocalBountyMode" AS ENUM ('QUICK_PLANTING', 'SURVIVAL_ESCROW');

-- AlterEnum
ALTER TYPE "PiTransactionType" ADD VALUE 'EPOCH_PAYOUT';

-- AlterTable
ALTER TABLE "LocalBounty" ADD COLUMN     "mode" "LocalBountyMode" NOT NULL DEFAULT 'QUICK_PLANTING',
ADD COLUMN     "survival90SweptAt" TIMESTAMP(3),
ADD COLUMN     "survival365SweptAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TreeMilestone" ADD COLUMN "stakeDebited" INTEGER;

-- CreateTable
CREATE TABLE "BountyTrancheReward" (
    "id" TEXT NOT NULL,
    "localBountyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stage" "MilestoneStage" NOT NULL,
    "treesPlanted" INTEGER NOT NULL DEFAULT 0,
    "treesVerified" INTEGER NOT NULL DEFAULT 0,
    "isClaimed" BOOLEAN NOT NULL DEFAULT false,
    "claimedAmount" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BountyTrancheReward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardEpoch" (
    "id" TEXT NOT NULL,
    "epochNumber" INTEGER NOT NULL,
    "status" "EpochStatus" NOT NULL DEFAULT 'OPEN',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "workBudgetPi" DOUBLE PRECISION NOT NULL,
    "policingBudgetPi" DOUBLE PRECISION NOT NULL,
    "referralBudgetPi" DOUBLE PRECISION NOT NULL,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardEpoch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EpochShare" (
    "id" TEXT NOT NULL,
    "epochId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pool" "EpochPool" NOT NULL,
    "sourceType" "EpochShareSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "shares" DOUBLE PRECISION NOT NULL,
    "status" "EpochShareStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EpochShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EpochPayoutClaim" (
    "id" TEXT NOT NULL,
    "epochId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pool" "EpochPool" NOT NULL,
    "shares" DOUBLE PRECISION NOT NULL,
    "amountPi" DOUBLE PRECISION NOT NULL,
    "status" "EpochPayoutStatus" NOT NULL DEFAULT 'CLAIMABLE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EpochPayoutClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BountyTrancheReward_localBountyId_userId_stage_key" ON "BountyTrancheReward"("localBountyId", "userId", "stage");

-- CreateIndex
CREATE INDEX "BountyTrancheReward_localBountyId_stage_isClaimed_idx" ON "BountyTrancheReward"("localBountyId", "stage", "isClaimed");

-- CreateIndex
CREATE UNIQUE INDEX "RewardEpoch_epochNumber_key" ON "RewardEpoch"("epochNumber");

-- CreateIndex
CREATE INDEX "RewardEpoch_status_endsAt_idx" ON "RewardEpoch"("status", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "EpochShare_pool_sourceType_sourceId_userId_key" ON "EpochShare"("pool", "sourceType", "sourceId", "userId");

-- CreateIndex
CREATE INDEX "EpochShare_epochId_pool_status_idx" ON "EpochShare"("epochId", "pool", "status");

-- CreateIndex
CREATE INDEX "EpochShare_userId_epochId_idx" ON "EpochShare"("userId", "epochId");

-- CreateIndex
CREATE INDEX "EpochShare_sourceId_idx" ON "EpochShare"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "EpochPayoutClaim_epochId_userId_pool_key" ON "EpochPayoutClaim"("epochId", "userId", "pool");

-- CreateIndex
CREATE INDEX "EpochPayoutClaim_status_expiresAt_idx" ON "EpochPayoutClaim"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "EpochPayoutClaim_userId_status_idx" ON "EpochPayoutClaim"("userId", "status");

-- AddForeignKey
ALTER TABLE "BountyTrancheReward" ADD CONSTRAINT "BountyTrancheReward_localBountyId_fkey" FOREIGN KEY ("localBountyId") REFERENCES "LocalBounty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BountyTrancheReward" ADD CONSTRAINT "BountyTrancheReward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpochShare" ADD CONSTRAINT "EpochShare_epochId_fkey" FOREIGN KEY ("epochId") REFERENCES "RewardEpoch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpochShare" ADD CONSTRAINT "EpochShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpochPayoutClaim" ADD CONSTRAINT "EpochPayoutClaim_epochId_fkey" FOREIGN KEY ("epochId") REFERENCES "RewardEpoch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpochPayoutClaim" ADD CONSTRAINT "EpochPayoutClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
