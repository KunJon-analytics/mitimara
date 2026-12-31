-- AlterTable
ALTER TABLE "Tree" ADD COLUMN     "countryCode" VARCHAR(2);

-- CreateIndex
CREATE INDEX "Tree_countryCode_idx" ON "Tree"("countryCode");
