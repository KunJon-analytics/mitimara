import type { Prisma } from "@/generated/prisma/client";
import type { MilestoneStage } from "@/generated/prisma/enums";
import {
  buildAdoptedTreeSurvivalNotification,
  buildAdoptionBonusAvailableNotification,
  type NotificationTriggerPayload,
} from "@/lib/notifications/triggers";
import { STROOP_SCALE, floorToStroops } from "@/lib/payments/rules/u2a";
import { TREE_REWARD_POT_NAME } from "@/lib/pots/constants";

type Tx = Prisma.TransactionClient;

function hasAdoptionRewardDelegate(tx: Tx): boolean {
  const candidate = tx as unknown as {
    adoptionSurvivalReward?: { findMany?: unknown; updateMany?: unknown };
  };
  return (
    typeof candidate.adoptionSurvivalReward?.findMany === "function" &&
    typeof candidate.adoptionSurvivalReward?.updateMany === "function"
  );
}

function toStroops(amount: number): number {
  return Math.round(floorToStroops(amount) * STROOP_SCALE);
}

export async function applyAdoptionMilestoneSettlementHooks(
  tx: Tx,
  input: Readonly<{
    treeId: string;
    stage: MilestoneStage;
    outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
    now: Date;
  }>,
): Promise<NotificationTriggerPayload[]> {
  if (input.outcome === "VERIFIED_FAKE") {
    await sweepTreeAdoptionRewards(tx, {
      treeId: input.treeId,
      now: input.now,
    });
    return [];
  }

  if (input.stage !== "SURVIVAL_90D" && input.stage !== "SURVIVAL_365D") {
    return [];
  }

  if (!hasAdoptionRewardDelegate(tx)) {
    return [];
  }

  const rewards = await tx.adoptionSurvivalReward.findMany({
    where: {
      treeId: input.treeId,
      stage: input.stage,
      status: "LOCKED",
    },
    select: {
      id: true,
      adoptionId: true,
      planterUserId: true,
      amountPi: true,
      adoption: { select: { adopterUserId: true } },
    },
    orderBy: { id: "asc" },
  });
  if (rewards.length === 0) {
    return [];
  }

  const updated = await tx.adoptionSurvivalReward.updateMany({
    where: {
      treeId: input.treeId,
      stage: input.stage,
      status: "LOCKED",
    },
    data: {
      status: "CLAIMABLE",
      unlockedAt: input.now,
    },
  });
  if (updated.count !== rewards.length) {
    throw new Error("Adoption rewards changed during survival unlock");
  }

  const tree = await tx.tree.findUnique({
    where: { id: input.treeId },
    select: { code: true, speciesName: true },
  });
  const treeName =
    tree?.speciesName?.trim() || tree?.code || input.treeId;

  const notifications: NotificationTriggerPayload[] = [];
  let totalStroops = 0;
  let planterUserId = rewards[0].planterUserId;

  for (const reward of rewards) {
    totalStroops += toStroops(reward.amountPi);
    planterUserId = reward.planterUserId;
    notifications.push(
      buildAdoptedTreeSurvivalNotification({
        userId: reward.adoption.adopterUserId,
        adoptionId: reward.adoptionId,
        treeId: input.treeId,
        treeName,
        stage: input.stage,
      }),
    );
  }

  if (rewards.length > 0) {
    notifications.push(
      buildAdoptionBonusAvailableNotification({
        userId: planterUserId,
        treeId: input.treeId,
        treeName,
        stage: input.stage,
        totalBonusPi: totalStroops / STROOP_SCALE,
      }),
    );
  }

  return notifications;
}

async function sweepLockedRewards(
  tx: Tx,
  locked: readonly Readonly<{ id: string; amountPi: number }>[],
  where: Record<string, unknown>,
  now: Date,
): Promise<{ sweptPi: number }> {
  if (locked.length === 0) {
    return { sweptPi: 0 };
  }

  let totalStroops = 0;
  for (const reward of locked) {
    totalStroops += toStroops(reward.amountPi);
  }
  const sweptPi = totalStroops / STROOP_SCALE;

  const updated = await tx.adoptionSurvivalReward.updateMany({
    where,
    data: { status: "SWEPT_TO_POTS", sweptAt: now },
  });
  if (updated.count !== locked.length) {
    throw new Error("Adoption rewards changed during failure sweep");
  }

  if (sweptPi > 0) {
    const potDelegate = (
      tx as unknown as {
        pot?: { updateMany?: (args: unknown) => Promise<{ count: number }> };
      }
    ).pot;
    if (typeof potDelegate?.updateMany !== "function") {
      throw new Error(
        `Pot delegate is missing while sweeping adoption rewards to "${TREE_REWARD_POT_NAME}"`,
      );
    }
    const potUpdated = await potDelegate.updateMany({
      where: { name: TREE_REWARD_POT_NAME },
      data: { balance: { increment: sweptPi } },
    });
    if (potUpdated.count !== 1) {
      throw new Error(
        `Tree reward pot "${TREE_REWARD_POT_NAME}" not found while sweeping adoption rewards`,
      );
    }
  }

  return { sweptPi };
}

export async function sweepTreeAdoptionRewards(
  tx: Tx,
  input: Readonly<{ treeId: string; now: Date }>,
): Promise<{ sweptPi: number }> {
  if (!hasAdoptionRewardDelegate(tx)) {
    return { sweptPi: 0 };
  }
  const locked = await tx.adoptionSurvivalReward.findMany({
    where: { treeId: input.treeId, status: "LOCKED" },
    select: { id: true, amountPi: true },
    orderBy: { id: "asc" },
  });
  return sweepLockedRewards(
    tx,
    locked,
    { treeId: input.treeId, status: "LOCKED" },
    input.now,
  );
}

export async function sweepArchivedTreeAdoptionRewards(
  tx: Tx,
  input: Readonly<{ now: Date }>,
): Promise<{ sweptPi: number }> {
  if (!hasAdoptionRewardDelegate(tx)) {
    return { sweptPi: 0 };
  }
  const locked = await tx.adoptionSurvivalReward.findMany({
    where: {
      status: "LOCKED",
      tree: { archivedAt: { not: null } },
    },
    select: { id: true, amountPi: true },
    orderBy: { id: "asc" },
  });
  if (locked.length === 0) {
    return { sweptPi: 0 };
  }
  return sweepLockedRewards(
    tx,
    locked,
    {
      id: { in: locked.map((reward) => reward.id) },
      status: "LOCKED",
    },
    input.now,
  );
}
