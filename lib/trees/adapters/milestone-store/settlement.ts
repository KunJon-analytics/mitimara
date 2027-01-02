import type { Prisma } from "@/generated/prisma/client";
import type {
  LocalBountyMode,
  MilestoneStage,
  TreeStatus,
  TrustTier,
} from "@/generated/prisma/enums";

import { planMilestoneSettlement } from "../../rules";
import type {
  MilestoneSettlementOutcome,
  MilestoneSettlementSnapshot,
} from "../../types";
import {
  applyMilestoneSettlementPlan,
  type MilestoneSettlementApplication,
} from "../milestone-settlement";
import {
  getOpenEpochContext,
  loadBountyRewards,
  loadBountyTrancheRewards,
} from "../shared";

type MilestoneSettlementSource = Readonly<{
  id: string;
  treeId: string;
  stage: MilestoneStage;
  stakeDebited?: number | null;
}>;

type TreeSettlementSource = Readonly<{
  id: string;
  planterId: string;
  status: TreeStatus;
  isAuthentic: boolean;
  dateVerified: Date | null;
  localBountyId: string | null;
  localBounty?: Readonly<{ mode: LocalBountyMode }> | null;
  planter: Readonly<{
    points: number;
    trustTier: TrustTier | null;
    referrer: string | null;
    referralActivatedAt: Date | null;
    referralSurvivalBonusAt: Date | null;
  }>;
}>;

export async function settleMilestone(
  tx: Prisma.TransactionClient,
  input: Readonly<{
    tree: TreeSettlementSource;
    milestone: MilestoneSettlementSource;
    outcome: MilestoneSettlementOutcome;
    now: Date;
  }>,
): Promise<MilestoneSettlementApplication> {
  const { tree, milestone, outcome, now } = input;
  const allVerifications = await tx.milestoneVerification.findMany({
    where: { milestoneId: milestone.id },
    orderBy: { id: "asc" },
    select: {
      id: true,
      verifierId: true,
      treeIsAuthentic: true,
      channel: true,
      rewardSettled: true,
      stakeDebited: true,
      verifier: { select: { points: true } },
    },
  });
  const rewards = await loadBountyRewards(tx, tree.localBountyId);
  const trancheRewards = await loadBountyTrancheRewards(
    tx,
    tree.localBountyId,
    milestone.stage,
  );
  const openEpoch = await getOpenEpochContext(tx);
  const planterReward =
    tree.localBountyId !== null
      ? rewards.get(tree.planterId)
      : undefined;
  const planterTranche =
    tree.localBountyId !== null
      ? trancheRewards.get(tree.planterId)
      : undefined;
  const snapshot: MilestoneSettlementSnapshot = {
    openEpochId: openEpoch?.id ?? null,
    openEpochWeights: openEpoch?.workWeights ?? null,
    milestone: {
      id: milestone.id,
      treeId: milestone.treeId,
      stage: milestone.stage,
      status: outcome,
      stakeDebited: milestone.stakeDebited ?? null,
    },
    tree: {
      id: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      isAuthentic: tree.isAuthentic,
      dateVerified: tree.dateVerified,
      localBountyId: tree.localBountyId,
      bountyMode: tree.localBounty?.mode ?? null,
      planterPoints: tree.planter.points,
      planterTrustTier: tree.planter.trustTier,
      planterReferrer: tree.planter.referrer,
      planterReferralActivatedAt:
        tree.planter.referralActivatedAt ?? null,
      planterReferralSurvivalBonusAt:
        tree.planter.referralSurvivalBonusAt ?? null,
      planterBountyReward: planterReward
        ? { isClaimed: planterReward.isClaimed }
        : null,
      planterTrancheReward: planterTranche
        ? { isClaimed: planterTranche.isClaimed }
        : null,
    },
    verifications: allVerifications.map((item) => {
      const reward =
        tree.localBountyId !== null
          ? rewards.get(item.verifierId)
          : undefined;
      const tranche =
        tree.localBountyId !== null
          ? trancheRewards.get(item.verifierId)
          : undefined;
      return {
        id: item.id,
        verifierId: item.verifierId,
        treeIsAuthentic: item.treeIsAuthentic,
        channel: item.channel,
        rewardSettled: item.rewardSettled,
        stakeDebited: item.stakeDebited,
        verifierPoints: item.verifier.points,
        bountyReward: reward
          ? { isClaimed: reward.isClaimed }
          : null,
        trancheReward: tranche
          ? { isClaimed: tranche.isClaimed }
          : null,
      };
    }),
  };
  const plan = planMilestoneSettlement(snapshot, now);
  return await applyMilestoneSettlementPlan(tx, plan, snapshot, now);
}
