import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { telegramMessage } from "@/inngest/functions/notifications/telegram-message";
import { userNotification } from "@/inngest/functions/notifications/user-notification";
import { notifyExpiringPayouts } from "@/inngest/functions/epochs/notify-expiring-payouts";
import { userCreatedEvent } from "@/inngest/functions/auth/user";
import { newEvidenceEvent } from "@/inngest/functions/trees/new-evidence";
import { treePlantedEvent } from "@/inngest/functions/trees/tree-planted";
import { treeInfoUpdatedEvent } from "@/inngest/functions/trees/info-updated";
import { treeVerificationAddedEvent } from "@/inngest/functions/trees/new-verification";
import { completePayment } from "@/inngest/functions/payments/complete-payment";
import { updatePots } from "@/inngest/functions/pots/update-pots";
import { reconcileUncreditedPots } from "@/inngest/functions/pots/reconcile-uncredited-pots";
import { treeVerificationCompleted } from "@/inngest/functions/trees/verification-completed";
import { finishBountyDeposit } from "@/inngest/functions/payments/finish-bounty-deposit";
import { appToUserPayment } from "@/inngest/functions/payments/app-to-user";
import { testnetReward } from "@/inngest/functions/payments/testnet-reward";
import { exchangeCreated } from "@/inngest/functions/points/exchange-created";
import { archiveOutdatedTrees } from "@/inngest/functions/trees/archive-outdated-trees";
import { escalateUnverifiedMilestones } from "@/inngest/functions/trees/escalate-unverified-milestones";
import { expireAiRejected } from "@/inngest/functions/trees/expire-ai-rejected";
import { expireStaleJuryAssignments } from "@/inngest/functions/trees/expire-stale-jury-assignments";
import { openSurvivalWindows } from "@/inngest/functions/trees/open-survival-windows";
import { escalateTimedOutDisputes } from "@/inngest/functions/trees/escalate-timed-out-disputes";
import { screenMilestoneEvent } from "@/inngest/functions/trees/screen-milestone";
import { retryAiScreening } from "@/inngest/functions/trees/retry-ai-screening";
import { treeReportedEvent } from "@/inngest/functions/trees/new-report";
import { reportResolvedEvent } from "@/inngest/functions/trees/report-resolved";
import { treeRecommendationRequested } from "@/inngest/functions/tree-recommendations/requested";
import { expireStaleTreeRecommendations } from "@/inngest/functions/tree-recommendations/expire-stale";
import { deleteMediaFile } from "@/inngest/functions/media/delete-file";
import { deleteUploadThingFile } from "@/inngest/functions/uploadthing/delete-file";
import { deleteCloudinaryFile } from "@/inngest/functions/cloudinary/delete-file";
import { closeRewardEpoch } from "@/inngest/functions/epochs/close-reward-epoch";
import { expireUnclaimedPayouts } from "@/inngest/functions/epochs/expire-unclaimed-payouts";
import { reconcileStrandedClaims } from "@/inngest/functions/epochs/reconcile-stranded-claims";
import { reconcileStuckAdoptionBonuses } from "@/inngest/functions/payments/reconcile-stuck-adoption-bonuses";
import { sweepEmptyBountyTranches } from "@/inngest/functions/bounties/sweep-empty-tranches";
import { detectCollusionRingsCron } from "@/inngest/functions/policing/detect-collusion-rings";
import { refreshH3CellStats } from "@/inngest/functions/geo/refresh-h3-stats";
import { reconcileH3CellStats } from "@/inngest/functions/geo/reconcile-bounty-h3-stats";

export const maxDuration = 60;

// Create an API that serves zero functions
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    /* your functions will be passed here later! */
    telegramMessage,
    userNotification,
    userCreatedEvent,
    newEvidenceEvent,
    treePlantedEvent,
    treeInfoUpdatedEvent,
    treeVerificationAddedEvent,
    deleteMediaFile,
    deleteUploadThingFile,
    completePayment,
    updatePots,
    reconcileUncreditedPots,
    treeVerificationCompleted,
    finishBountyDeposit,
    appToUserPayment,
    testnetReward,
    exchangeCreated,
    archiveOutdatedTrees,
    screenMilestoneEvent,
    retryAiScreening,
    escalateUnverifiedMilestones,
    openSurvivalWindows,
    escalateTimedOutDisputes,
    expireStaleJuryAssignments,
    expireAiRejected,
    treeReportedEvent,
    reportResolvedEvent,
    treeRecommendationRequested,
    expireStaleTreeRecommendations,
    deleteCloudinaryFile,
    closeRewardEpoch,
    expireUnclaimedPayouts,
    notifyExpiringPayouts,
    reconcileStrandedClaims,
    reconcileStuckAdoptionBonuses,
    sweepEmptyBountyTranches,
    detectCollusionRingsCron,
    refreshH3CellStats,
    reconcileH3CellStats,
  ],
});
