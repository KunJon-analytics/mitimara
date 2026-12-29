-- CreateIndex
CREATE INDEX "Tree_archivedAt_status_createdAt_idx" ON "Tree"("archivedAt", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Tree_planterId_createdAt_idx" ON "Tree"("planterId", "createdAt");

-- CreateIndex
CREATE INDEX "Tree_status_isAuthentic_archivedAt_idx" ON "Tree"("status", "isAuthentic", "archivedAt");

-- CreateIndex
CREATE INDEX "Tree_latitude_longitude_idx" ON "Tree"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "LocalBounty_paymentId_startDate_endDate_idx" ON "LocalBounty"("paymentId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "LocalBounty_creatorId_createdAt_idx" ON "LocalBounty"("creatorId", "createdAt");

-- CreateIndex
CREATE INDEX "User_username_idx" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_referrer_referralActivatedAt_idx" ON "User"("referrer", "referralActivatedAt");
