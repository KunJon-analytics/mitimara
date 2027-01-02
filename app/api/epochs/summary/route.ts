import { withCaller } from "@/lib/auth";
import { getEpochService } from "@/lib/epochs";
import {
  getEpochRewardsSummaryData,
  isMissingTableError,
} from "@/lib/queries";
import {
  buildOperationalRefillStatus,
  buildTrancheRewardSummary,
} from "@/lib/rewards/summary";

export const GET = withCaller(async (_request, caller) => {
  const now = new Date();
  const [epoch, summaryData] = await Promise.all([
    getEpochService()
      .getActiveEpochSummary(caller.id)
      .catch((error: unknown) => {
        if (isMissingTableError(error)) {
          return null;
        }
        throw error;
      }),
    getEpochRewardsSummaryData(caller.id),
  ]);

  const {
    trancheRewards: trancheRows,
    epochClaims,
    adoptionRewards,
    account,
    pendingTrees,
  } = summaryData;
  if (!account) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const trancheRewards = trancheRows.map((row) =>
    buildTrancheRewardSummary({
      reward: row,
      bounty: row.localBounty,
      caller,
      now,
    }),
  );

  return Response.json({
    epoch,
    epochClaims,
    trancheRewards,
    adoptionRewards,
    account: {
      trustScore: account.trustScore,
      trustTier: account.trustTier,
      points: account.points,
      supporterUntil: account.supporterUntil,
      freeAiRecsRemaining: account.freeAiRecsRemaining,
      operationalRefill: buildOperationalRefillStatus({
        points: account.points,
        trustTier: account.trustTier,
        pendingTrees,
        lastOperationalRefillAt: account.lastOperationalRefillAt,
        now,
      }),
    },
  });
});
