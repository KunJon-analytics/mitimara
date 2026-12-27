import { treeLogicConfig } from "@/config/rules";

import type {
  BountyRewardAdjustment,
  EvidenceAuthSnapshot,
  MilestoneSettlementPlan,
  MilestoneSettlementSnapshot,
  ReportResolutionPlan,
  TrustTier,
  UserPointAdjustment,
  VerifierClaimUpdate,
} from "../types";
import {
  clampTrustScore,
  computeEffectiveStake,
  computeTrustTier,
} from "../rules";
import {
  cloneDate,
  type InMemoryMedia,
  type InMemoryMilestoneVerification,
  type InMemoryParticipantReward,
  type InMemoryTree,
  type InMemoryTreeMilestone,
  type InMemoryTreeReport,
  type InMemoryTreeState,
  type InMemoryTreeUser,
  type InMemoryTreeVerification,
} from "./state";
export function countTreeMedia(
  state: InMemoryTreeState,
  treeId: string,
): number {
  let count = 0;
  for (const item of state.media.values()) {
    if (item.treeId === treeId) {
      count += 1;
    }
  }
  return count;
}

export function buildEvidenceSnapshot(
  state: InMemoryTreeState,
  tree: InMemoryTree,
  now: Date = new Date(),
): EvidenceAuthSnapshot {
  const hasUploadableMilestone = treeMilestones(state, tree.id).some(
    (milestone) => {
      if (
        milestone.status !== "AWAITING_EVIDENCE" &&
        milestone.status !== "AI_REJECTED"
      ) {
        return false;
      }
      if (milestone.status === "AI_REJECTED") {
        return !milestone.aiReuploadUsed;
      }
      const opensOk =
        milestone.windowOpensAt === null ||
        milestone.windowOpensAt.getTime() <= now.getTime();
      const closesOk =
        milestone.windowClosesAt === null ||
        milestone.windowClosesAt.getTime() >= now.getTime();
      if (!opensOk || !closesOk) {
        return false;
      }
      const imageCount = [...state.media.values()].filter(
        (item) =>
          item.milestoneId === milestone.id && item.type === "IMAGE",
      ).length;
      return imageCount < treeLogicConfig.maxNoOfTreeEvidences;
    },
  );
  return {
    treeId: tree.id,
    planterId: tree.planterId,
    status: tree.status,
    archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
    mediaCount: countTreeMedia(state, tree.id),
    hasUploadableMilestone,
  };
}

export function findReportByTreeId(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeReport | undefined {
  for (const report of state.reports.values()) {
    if (report.treeId === treeId) {
      return report;
    }
  }
  return undefined;
}

export function findPendingReportByTreeId(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeReport | undefined {
  for (const report of state.reports.values()) {
    if (report.treeId === treeId && report.status === "PENDING") {
      return report;
    }
  }
  return undefined;
}

export function treeMilestones(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeMilestone[] {
  return [...state.milestones.values()]
    .filter((milestone) => milestone.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function milestoneVerificationsFor(
  state: InMemoryTreeState,
  milestoneId: string,
): InMemoryMilestoneVerification[] {
  return [...state.milestoneVerifications.values()]
    .filter((verification) => verification.milestoneId === milestoneId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function treeMilestoneVerifications(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryMilestoneVerification[] {
  const milestoneIds = new Set(
    treeMilestones(state, treeId).map((milestone) => milestone.id),
  );
  return [...state.milestoneVerifications.values()]
    .filter((verification) => milestoneIds.has(verification.milestoneId))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function countVerifiedMilestonesForTree(
  state: InMemoryTreeState,
  treeId: string,
): number {
  let count = 0;
  for (const milestone of state.milestones.values()) {
    if (
      milestone.treeId === treeId &&
      (milestone.status === "VERIFIED_AUTHENTIC" ||
        milestone.status === "VERIFIED_FAKE")
    ) {
      count += 1;
    }
  }
  return count;
}

export function userTrustTier(user: InMemoryTreeUser): TrustTier {
  return user.trustTier ?? "SEEDLING";
}

export function userEffectiveStake(
  user: InMemoryTreeUser,
  baseStake: number,
): number {
  return computeEffectiveStake(baseStake, userTrustTier(user));
}

export function countVerifiedTreesForUser(
  state: InMemoryTreeState,
  userId: string,
): number {
  let count = 0;
  for (const tree of state.trees.values()) {
    if (
      tree.planterId === userId &&
      tree.isAuthentic &&
      (tree.status === "ESTABLISHED" || tree.status === "MATURED")
    ) {
      count += 1;
    }
  }
  return count;
}

export function applyUserTrustUpdates(
  state: InMemoryTreeState,
  updates: readonly Readonly<{ userId: string; delta: number }>[],
  verificationIncrements:
    | ReadonlyMap<string, Readonly<{ accurate: number; total: number }>>
    | undefined,
  now: Date,
): void {
  for (const update of updates) {
    const user = state.users.get(update.userId);
    if (!user) {
      continue;
    }
    const increment = verificationIncrements?.get(update.userId);
    const nextScore = clampTrustScore((user.trustScore ?? 40) + update.delta);
    const accurate = (user.accurateVerifications ?? 0) + (increment?.accurate ?? 0);
    const total = (user.totalVerifications ?? 0) + (increment?.total ?? 0);
    const trustTier = computeTrustTier({
      trustScore: nextScore,
      accurateVerifications: accurate,
      totalVerifications: total,
      verifiedTrees: countVerifiedTreesForUser(state, user.id),
      accountCreatedAt: user.createdAt ?? new Date(0),
      stewardSuspendedUntil: user.stewardSuspendedUntil ?? null,
      now,
    });
    state.users.set(user.id, {
      ...user,
      trustScore: nextScore,
      trustTier,
      accurateVerifications: accurate,
      totalVerifications: total,
    });
  }
}

export function applyMilestoneSettlementPlan(
  state: InMemoryTreeState,
  plan: MilestoneSettlementPlan,
  snapshot: MilestoneSettlementSnapshot,
  now: Date,
): void {
  const milestone = state.milestones.get(plan.milestoneId);
  if (milestone) {
    state.milestones.set(milestone.id, {
      ...milestone,
      status: plan.milestonePatch.status,
      verifiedAt: cloneDate(plan.milestonePatch.verifiedAt),
      updatedAt: cloneDate(now),
    });
  }

  const tree = state.trees.get(plan.treeId);
  const treePatch = plan.treePatch;
  const hasTreePatch =
    treePatch.status !== undefined ||
    treePatch.isAuthentic !== undefined ||
    treePatch.dateVerified !== undefined;
  if (tree && hasTreePatch) {
    state.trees.set(tree.id, {
      ...tree,
      ...(treePatch.status !== undefined ? { status: treePatch.status } : {}),
      ...(treePatch.isAuthentic !== undefined
        ? { isAuthentic: treePatch.isAuthentic }
        : {}),
      ...(treePatch.dateVerified !== undefined
        ? {
            dateVerified:
              treePatch.dateVerified === null
                ? null
                : cloneDate(treePatch.dateVerified),
          }
        : {}),
      updatedAt: cloneDate(now),
    });
  }

  applyUserPoints(state, plan.userPoints);
  for (const reward of plan.verifierRewards) {
    const verification = state.milestoneVerifications.get(
      reward.verificationId,
    );
    if (!verification || verification.verifierId !== reward.verifierId) {
      continue;
    }
    state.milestoneVerifications.set(verification.id, {
      ...verification,
      rewardSettled: reward.rewardSettled,
      updatedAt: cloneDate(now),
    });
  }
  applyBountyRewards(state, plan.bountyRewards, now);

  const authentic = snapshot.milestone.status === "VERIFIED_AUTHENTIC";
  const increments = new Map<string, { accurate: number; total: number }>();
  for (const verification of snapshot.verifications) {
    if (verification.rewardSettled) {
      continue;
    }
    const current = increments.get(verification.verifierId) ?? {
      accurate: 0,
      total: 0,
    };
    current.total += 1;
    if (verification.treeIsAuthentic === authentic) {
      current.accurate += 1;
    }
    increments.set(verification.verifierId, current);
  }
  applyUserTrustUpdates(state, plan.trustUpdates, increments, now);
}

export function buildMilestoneSettlementSnapshot(
  state: InMemoryTreeState,
  milestone: InMemoryTreeMilestone,
  tree: InMemoryTree,
  outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE",
): MilestoneSettlementSnapshot {
  const planterReward =
    tree.localBountyId !== null
      ? findReward(state, tree.localBountyId, tree.planterId)
      : undefined;
  return {
    milestone: {
      id: milestone.id,
      treeId: milestone.treeId,
      stage: milestone.stage,
      status: outcome,
    },
    tree: {
      id: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      isAuthentic: tree.isAuthentic,
      dateVerified: tree.dateVerified ? cloneDate(tree.dateVerified) : null,
      localBountyId: tree.localBountyId,
      planterBountyReward: planterReward
        ? { isClaimed: planterReward.isClaimed }
        : null,
    },
    verifications: milestoneVerificationsFor(state, milestone.id).map(
      (verification) => {
        const reward =
          tree.localBountyId !== null
            ? findReward(state, tree.localBountyId, verification.verifierId)
            : undefined;
        return {
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          channel: verification.channel,
          rewardSettled: verification.rewardSettled,
          bountyReward: reward ? { isClaimed: reward.isClaimed } : null,
        };
      },
    ),
  };
}

export function findReward(
  state: InMemoryTreeState,
  localBountyId: string,
  userId: string,
): InMemoryParticipantReward | undefined {
  for (const reward of state.participantRewards.values()) {
    if (
      reward.localBountyId === localBountyId &&
      reward.userId === userId
    ) {
      return reward;
    }
  }
  return undefined;
}

export function treeVerifications(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeVerification[] {
  return [...state.verifications.values()]
    .filter((verification) => verification.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function treeMediaEvidence(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryMedia[] {
  return [...state.media.values()]
    .filter((item) => item.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function applyUserPoints(
  state: InMemoryTreeState,
  adjustments: readonly UserPointAdjustment[],
): void {
  for (const adjustment of adjustments) {
    const user = state.users.get(adjustment.userId);
    if (!user) {
      continue;
    }
    state.users.set(user.id, {
      ...user,
      points: Math.max(0, user.points + adjustment.ecosystemDelta),
      policingPoints: Math.max(
        0,
        user.policingPoints + adjustment.policingDelta,
      ),
    });
  }
}

export function applyVerifierRewards(
  state: InMemoryTreeState,
  rewards: readonly VerifierClaimUpdate[],
  now: Date,
): void {
  for (const reward of rewards) {
    const verification = state.verifications.get(reward.verificationId);
    if (!verification || verification.verifierId !== reward.verifierId) {
      continue;
    }
    state.verifications.set(verification.id, {
      ...verification,
      rewardClaimed: reward.rewardClaimed,
      updatedAt: cloneDate(now),
    });
  }
}

export function applyBountyRewards(
  state: InMemoryTreeState,
  adjustments: readonly BountyRewardAdjustment[],
  now: Date,
): void {
  for (const adjustment of adjustments) {
    const existing = findReward(state, 
      adjustment.localBountyId,
      adjustment.userId,
    );

    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        state.participantRewards.set(existing.id, {
          ...existing,
          [adjustment.field]: Math.max(
            0,
            existing[adjustment.field] + adjustment.delta,
          ),
          updatedAt: cloneDate(now),
        });
      } else if (adjustment.createIfMissing) {
        const id = state.nextId("reward", (candidate) =>
          state.participantRewards.has(candidate),
        );
        state.participantRewards.set(id, {
          id,
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
          treesPlanted:
            adjustment.field === "treesPlanted" ? adjustment.delta : 0,
          treesVerified:
            adjustment.field === "treesVerified" ? adjustment.delta : 0,
          isClaimed: false,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
      }
      continue;
    }

    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      state.participantRewards.set(existing.id, {
        ...existing,
        [adjustment.field]: Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        ),
        updatedAt: cloneDate(now),
      });
    }
  }
}

export function applyReportResolutionPlan(
  state: InMemoryTreeState,
  plan: ReportResolutionPlan,
  tree: InMemoryTree,
  now: Date,
): void {
  const hasTreePatch =
    plan.treePatch.isAuthentic !== undefined ||
    plan.treePatch.archivedAt !== undefined ||
    plan.treePatch.rewardClaimed !== undefined;

  if (hasTreePatch) {
    const updated: InMemoryTree = {
      ...tree,
      updatedAt: cloneDate(now),
    };
    if (plan.treePatch.isAuthentic !== undefined) {
      updated.isAuthentic = plan.treePatch.isAuthentic;
    }
    if (plan.treePatch.archivedAt !== undefined) {
      updated.archivedAt =
        plan.treePatch.archivedAt === null
          ? null
          : cloneDate(plan.treePatch.archivedAt);
    }
    if (plan.treePatch.rewardClaimed !== undefined) {
      updated.rewardClaimed = plan.treePatch.rewardClaimed;
    }
    state.trees.set(updated.id, updated);
  }

  applyUserPoints(state, plan.userPoints);
  applyVerifierRewards(state, plan.verifierRewards, now);
  applyBountyRewards(state, plan.bountyRewards, now);

  const logId = state.nextId("admin-log", (candidate) => state.adminLogs.has(candidate));
  state.adminLogs.set(logId, {
    id: logId,
    action: plan.adminLog.action,
    reason: plan.adminLog.reason,
    admin: plan.adminLog.admin,
    createdAt: cloneDate(now),
    updatedAt: cloneDate(now),
  });
}
