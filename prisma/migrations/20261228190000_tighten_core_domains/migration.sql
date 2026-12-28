-- CreateEnum
CREATE TYPE "RecommendationDebitKind" AS ENUM ('FREE_CREDIT', 'POINTS');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "potCreditedAt" TIMESTAMP(3);

-- Backfill pre-migration COMPLETED inbound payments so the uncredited-pots
-- reconciliation cron never double-credits revenue already routed to Pots.
UPDATE "Payment"
SET "potCreditedAt" = "updatedAt"
WHERE "status" = 'COMPLETED'
  AND "isRefunded" = false
  AND "type" IN ('DONATE', 'SUBSCRIBE', 'LOCAL_BOUNTY')
  AND "potCreditedAt" IS NULL;

-- AlterTable
ALTER TABLE "ParticipantReward" ADD COLUMN "claimedAmount" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "TreeMilestone" ADD COLUMN "contestReason" TEXT,
ADD COLUMN "rejectedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TreeRecommendation" ADD COLUMN "debitKind" "RecommendationDebitKind",
ADD COLUMN "pointsDebited" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "DisputePanelAssignment" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "panelistId" TEXT NOT NULL,
    "status" "JuryAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DisputePanelAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payment_type_purposeId_idx" ON "Payment"("type", "purposeId");

-- CreateIndex (single active OPEN epoch partial unique index; not expressible in Prisma schema)
CREATE UNIQUE INDEX "RewardEpoch_one_open_epoch" ON "RewardEpoch" ("status") WHERE "status" = 'OPEN';

-- CreateIndex
CREATE UNIQUE INDEX "DisputePanelAssignment_reportId_panelistId_key" ON "DisputePanelAssignment"("reportId", "panelistId");

-- CreateIndex
CREATE INDEX "DisputePanelAssignment_panelistId_status_idx" ON "DisputePanelAssignment"("panelistId", "status");

-- CreateIndex
CREATE INDEX "DisputePanelAssignment_status_expiresAt_idx" ON "DisputePanelAssignment"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "DisputePanelAssignment" ADD CONSTRAINT "DisputePanelAssignment_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "TreeReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputePanelAssignment" ADD CONSTRAINT "DisputePanelAssignment_panelistId_fkey" FOREIGN KEY ("panelistId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
