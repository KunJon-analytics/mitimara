-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('SURVIVAL_WINDOW_OPEN', 'SURVIVAL_WINDOW_REMINDER', 'VERIFICATION_VERDICT', 'DISPUTE_RESOLVED', 'EPOCH_CLAIMABLE', 'EPOCH_CLAIM_EXPIRY', 'BOUNTY_FUNDED', 'BOUNTY_EXPIRING', 'BOUNTY_ROLLED_OVER', 'REFERRAL_ACTIVATED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "onboardingState" JSONB,
ADD COLUMN     "piNotificationsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "starterChecklistDismissedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "dedupeKey" TEXT,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "subroute" VARCHAR(255) NOT NULL,
    "readAt" TIMESTAMP(3),
    "metadata" JSONB,
    "piDeliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_piDeliveredAt_createdAt_idx" ON "Notification"("userId", "piDeliveredAt", "createdAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
