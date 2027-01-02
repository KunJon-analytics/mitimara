import type { Prisma } from "@/generated/prisma/client";
import type { NotificationTriggerPayload } from "@/lib/notifications/triggers";

import { clampTrustScore, computeTrustTier } from "../rules";
import type {
  MilestoneSettlementPlan,
  MilestoneSettlementSnapshot,
  MilestoneSettlementTrustUpdate,
  MilestoneVerifierSettlement,
  ReferralActivationGrant,
  UserPointAdjustment,
} from "../types";
import { applyAdoptionMilestoneSettlementHooks } from "./adoption-settlement";
import {
  applyBountyRewards,
  applyEpochShares,
  applyReferralActivation,
  applyTrancheRewards,
  applyUserPoints,
} from "./shared";

type Tx = Prisma.TransactionClient;

export type VerificationCountIncrement = Readonly<{
  accurate: number;
  total: number;
}>;

export async function applyMilestoneVerifierRewards(
  tx: Tx,
  rewards: readonly MilestoneVerifierSettlement[],
  now: Date,
): Promise<void> {
  for (const reward of rewards) {
    await tx.milestoneVerification.updateMany({
      where: {
        id: reward.verificationId,
        verifierId: reward.verifierId,
      },
      data: { rewardSettled: reward.rewardSettled, updatedAt: now },
    });
  }
}

export async function applyMilestoneTreePatch(
  tx: Tx,
  treeId: string,
  treePatch: MilestoneSettlementPlan["treePatch"],
  now: Date,
): Promise<void> {
  const treeData: {
    status?: MilestoneSettlementPlan["treePatch"]["status"];
    isAuthentic?: boolean;
    dateVerified?: Date | null;
    updatedAt: Date;
  } = { updatedAt: now };
  let hasPatch = false;
  if (treePatch.status !== undefined) {
    treeData.status = treePatch.status;
    hasPatch = true;
  }
  if (treePatch.isAuthentic !== undefined) {
    treeData.isAuthentic = treePatch.isAuthentic;
    hasPatch = true;
  }
  if (treePatch.dateVerified !== undefined) {
    treeData.dateVerified = treePatch.dateVerified;
    hasPatch = true;
  }
  if (!hasPatch) {
    return;
  }
  await tx.tree.update({
    where: { id: treeId },
    data: treeData,
    select: { id: true },
  });
}

export function buildVerificationCountIncrements(
  snapshot: MilestoneSettlementSnapshot,
  authentic: boolean,
): Map<string, VerificationCountIncrement> {
  const increments = new Map<string, VerificationCountIncrement>();
  for (const verification of snapshot.verifications) {
    if (verification.rewardSettled) {
      continue;
    }
    const current = increments.get(verification.verifierId) ?? {
      accurate: 0,
      total: 0,
    };
    increments.set(verification.verifierId, {
      accurate:
        current.accurate +
        (verification.treeIsAuthentic === authentic ? 1 : 0),
      total: current.total + 1,
    });
  }
  return increments;
}

export async function applyUserTrustUpdates(
  tx: Tx,
  updates: readonly MilestoneSettlementTrustUpdate[],
  increments: ReadonlyMap<string, VerificationCountIncrement> | null,
  now: Date,
): Promise<void> {
  for (const update of updates) {
    const user = await tx.user.findUnique({
      where: { id: update.userId },
      select: {
        id: true,
        trustScore: true,
        trustTier: true,
        accurateVerifications: true,
        totalVerifications: true,
        stewardSuspendedUntil: true,
        createdAt: true,
      },
    });
    if (!user) {
      continue;
    }
    const verifiedTrees = await tx.tree.count({
      where: {
        planterId: user.id,
        isAuthentic: true,
        status: { in: ["ESTABLISHED", "MATURED"] },
      },
    });
    const nextScore = clampTrustScore((user.trustScore ?? 40) + update.delta);
    const increment = increments?.get(user.id);
    const accurate =
      (user.accurateVerifications ?? 0) + (increment?.accurate ?? 0);
    const total = (user.totalVerifications ?? 0) + (increment?.total ?? 0);
    const trustTier = computeTrustTier({
      trustScore: nextScore,
      accurateVerifications: accurate,
      totalVerifications: total,
      verifiedTrees,
      accountCreatedAt: user.createdAt ?? new Date(0),
      stewardSuspendedUntil: user.stewardSuspendedUntil ?? null,
      now,
    });
    await tx.user.updateMany({
      where: { id: user.id },
      data: {
        trustScore: nextScore,
        trustTier,
        accurateVerifications: accurate,
        totalVerifications: total,
      },
    });
  }
}

export type MilestoneSettlementApplication = Readonly<{
  referralActivation: ReferralActivationGrant | null;
  adoptionNotifications: NotificationTriggerPayload[];
}>;

export async function applyMilestoneSettlementPlan(
  tx: Tx,
  plan: MilestoneSettlementPlan,
  snapshot: MilestoneSettlementSnapshot,
  now: Date,
): Promise<MilestoneSettlementApplication> {
  await applyMilestoneTreePatch(tx, plan.treeId, plan.treePatch, now);

  const userPoints: readonly UserPointAdjustment[] = plan.userPoints;
  await applyUserPoints(tx, userPoints);
  await applyMilestoneVerifierRewards(tx, plan.verifierRewards, now);
  await applyBountyRewards(tx, plan.bountyRewards, now);
  await applyTrancheRewards(tx, plan.trancheRewards, now);
  await applyEpochShares(tx, plan.epochShares, now);
  const referralActivation = await applyReferralActivation(
    tx,
    plan.referralActivation,
    now,
  );

  const authentic = snapshot.milestone.status === "VERIFIED_AUTHENTIC";
  const increments = buildVerificationCountIncrements(snapshot, authentic);
  await applyUserTrustUpdates(tx, plan.trustUpdates, increments, now);

  const adoptionNotifications = await applyAdoptionMilestoneSettlementHooks(
    tx,
    {
      treeId: plan.treeId,
      stage: snapshot.milestone.stage,
      outcome: snapshot.milestone.status,
      now,
    },
  );

  return { referralActivation, adoptionNotifications };
}
