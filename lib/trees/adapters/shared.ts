import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type {
  EpochPool,
  EpochShareSource,
  LocalBountyMode,
  MilestoneStage,
} from "@/generated/prisma/enums";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";
import type { EpochShareWeights } from "@/types/config";

import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
} from "../rules";
import type {
  BountyRewardAdjustment,
  BountyTrancheRewardAdjustment,
  EpochShareMint,
  ReferralActivationGrant,
  ReferralActivationPlan,
  ReportResolutionPlan,
  TreeFailure,
  TreeFailureCode,
  TreeStatus,
  UserPointAdjustment,
  VerifierClaimUpdate,
} from "../types";

export { withSerializableRetry };

export type SerializableRunner = <T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) => Promise<T>;

export function createSerializableRunner(
  prisma: PrismaClient,
): SerializableRunner {
  return function runSerializable<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return withSerializableRetry(() =>
      prisma.$transaction(async (tx) => run(tx), {
        isolationLevel: "Serializable",
      }),
    );
  };
}

export function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

export function isEditableStatus(status: TreeStatus): boolean {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

export function isVerifiableStatus(status: TreeStatus): boolean {
  return (VERIFIABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

export type BountyRewardSnapshot = Readonly<{
  isClaimed: boolean;
  treesPlanted: number;
  treesVerified: number;
}>;

type UserPointBalance = Readonly<{
  points: number;
  policingPoints: number;
}>;

export async function loadBountyRewards(
  tx: Prisma.TransactionClient,
  localBountyId: string | null,
): Promise<Map<string, BountyRewardSnapshot>> {
  const rewards = new Map<string, BountyRewardSnapshot>();
  if (localBountyId === null) {
    return rewards;
  }

  const rows = await tx.participantReward.findMany({
    where: { localBountyId },
    select: {
      userId: true,
      isClaimed: true,
      treesPlanted: true,
      treesVerified: true,
    },
  });

  for (const row of rows) {
    rewards.set(row.userId, {
      isClaimed: row.isClaimed,
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
  }

  return rewards;
}

export async function loadLocalBountyMode(
  tx: Prisma.TransactionClient,
  localBountyId: string | null,
): Promise<LocalBountyMode | null> {
  if (localBountyId === null) {
    return null;
  }
  const bounty = await tx.localBounty.findUnique({
    where: { id: localBountyId },
    select: { mode: true },
  });
  return bounty?.mode ?? null;
}

export type BountyTrancheRewardSnapshot = Readonly<{
  isClaimed: boolean;
  treesPlanted: number;
  treesVerified: number;
}>;

export async function loadBountyTrancheRewards(
  tx: Prisma.TransactionClient,
  localBountyId: string | null,
  stage: MilestoneStage | null,
): Promise<Map<string, BountyTrancheRewardSnapshot>> {
  const rewards = new Map<string, BountyTrancheRewardSnapshot>();
  if (localBountyId === null || stage === null) {
    return rewards;
  }
  const rows = await tx.bountyTrancheReward.findMany({
    where: { localBountyId, stage },
    select: {
      userId: true,
      isClaimed: true,
      treesPlanted: true,
      treesVerified: true,
    },
  });
  for (const row of rows) {
    rewards.set(row.userId, {
      isClaimed: row.isClaimed,
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
  }
  return rewards;
}

export type OpenEpochContext = Readonly<{
  id: string;
  workWeights: EpochShareWeights;
}>;

export async function getOpenEpochContext(
  tx: Prisma.TransactionClient,
): Promise<OpenEpochContext | null> {
  const epoch = await tx.rewardEpoch.findFirst({
    where: { status: "OPEN" },
    orderBy: { epochNumber: "desc" },
    select: { id: true, workWeightsJson: true },
  });
  if (!epoch) {
    return null;
  }
  return {
    id: epoch.id,
    workWeights: resolveEpochWorkWeights(epoch.workWeightsJson),
  };
}

export async function getOpenEpochId(
  tx: Prisma.TransactionClient,
): Promise<string | null> {
  const context = await getOpenEpochContext(tx);
  return context?.id ?? null;
}

export async function applyEpochShares(
  tx: Prisma.TransactionClient,
  shares: readonly EpochShareMint[],
  now: Date,
): Promise<void> {
  if (shares.length === 0) {
    return;
  }
  const toInsert: Array<{
    epochId: string;
    userId: string;
    pool: EpochPool;
    sourceType: EpochShareSource;
    sourceId: string;
    shares: number;
    status: "ACTIVE";
    createdAt: Date;
    updatedAt: Date;
  }> = [];
  for (const share of shares) {
    const reactivated = await tx.epochShare.updateMany({
      where: {
        pool: share.pool,
        sourceType: share.sourceType,
        sourceId: share.sourceId,
        userId: share.userId,
        status: "REVOKED",
      },
      data: {
        status: "ACTIVE",
        epochId: share.epochId,
        shares: share.shares,
        updatedAt: now,
      },
    });
    if (reactivated.count === 0) {
      toInsert.push({
        epochId: share.epochId,
        userId: share.userId,
        pool: share.pool,
        sourceType: share.sourceType,
        sourceId: share.sourceId,
        shares: share.shares,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  if (toInsert.length > 0) {
    await tx.epochShare.createMany({
      data: toInsert,
      skipDuplicates: true,
    });
  }
}

export async function applyReferralActivation(
  tx: Prisma.TransactionClient,
  activation: ReferralActivationPlan | null,
  now: Date,
): Promise<ReferralActivationGrant | null> {
  if (activation === null) {
    return null;
  }
  const referrer = await tx.user.findFirst({
    where: { username: activation.referrerUsername },
    select: { id: true },
  });
  if (!referrer || referrer.id === activation.planterId) {
    return null;
  }
  const claimed =
    activation.field === "referralActivatedAt"
      ? await tx.user.updateMany({
          where: { id: activation.planterId, referralActivatedAt: null },
          data: { referralActivatedAt: now },
        })
      : await tx.user.updateMany({
          where: {
            id: activation.planterId,
            referralSurvivalBonusAt: null,
          },
          data: { referralSurvivalBonusAt: now },
        });
  if (claimed.count !== 1) {
    return null;
  }
  await applyEpochShares(
    tx,
    [
      {
        epochId: activation.epochId,
        userId: referrer.id,
        pool: activation.pool,
        sourceType: activation.sourceType,
        sourceId: activation.sourceId,
        shares: activation.shares,
      },
    ],
    now,
  );
  return {
    referrerUserId: referrer.id,
    referredUserId: activation.planterId,
    sourceType: activation.sourceType,
    shares: activation.shares,
  };
}

export type ReferralRevocationScope = Readonly<{
  planterId: string;
  stage: MilestoneStage;
  treeLocalBountyId: string | null;
}>;

export async function applyEpochShareRevocations(
  tx: Prisma.TransactionClient,
  milestoneId: string,
  now: Date,
  referralScope?: ReferralRevocationScope,
): Promise<number> {
  const revoked = await tx.epochShare.updateMany({
    where: {
      sourceId: milestoneId,
      sourceType: {
        in: [
          "MILESTONE_PLANTING",
          "MILESTONE_90D",
          "MILESTONE_365D",
          "LOCAL_VERIFY",
          "JURY_VERIFY",
        ],
      },
      status: "ACTIVE",
      epoch: { status: "OPEN" },
    },
    data: {
      status: "REVOKED",
      updatedAt: now,
    },
  });
  let revokedCount = revoked.count;

  if (
    referralScope &&
    referralScope.treeLocalBountyId === null &&
    (referralScope.stage === "PLANTING" ||
      referralScope.stage === "SURVIVAL_90D")
  ) {
    const otherAuthentic = await tx.treeMilestone.count({
      where: {
        id: { not: milestoneId },
        stage: referralScope.stage,
        status: "VERIFIED_AUTHENTIC",
        tree: {
          planterId: referralScope.planterId,
          localBountyId: null,
          archivedAt: null,
        },
      },
    });
    if (otherAuthentic === 0) {
      const sourceType =
        referralScope.stage === "PLANTING"
          ? "REFERRAL_ACTIVATE"
          : "REFERRAL_90D";
      const referralRevoked = await tx.epochShare.updateMany({
        where: {
          pool: "REFERRAL",
          sourceType,
          sourceId: referralScope.planterId,
          status: "ACTIVE",
          epoch: { status: "OPEN" },
        },
        data: {
          status: "REVOKED",
          updatedAt: now,
        },
      });
      revokedCount += referralRevoked.count;
      if (referralRevoked.count > 0) {
        await tx.user.updateMany({
          where: { id: referralScope.planterId },
          data:
            referralScope.stage === "PLANTING"
              ? { referralActivatedAt: null }
              : { referralSurvivalBonusAt: null },
        });
      }
    }
  }

  return revokedCount;
}

export async function applyTrancheRewards(
  tx: Prisma.TransactionClient,
  adjustments: readonly BountyTrancheRewardAdjustment[],
  now: Date,
): Promise<void> {
  for (const adjustment of adjustments) {
    const existing = await tx.bountyTrancheReward.findUnique({
      where: {
        localBountyId_userId_stage: {
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
          stage: adjustment.stage,
        },
      },
      select: {
        id: true,
        isClaimed: true,
        treesPlanted: true,
        treesVerified: true,
      },
    });

    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        const next = Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        );
        const data =
          adjustment.field === "treesPlanted"
            ? { treesPlanted: next, updatedAt: now }
            : { treesVerified: next, updatedAt: now };
        await tx.bountyTrancheReward.updateMany({
          where: { id: existing.id, isClaimed: false },
          data,
        });
      } else if (adjustment.createIfMissing) {
        await tx.bountyTrancheReward.create({
          data: {
            localBountyId: adjustment.localBountyId,
            userId: adjustment.userId,
            stage: adjustment.stage,
            treesPlanted:
              adjustment.field === "treesPlanted" ? adjustment.delta : 0,
            treesVerified:
              adjustment.field === "treesVerified" ? adjustment.delta : 0,
            isClaimed: false,
            createdAt: now,
            updatedAt: now,
          },
          select: { id: true },
        });
      }
      continue;
    }

    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      const next = Math.max(
        0,
        existing[adjustment.field] + adjustment.delta,
      );
      const data =
        adjustment.field === "treesPlanted"
          ? { treesPlanted: next, updatedAt: now }
          : { treesVerified: next, updatedAt: now };
      await tx.bountyTrancheReward.updateMany({
        where: { id: existing.id, isClaimed: false },
        data,
      });
    }
  }
}

export async function applyUserPoints(
  tx: Prisma.TransactionClient,
  adjustments: readonly UserPointAdjustment[],
): Promise<void> {
  for (const adjustment of adjustments) {
    if (adjustment.ecosystemDelta === 0 && adjustment.policingDelta === 0) {
      continue;
    }

    const needsFreshBalance =
      adjustment.ecosystemDelta < 0 || adjustment.policingDelta < 0;
    let fresh: UserPointBalance | null = null;
    if (needsFreshBalance) {
      fresh = await tx.user.findUnique({
        where: { id: adjustment.userId },
        select: { points: true, policingPoints: true },
      });
      if (!fresh) {
        continue;
      }
    }

    const data: {
      points?: number | { increment: number };
      policingPoints?: number | { increment: number };
    } = {};

    if (adjustment.ecosystemDelta > 0) {
      data.points = { increment: adjustment.ecosystemDelta };
    } else if (adjustment.ecosystemDelta < 0 && fresh) {
      data.points = Math.max(
        0,
        fresh.points + adjustment.ecosystemDelta,
      );
    }

    if (adjustment.policingDelta > 0) {
      data.policingPoints = { increment: adjustment.policingDelta };
    } else if (adjustment.policingDelta < 0 && fresh) {
      data.policingPoints = Math.max(
        0,
        fresh.policingPoints + adjustment.policingDelta,
      );
    }

    if (Object.keys(data).length === 0) {
      continue;
    }

    await tx.user.updateMany({
      where: { id: adjustment.userId },
      data,
    });
  }
}

export async function applyTreePatch(
  tx: Prisma.TransactionClient,
  treeId: string,
  treePatch: ReportResolutionPlan["treePatch"],
  now: Date,
): Promise<void> {
  const hasTreePatch =
    treePatch.status !== undefined ||
    treePatch.isAuthentic !== undefined ||
    treePatch.archivedAt !== undefined ||
    treePatch.rewardClaimed !== undefined;
  if (!hasTreePatch) {
    return;
  }
  const treeData: {
    status?: ReportResolutionPlan["treePatch"]["status"];
    isAuthentic?: boolean;
    archivedAt?: Date | null;
    rewardClaimed?: boolean;
    updatedAt: Date;
  } = { updatedAt: now };
  if (treePatch.status !== undefined) {
    treeData.status = treePatch.status;
  }
  if (treePatch.isAuthentic !== undefined) {
    treeData.isAuthentic = treePatch.isAuthentic;
  }
  if (treePatch.archivedAt !== undefined) {
    treeData.archivedAt = treePatch.archivedAt;
  }
  if (treePatch.rewardClaimed !== undefined) {
    treeData.rewardClaimed = treePatch.rewardClaimed;
  }
  await tx.tree.update({
    where: { id: treeId },
    data: treeData,
    select: { id: true },
  });
}

export async function applyVerifierRewards(
  tx: Prisma.TransactionClient,
  rewards: readonly VerifierClaimUpdate[],
  now: Date,
): Promise<void> {
  for (const reward of rewards) {
    await tx.treeVerification.updateMany({
      where: {
        id: reward.verificationId,
        verifierId: reward.verifierId,
      },
      data: { rewardClaimed: reward.rewardClaimed, updatedAt: now },
    });
  }
}

export async function applyBountyRewards(
  tx: Prisma.TransactionClient,
  adjustments: readonly BountyRewardAdjustment[],
  now: Date,
): Promise<void> {
  for (const adjustment of adjustments) {
    const existing = await tx.participantReward.findUnique({
      where: {
        bountyRewardId: {
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
        },
      },
      select: {
        id: true,
        isClaimed: true,
        treesPlanted: true,
        treesVerified: true,
      },
    });

    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        const next = Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        );
        const data =
          adjustment.field === "treesPlanted"
            ? { treesPlanted: next, updatedAt: now }
            : { treesVerified: next, updatedAt: now };
        await tx.participantReward.updateMany({
          where: { id: existing.id, isClaimed: false },
          data,
        });
      } else if (adjustment.createIfMissing) {
        await tx.participantReward.create({
          data: {
            localBountyId: adjustment.localBountyId,
            userId: adjustment.userId,
            treesPlanted:
              adjustment.field === "treesPlanted" ? adjustment.delta : 0,
            treesVerified:
              adjustment.field === "treesVerified" ? adjustment.delta : 0,
            isClaimed: false,
            createdAt: now,
            updatedAt: now,
          },
          select: { id: true },
        });
      }
      continue;
    }

    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      const next = Math.max(
        0,
        existing[adjustment.field] + adjustment.delta,
      );
      const data =
        adjustment.field === "treesPlanted"
          ? { treesPlanted: next, updatedAt: now }
          : { treesVerified: next, updatedAt: now };
      await tx.participantReward.updateMany({
        where: { id: existing.id, isClaimed: false },
        data,
      });
    }
  }
}
