-- AlterTable
ALTER TABLE "LocalBounty" ADD COLUMN     "boundaryGeoJson" JSONB,
ADD COLUMN     "h3Coverage" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "h3Resolution" INTEGER;

-- AlterTable
ALTER TABLE "MilestoneVerification" ADD COLUMN     "verifierH3Res7" VARCHAR(15);

-- AlterTable
ALTER TABLE "Tree" ADD COLUMN     "h3Res10" VARCHAR(15),
ADD COLUMN     "h3Res6" VARCHAR(15),
ADD COLUMN     "h3Res7" VARCHAR(15),
ADD COLUMN     "h3Res8" VARCHAR(15),
ADD COLUMN     "h3Res9" VARCHAR(15),
ADD COLUMN     "isPublicExactPin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "H3CellStats" (
    "h3Index" VARCHAR(15) NOT NULL,
    "resolution" INTEGER NOT NULL,
    "totalTrees" INTEGER NOT NULL DEFAULT 0,
    "pendingVerification" INTEGER NOT NULL DEFAULT 0,
    "verifiedPlantings" INTEGER NOT NULL DEFAULT 0,
    "survived90Days" INTEGER NOT NULL DEFAULT 0,
    "survived365Days" INTEGER NOT NULL DEFAULT 0,
    "activeBounties" INTEGER NOT NULL DEFAULT 0,
    "activeParticipants" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "H3CellStats_pkey" PRIMARY KEY ("h3Index","resolution")
);

-- CreateTable
CREATE TABLE "VerifierTreeSkip" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "verifierId" TEXT NOT NULL,
    "reason" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerifierTreeSkip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "H3CellStats_resolution_totalTrees_idx" ON "H3CellStats"("resolution", "totalTrees");

-- CreateIndex
CREATE INDEX "H3CellStats_resolution_activeBounties_idx" ON "H3CellStats"("resolution", "activeBounties");

-- CreateIndex
CREATE INDEX "VerifierTreeSkip_verifierId_createdAt_idx" ON "VerifierTreeSkip"("verifierId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VerifierTreeSkip_treeId_verifierId_key" ON "VerifierTreeSkip"("treeId", "verifierId");

-- CreateIndex
CREATE INDEX "MilestoneVerification_verifierH3Res7_createdAt_idx" ON "MilestoneVerification"("verifierH3Res7", "createdAt");

-- CreateIndex
CREATE INDEX "Tree_h3Res6_idx" ON "Tree"("h3Res6");

-- CreateIndex
CREATE INDEX "Tree_h3Res7_idx" ON "Tree"("h3Res7");

-- CreateIndex
CREATE INDEX "Tree_h3Res8_idx" ON "Tree"("h3Res8");

-- CreateIndex
CREATE INDEX "Tree_h3Res9_idx" ON "Tree"("h3Res9");

-- CreateIndex
CREATE INDEX "Tree_h3Res10_idx" ON "Tree"("h3Res10");

-- CreateIndex
CREATE INDEX "Tree_h3Res7_archivedAt_status_idx" ON "Tree"("h3Res7", "archivedAt", "status");

-- AddForeignKey
ALTER TABLE "VerifierTreeSkip" ADD CONSTRAINT "VerifierTreeSkip_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "Tree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerifierTreeSkip" ADD CONSTRAINT "VerifierTreeSkip_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex (GIN for H3 coverage array containment/overlap queries)
CREATE INDEX "LocalBounty_h3Coverage_idx" ON "LocalBounty" USING GIN ("h3Coverage");
