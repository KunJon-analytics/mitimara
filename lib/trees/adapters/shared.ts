import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
} from "../rules";
import type {
  BountyRewardAdjustment,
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
    treePatch.isAuthentic !== undefined ||
    treePatch.archivedAt !== undefined ||
    treePatch.rewardClaimed !== undefined;
  if (!hasTreePatch) {
    return;
  }
  const treeData: {
    isAuthentic?: boolean;
    archivedAt?: Date | null;
    rewardClaimed?: boolean;
    updatedAt: Date;
  } = { updatedAt: now };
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
