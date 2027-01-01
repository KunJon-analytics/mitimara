import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
  getLocalVerifyShareWeight,
  trustTierConfig,
} from "@/config/rules";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";

import type {
  AdminLogEntry,
  BountyRewardAdjustment,
  BountyTrancheRewardAdjustment,
  EpochShareMint,
  MilestoneStage,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  TreeStatus,
  UserPointAdjustment,
  VerificationMaturityPlan,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "../types";
import { computeSoftCappedRefill } from "./milestones";

function resolveRestoredTreeStatus(
  snapshot: ReportResolutionSnapshot,
  resolution: "AGREED" | "DECLINED",
  nextTreeIsAuthentic: boolean,
  targetWasAuthentic: boolean,
  isSurvivalMilestone: boolean,
): TreeStatus | undefined {
  if (snapshot.tree.status !== "FLAGGED" && !isSurvivalMilestone) {
    return undefined;
  }
  const milestones = snapshot.tree.milestones ?? [];
  const hasLegacyGrandfathered = milestones.some(
    (milestone) => milestone.legacyGrandfathered,
  );
  const nextTargetIsAuthentic =
    resolution === "AGREED" ? !targetWasAuthentic : targetWasAuthentic;
  const hasSurvival365Authentic =
    snapshot.report.milestoneStage === "SURVIVAL_365D"
      ? nextTargetIsAuthentic
      : milestones.some(
          (milestone) =>
            milestone.stage === "SURVIVAL_365D" &&
            milestone.status === "VERIFIED_AUTHENTIC",
        );
  if (
    !nextTreeIsAuthentic ||
    hasLegacyGrandfathered ||
    (!isSurvivalMilestone && milestones.length === 0) ||
    hasSurvival365Authentic
  ) {
    return "MATURED";
  }
  return "ESTABLISHED";
}

export function getAdditionalReversalStages(
  reportMilestoneId: string | null,
  targetStage: MilestoneStage,
): MilestoneStage[] {
  if (reportMilestoneId === null) {
    return (["PLANTING", "SURVIVAL_90D", "SURVIVAL_365D"] as const).filter(
      (stage) => stage !== targetStage,
    );
  }
  if (targetStage === "PLANTING") {
    return ["SURVIVAL_90D", "SURVIVAL_365D"];
  }
  if (targetStage === "SURVIVAL_90D") {
    return ["SURVIVAL_365D"];
  }
  return [];
}

function clampDecrement(currentPoints: number, magnitude: number): number {
  const safeCurrent = Number.isFinite(currentPoints)
    ? Math.max(0, currentPoints)
    : 0;
  if (safeCurrent <= 0 || magnitude <= 0) {
    return 0;
  }
  return -Math.min(safeCurrent, magnitude);
}

export function planVerificationMaturity(
  snapshot: VerificationMaturitySnapshot,
): VerificationMaturityPlan | null {
  const { tree } = snapshot;

  if (tree.status !== "VERIFIED") {
    return null;
  }

  const userPoints: UserPointAdjustment[] = [];
  const verifierRewards: VerifierClaimUpdate[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];
  const isQuickPlanting = tree.bountyMode !== "SURVIVAL_ESCROW";

  if (tree.isAuthentic) {
    const planterReward = computeSoftCappedRefill({
      postDebitPoints: tree.planterPoints ?? 0,
      stakeRefund: 0,
      activityRefill: PLANTER_ECOSYSTEM_REWARD,
    });
    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: planterReward,
      policingDelta: 0,
    });

    if (
      isQuickPlanting &&
      tree.localBountyId !== null &&
      tree.planterBountyReward?.isClaimed !== true
    ) {
      bountyRewards.push({
        userId: tree.planterId,
        localBountyId: tree.localBountyId,
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      });
    }
  }

  for (const verification of snapshot.verifications) {
    const isWinner = verification.treeIsAuthentic === tree.isAuthentic;
    if (!isWinner) {
      continue;
    }

    const verifierReward = computeSoftCappedRefill({
      postDebitPoints: verification.verifierPoints ?? 0,
      stakeRefund: 0,
      activityRefill: VERIFIER_ECOSYSTEM_REWARD,
    });
    userPoints.push({
      userId: verification.verifierId,
      ecosystemDelta: verifierReward,
      policingDelta: 0,
    });
    verifierRewards.push({
      verificationId: verification.id,
      verifierId: verification.verifierId,
      rewardClaimed: true,
    });

    if (
      isQuickPlanting &&
      tree.localBountyId !== null &&
      verification.bountyReward?.isClaimed !== true
    ) {
      bountyRewards.push({
        userId: verification.verifierId,
        localBountyId: tree.localBountyId,
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      });
    }
  }

  return {
    treeId: tree.id,
    status: "MATURED",
    treeIsAuthentic: tree.isAuthentic,
    treeRewardClaimed: tree.isAuthentic,
    userPoints,
    verifierRewards,
    bountyRewards,
  };
}

export type ReportResolutionTrustInput = Readonly<{
  resolution: "AGREED" | "DECLINED";
  reporterId: string;
  milestone: Readonly<{
    id: string;
    status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  }> | null;
  verifications: readonly Readonly<{
    verifierId: string;
    treeIsAuthentic: boolean;
  }>[];
}>;

export type ReportResolutionTrustPlan = Readonly<{
  reporterDelta: number;
  milestoneFlip: Readonly<{
    milestoneId: string;
    nextStatus: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  }> | null;
  verifierUpdates: readonly Readonly<{ userId: string; delta: number }>[];
}>;

export function planReportResolutionTrust(
  input: ReportResolutionTrustInput,
): ReportResolutionTrustPlan {
  const { deltas } = trustTierConfig;
  const reporterDelta =
    input.resolution === "AGREED"
      ? deltas.reportUpheldReporter
      : deltas.reportDeclinedReporter;

  if (input.resolution !== "AGREED" || input.milestone === null) {
    return { reporterDelta, milestoneFlip: null, verifierUpdates: [] };
  }

  const nextStatus: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" =
    input.milestone.status === "VERIFIED_AUTHENTIC"
      ? "VERIFIED_FAKE"
      : "VERIFIED_AUTHENTIC";
  const nextIsAuthentic = nextStatus === "VERIFIED_AUTHENTIC";
  const verifierUpdates = input.verifications.map((verification) => ({
    userId: verification.verifierId,
    delta:
      verification.treeIsAuthentic === nextIsAuthentic
        ? deltas.verificationMatch
        : deltas.verificationMiss,
  }));

  return {
    reporterDelta,
    milestoneFlip: { milestoneId: input.milestone.id, nextStatus },
    verifierUpdates,
  };
}

export function planReportResolution(
  snapshot: ReportResolutionSnapshot,
  resolution: "AGREED" | "DECLINED",
  adminUsername: string,
  notes: string,
  now: Date,
): ReportResolutionPlan {
  const { report, tree } = snapshot;
  const shareWeights = resolveEpochWorkWeights(snapshot.openEpochWeights);
  const treeWasAuthentic = tree.isAuthentic;

  const adminLog: AdminLogEntry = {
    action: `REPORT_RESOLUTION_${report.id}`,
    reason: notes,
    admin: adminUsername,
  };

  const userPoints: UserPointAdjustment[] = [];
  const verifierRewards: VerifierClaimUpdate[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];
  const trancheRewards: BountyTrancheRewardAdjustment[] = [];
  const epochShares: EpochShareMint[] = [];
  const openEpochId = snapshot.openEpochId ?? null;
  const milestoneStage = snapshot.report.milestoneStage ?? null;
  const isSurvivalMilestone =
    milestoneStage === "SURVIVAL_90D" ||
    milestoneStage === "SURVIVAL_365D";
  const targetWasAuthentic =
    snapshot.report.milestoneStatus != null
      ? snapshot.report.milestoneStatus === "VERIFIED_AUTHENTIC"
      : treeWasAuthentic;
  const bountyMode = tree.bountyMode ?? "QUICK_PLANTING";
  const isQuickPlanting = bountyMode === "QUICK_PLANTING";
  const isSurvivalEscrow = bountyMode === "SURVIVAL_ESCROW";
  const trancheVerifications =
    snapshot.milestoneVerifications ?? snapshot.verifications;
  const nextTreeIsAuthentic = isSurvivalMilestone
    ? treeWasAuthentic
    : resolution === "AGREED"
      ? !treeWasAuthentic
      : treeWasAuthentic;
  const restoredStatus = resolveRestoredTreeStatus(
    snapshot,
    resolution,
    nextTreeIsAuthentic,
    targetWasAuthentic,
    isSurvivalMilestone,
  );
  let treePatch: ReportResolutionPlan["treePatch"] = {};

  if (resolution === "DECLINED") {
    if (!isSurvivalMilestone && !targetWasAuthentic) {
      treePatch = { archivedAt: now };
    }
    if (restoredStatus !== undefined) {
      treePatch = { ...treePatch, status: restoredStatus };
    }
  } else if (!targetWasAuthentic) {
    // AGREED + FAKE: restore the contested target as REAL.
    treePatch = isSurvivalMilestone
      ? restoredStatus !== undefined
        ? { status: restoredStatus }
        : {}
      : {
          isAuthentic: true,
          archivedAt: null,
          rewardClaimed: true,
          ...(restoredStatus !== undefined ? { status: restoredStatus } : {}),
        };

    const planterReward = computeSoftCappedRefill({
      postDebitPoints: tree.planterPoints,
      stakeRefund: 0,
      activityRefill: PLANTER_ECOSYSTEM_REWARD,
    });
    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: planterReward,
      policingDelta:
        report.reporterId === tree.planterId ? MIN_POLICING_POINTS : 0,
    });

    if (
      tree.localBountyId === null &&
      openEpochId !== null &&
      milestoneStage !== null &&
      report.milestoneId != null
    ) {
      const sourceType =
        milestoneStage === "PLANTING"
          ? "MILESTONE_PLANTING"
          : milestoneStage === "SURVIVAL_90D"
            ? "MILESTONE_90D"
            : "MILESTONE_365D";
      const shares =
        milestoneStage === "PLANTING"
          ? shareWeights.planting
          : milestoneStage === "SURVIVAL_90D"
            ? shareWeights.survival90d
            : shareWeights.survival365d;
      epochShares.push({
        epochId: openEpochId,
        userId: tree.planterId,
        pool: "WORK",
        sourceType,
        sourceId: report.milestoneId,
        shares,
      });
      for (const verification of snapshot.milestoneVerifications ?? []) {
        if (!verification.treeIsAuthentic) {
          continue;
        }
        const isJury = verification.channel === "STEWARD_JURY";
        epochShares.push({
          epochId: openEpochId,
          userId: verification.verifierId,
          pool: "WORK",
          sourceType: isJury ? "JURY_VERIFY" : "LOCAL_VERIFY",
          sourceId: report.milestoneId,
          shares: isJury
            ? shareWeights.juryVerify
            : getLocalVerifyShareWeight(milestoneStage, shareWeights),
        });
      }
    }

    if (tree.localBountyId !== null) {
      if (
        isQuickPlanting &&
        !isSurvivalMilestone &&
        tree.planterBountyReward?.isClaimed !== true
      ) {
        bountyRewards.push({
          userId: tree.planterId,
          localBountyId: tree.localBountyId,
          field: "treesPlanted",
          delta: 1,
          createIfMissing: true,
        });
      }
      if (
        isSurvivalEscrow &&
        milestoneStage !== null &&
        tree.planterTrancheReward?.isClaimed !== true
      ) {
        trancheRewards.push({
          userId: tree.planterId,
          localBountyId: tree.localBountyId,
          stage: milestoneStage,
          field: "treesPlanted",
          delta: 1,
          createIfMissing: true,
        });
      }
    }

    for (const verification of snapshot.verifications) {
      if (verification.treeIsAuthentic) {
        const verifierReward = computeSoftCappedRefill({
          postDebitPoints: verification.verifierPoints,
          stakeRefund: 0,
          activityRefill: VERIFIER_ECOSYSTEM_REWARD,
        });
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: verifierReward,
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: true,
        });

        if (
          isQuickPlanting &&
          !isSurvivalMilestone &&
          tree.localBountyId !== null &&
          verification.bountyReward?.isClaimed !== true
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: 1,
            createIfMissing: true,
          });
        }
      } else {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: clampDecrement(
            verification.verifierPoints,
            VERIFIER_ECOSYSTEM_REWARD,
          ),
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: false,
        });

        if (
          isQuickPlanting &&
          !isSurvivalMilestone &&
          tree.localBountyId !== null &&
          verification.bountyReward !== null &&
          !verification.bountyReward.isClaimed &&
          verification.bountyReward.treesVerified !== 0
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: -1,
            createIfMissing: false,
          });
        }
      }
    }

    if (
      isSurvivalEscrow &&
      tree.localBountyId !== null &&
      milestoneStage !== null
    ) {
      for (const verification of trancheVerifications) {
        if (
          verification.treeIsAuthentic &&
          verification.trancheReward?.isClaimed !== true
        ) {
          trancheRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            stage: milestoneStage,
            field: "treesVerified",
            delta: 1,
            createIfMissing: true,
          });
        }
      }
    }
  } else {
    // AGREED + REAL: mark the target FAKE, archive the tree for PLANTING
    // reports, and reward the reporter. Survival failures preserve planting
    // authenticity and only restore the tree status.
    treePatch = isSurvivalMilestone
      ? restoredStatus !== undefined
        ? { status: restoredStatus }
        : {}
      : {
          isAuthentic: false,
          archivedAt: now,
          rewardClaimed: false,
          ...(restoredStatus !== undefined ? { status: restoredStatus } : {}),
        };

    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: clampDecrement(
        tree.planterPoints,
        PLANTER_ECOSYSTEM_REWARD,
      ),
      policingDelta: 0,
    });
    userPoints.push({
      userId: report.reporterId,
      ecosystemDelta: 0,
      policingDelta: POLICING_REWARDS,
    });

    if (openEpochId !== null) {
      epochShares.push({
        epochId: openEpochId,
        userId: report.reporterId,
        pool: "POLICING",
        sourceType: "POLICING_REPORT",
        sourceId: report.id,
        shares: shareWeights.policingReport,
      });
    }

    if (tree.localBountyId !== null) {
      if (
        isQuickPlanting &&
        !isSurvivalMilestone &&
        tree.planterBountyReward !== null &&
        !tree.planterBountyReward.isClaimed &&
        tree.planterBountyReward.treesPlanted !== 0
      ) {
        bountyRewards.push({
          userId: tree.planterId,
          localBountyId: tree.localBountyId,
          field: "treesPlanted",
          delta: -1,
          createIfMissing: false,
        });
      }
      if (
        isSurvivalEscrow &&
        milestoneStage !== null &&
        tree.planterTrancheReward !== null &&
        tree.planterTrancheReward !== undefined &&
        !tree.planterTrancheReward.isClaimed &&
        tree.planterTrancheReward.treesPlanted > 0
      ) {
        trancheRewards.push({
          userId: tree.planterId,
          localBountyId: tree.localBountyId,
          stage: milestoneStage,
          field: "treesPlanted",
          delta: -1,
          createIfMissing: false,
        });
      }
    }

    for (const verification of snapshot.verifications) {
      if (!verification.treeIsAuthentic) {
        const verifierReward = computeSoftCappedRefill({
          postDebitPoints: verification.verifierPoints,
          stakeRefund: 0,
          activityRefill: VERIFIER_ECOSYSTEM_REWARD,
        });
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: verifierReward,
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: true,
        });
      } else {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: clampDecrement(
            verification.verifierPoints,
            VERIFIER_ECOSYSTEM_REWARD,
          ),
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: false,
        });

        if (
          isQuickPlanting &&
          !isSurvivalMilestone &&
          tree.localBountyId !== null &&
          verification.bountyReward !== null &&
          !verification.bountyReward.isClaimed &&
          verification.bountyReward.treesVerified !== 0
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: -1,
            createIfMissing: false,
          });
        }
      }
    }

    if (
      isSurvivalEscrow &&
      tree.localBountyId !== null &&
      milestoneStage !== null
    ) {
      for (const verification of trancheVerifications) {
        if (
          verification.treeIsAuthentic &&
          verification.trancheReward !== null &&
          verification.trancheReward !== undefined &&
          !verification.trancheReward.isClaimed &&
          verification.trancheReward.treesVerified > 0
        ) {
          trancheRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            stage: milestoneStage,
            field: "treesVerified",
            delta: -1,
            createIfMissing: false,
          });
        }
      }
    }

    if (isSurvivalEscrow && tree.localBountyId !== null) {
      const localBountyId = tree.localBountyId;
      for (const entry of snapshot.additionalTrancheReversals ?? []) {
        if (entry.stage === milestoneStage) {
          continue;
        }
        if (
          entry.planterTrancheReward !== null &&
          !entry.planterTrancheReward.isClaimed &&
          entry.planterTrancheReward.treesPlanted > 0
        ) {
          trancheRewards.push({
            userId: tree.planterId,
            localBountyId,
            stage: entry.stage,
            field: "treesPlanted",
            delta: -1,
            createIfMissing: false,
          });
        }
        for (const verification of entry.verifications) {
          if (
            verification.treeIsAuthentic &&
            verification.trancheReward !== null &&
            !verification.trancheReward.isClaimed &&
            verification.trancheReward.treesVerified > 0
          ) {
            trancheRewards.push({
              userId: verification.verifierId,
              localBountyId,
              stage: entry.stage,
              field: "treesVerified",
              delta: -1,
              createIfMissing: false,
            });
          }
        }
      }
    }
  }

  return {
    resolution,
    treeId: tree.id,
    reportPatch: {
      status: resolution,
      resolver: adminUsername,
    },
    treePatch,
    userPoints,
    verifierRewards,
    bountyRewards,
    trancheRewards,
    epochShares,
    adminLog,
  };
}
