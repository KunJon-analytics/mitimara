import type {
  BountyRewardAdjustment,
  EvidenceAuthSnapshot,
  ReportResolutionPlan,
  UserPointAdjustment,
  VerifierClaimUpdate,
} from "../types";
import {
  cloneDate,
  type InMemoryMedia,
  type InMemoryParticipantReward,
  type InMemoryTree,
  type InMemoryTreeReport,
  type InMemoryTreeState,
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
): EvidenceAuthSnapshot {
  return {
    treeId: tree.id,
    planterId: tree.planterId,
    status: tree.status,
    archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
    mediaCount: countTreeMedia(state, tree.id),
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
