import { withCaller } from "@/lib/auth";
import { getUserRewards } from "@/lib/local-bounty/utils";
import { floorToStroops } from "@/lib/payments/rules";
import { getParticipantRewardDetail } from "@/lib/queries";

export const GET = withCaller<{ params: Promise<{ rewardId: string }> }>(
  async (_request, caller, { params }) => {
    const { rewardId } = await params;
    const reward = await getParticipantRewardDetail(rewardId);

    if (!reward || (reward.userId !== caller.id && !caller.isAdmin)) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const mode = reward.localBounty.mode ?? "QUICK_PLANTING";
    const estimatedAmountPi =
      reward.isClaimed && typeof reward.claimedAmount === "number"
        ? floorToStroops(reward.claimedAmount)
        : floorToStroops(
            getUserRewards({
              bountyClaimed: reward.localBounty.bountyClaimed,
              bountyRewards: reward.localBounty.participantRewards,
              endDate: reward.localBounty.endDate,
              totalBounty: reward.localBounty.totalBounty,
              userTreesPlanted: reward.treesPlanted,
              userTreesVerified: reward.treesVerified,
            }),
          );

    return Response.json({
      id: rewardId,
      userId: reward.userId,
      treesPlanted: reward.treesPlanted,
      treesVerified: reward.treesVerified,
      isClaimed: reward.isClaimed,
      claimedAmount: reward.claimedAmount ?? null,
      estimatedAmountPi,
      pendingStageTrees: reward.pendingStageTrees ?? 0,
      bounty: {
        id: reward.localBounty.id,
        title: reward.localBounty.title,
        startDate: reward.localBounty.startDate,
        endDate: reward.localBounty.endDate,
        mode,
        funded: (reward.localBounty.paymentId ?? null) !== null,
      },
    });
  },
);
