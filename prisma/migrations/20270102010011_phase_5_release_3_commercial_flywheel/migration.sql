-- CreateEnum
CREATE TYPE "AdRewardType" AS ENUM ('OPERATIONAL_POINTS', 'FREE_AI_REC');

-- CreateEnum
CREATE TYPE "AdoptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdoptionRewardStatus" AS ENUM ('LOCKED', 'CLAIMABLE', 'CLAIMED', 'SWEPT_TO_POTS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ADOPTED_TREE_SURVIVAL';
ALTER TYPE "NotificationType" ADD VALUE 'ADOPTION_BONUS_AVAILABLE';
ALTER TYPE "NotificationType" ADD VALUE 'HEX_ADOPTION_CONFIRMED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PiTransactionType" ADD VALUE 'ADOPT_TREE';
ALTER TYPE "PiTransactionType" ADD VALUE 'ADOPT_HEX';
ALTER TYPE "PiTransactionType" ADD VALUE 'ADOPTION_BONUS';

-- AlterTable
ALTER TABLE "H3CellStats" ADD COLUMN     "hexAdoptions" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "LocalBounty" ADD COLUMN     "groveId" TEXT;

-- AlterTable
ALTER TABLE "Tree" ADD COLUMN     "groveId" TEXT;

-- CreateTable
CREATE TABLE "AdRewardLedger" (
    "id" TEXT NOT NULL,
    "adId" VARCHAR(128) NOT NULL,
    "userId" TEXT NOT NULL,
    "rewardType" "AdRewardType" NOT NULL,
    "pointsCredited" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "freeAiRecsCredited" INTEGER NOT NULL DEFAULT 0,
    "mediatorAckStatus" VARCHAR(32) NOT NULL,
    "mediatorGrantedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdRewardLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Grove" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "sponsorUserId" TEXT NOT NULL,
    "orgName" VARCHAR(120),
    "description" TEXT,
    "h3Coverage" TEXT[],
    "boundaryGeoJson" JSONB,
    "centerLatitude" DOUBLE PRECISION NOT NULL,
    "centerLongitude" DOUBLE PRECISION NOT NULL,
    "plantingTarget" INTEGER NOT NULL,
    "isPublicExactPin" BOOLEAN NOT NULL DEFAULT false,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Grove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TreeAdoption" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "status" "AdoptionStatus" NOT NULL DEFAULT 'PENDING',
    "adopterUserId" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "amountPi" DOUBLE PRECISION NOT NULL,
    "potSharePi" DOUBLE PRECISION NOT NULL,
    "escrowSharePi" DOUBLE PRECISION NOT NULL,
    "dedication" VARCHAR(160),
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),

    CONSTRAINT "TreeAdoption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdoptionSurvivalReward" (
    "id" TEXT NOT NULL,
    "adoptionId" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "planterUserId" TEXT NOT NULL,
    "stage" "MilestoneStage" NOT NULL,
    "amountPi" DOUBLE PRECISION NOT NULL,
    "status" "AdoptionRewardStatus" NOT NULL DEFAULT 'LOCKED',
    "unlockedAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "sweptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdoptionSurvivalReward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HexAdoption" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "status" "AdoptionStatus" NOT NULL DEFAULT 'PENDING',
    "adopterUserId" TEXT NOT NULL,
    "h3Res8" VARCHAR(15) NOT NULL,
    "amountPi" DOUBLE PRECISION NOT NULL,
    "dedication" VARCHAR(160),
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "badgeActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),

    CONSTRAINT "HexAdoption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdRewardLedger_adId_key" ON "AdRewardLedger"("adId");

-- CreateIndex
CREATE INDEX "AdRewardLedger_userId_createdAt_idx" ON "AdRewardLedger"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Grove_slug_key" ON "Grove"("slug");

-- CreateIndex
CREATE INDEX "Grove_h3Coverage_idx" ON "Grove" USING GIN ("h3Coverage");

-- CreateIndex
CREATE INDEX "Grove_sponsorUserId_idx" ON "Grove"("sponsorUserId");

-- CreateIndex
CREATE INDEX "Grove_isPublic_createdAt_idx" ON "Grove"("isPublic", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TreeAdoption_paymentId_key" ON "TreeAdoption"("paymentId");

-- CreateIndex
CREATE INDEX "TreeAdoption_treeId_status_activatedAt_idx" ON "TreeAdoption"("treeId", "status", "activatedAt");

-- CreateIndex
CREATE INDEX "TreeAdoption_adopterUserId_status_idx" ON "TreeAdoption"("adopterUserId", "status");

-- CreateIndex
CREATE INDEX "AdoptionSurvivalReward_treeId_stage_status_idx" ON "AdoptionSurvivalReward"("treeId", "stage", "status");

-- CreateIndex
CREATE INDEX "AdoptionSurvivalReward_planterUserId_status_idx" ON "AdoptionSurvivalReward"("planterUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AdoptionSurvivalReward_adoptionId_stage_key" ON "AdoptionSurvivalReward"("adoptionId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "HexAdoption_paymentId_key" ON "HexAdoption"("paymentId");

-- CreateIndex
CREATE INDEX "HexAdoption_h3Res8_status_activatedAt_idx" ON "HexAdoption"("h3Res8", "status", "activatedAt");

-- CreateIndex
CREATE INDEX "HexAdoption_adopterUserId_status_idx" ON "HexAdoption"("adopterUserId", "status");

-- CreateIndex
CREATE INDEX "LocalBounty_groveId_idx" ON "LocalBounty"("groveId");

-- CreateIndex
CREATE INDEX "Tree_groveId_idx" ON "Tree"("groveId");

-- AddForeignKey
ALTER TABLE "LocalBounty" ADD CONSTRAINT "LocalBounty_groveId_fkey" FOREIGN KEY ("groveId") REFERENCES "Grove"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdRewardLedger" ADD CONSTRAINT "AdRewardLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grove" ADD CONSTRAINT "Grove_sponsorUserId_fkey" FOREIGN KEY ("sponsorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreeAdoption" ADD CONSTRAINT "TreeAdoption_adopterUserId_fkey" FOREIGN KEY ("adopterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TreeAdoption" ADD CONSTRAINT "TreeAdoption_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdoptionSurvivalReward" ADD CONSTRAINT "AdoptionSurvivalReward_adoptionId_fkey" FOREIGN KEY ("adoptionId") REFERENCES "TreeAdoption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdoptionSurvivalReward" ADD CONSTRAINT "AdoptionSurvivalReward_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdoptionSurvivalReward" ADD CONSTRAINT "AdoptionSurvivalReward_planterUserId_fkey" FOREIGN KEY ("planterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HexAdoption" ADD CONSTRAINT "HexAdoption_adopterUserId_fkey" FOREIGN KEY ("adopterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tree" ADD CONSTRAINT "Tree_groveId_fkey" FOREIGN KEY ("groveId") REFERENCES "Grove"("id") ON DELETE SET NULL ON UPDATE CASCADE;
