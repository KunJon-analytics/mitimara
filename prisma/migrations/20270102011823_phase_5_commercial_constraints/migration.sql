-- DropForeignKey
ALTER TABLE "AdRewardLedger" DROP CONSTRAINT "AdRewardLedger_userId_fkey";

-- DropForeignKey
ALTER TABLE "AdoptionSurvivalReward" DROP CONSTRAINT "AdoptionSurvivalReward_adoptionId_fkey";

-- AlterTable
ALTER TABLE "HexAdoption" ALTER COLUMN "badgeActive" SET DEFAULT false;

-- AddForeignKey
ALTER TABLE "AdRewardLedger" ADD CONSTRAINT "AdRewardLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdoptionSurvivalReward" ADD CONSTRAINT "AdoptionSurvivalReward_adoptionId_fkey" FOREIGN KEY ("adoptionId") REFERENCES "TreeAdoption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
