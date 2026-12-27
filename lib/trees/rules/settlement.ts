import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
  epochShareWeights,
  trustTierConfig,
} from "@/config/rules";

import type {
  AdminLogEntry,
  BountyRewardAdjustment,
  BountyTrancheRewardAdjustment,
  EpochShareMint,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  TreeStatus,
  UserPointAdjustment,
  VerificationMaturityPlan,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "../types";

function resolveRestoredTreeStatus(
  snapshot: ReportResolutionSnapshot,
  nextIsAuthentic: boolean,
): TreeStatus | undefined {
  if (snapshot.tree.status !== "FLAGGED") {
    return undefined;
  }
  const milestones = snapshot.tree.milestones ?? [];
  const hasLegacyGrandfathered = milestones.some(
    (milestone) => milestone.legacyGrandfathered,
  );
  const hasSurvival365Authentic = milestones.some(
    (milestone) =>
      milestone.stage === "SURVIVAL_365D" &&
      milestone.status === "VERIFIED_AUTHENTIC",
  );
  if (
    !nextIsAuthentic ||
    hasLegacyGrandfathered ||
    milestones.length === 0 ||
    hasSurvival365Authentic
  ) {
    return "MATURED";
  }
  return "ESTABLISHED";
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

  if (tree.isAuthentic) {
    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: 0,
    });

    if (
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

    userPoints.push({
      userId: verification.verifierId,
      ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
      policingDelta: 0,
    });
    verifierRewards.push({
      verificationId: verification.id,
      verifierId: verification.verifierId,
      rewardClaimed: true,
    });

    if (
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
  const bountyMode = tree.bountyMode ?? "QUICK_PLANTING";
  const isQuickPlanting = bountyMode === "QUICK_PLANTING";
  const isSurvivalEscrow = bountyMode === "SURVIVAL_ESCROW";
  const trancheVerifications =
    snapshot.milestoneVerifications ?? snapshot.verifications;
  const nextIsAuthentic =
    resolution === "AGREED" ? !treeWasAuthentic : treeWasAuthentic;
  const restoredStatus = resolveRestoredTreeStatus(snapshot, nextIsAuthentic);
  let treePatch: ReportResolutionPlan["treePatch"] = {};

  if (resolution === "DECLINED") {
    if (!treeWasAuthentic) {
      treePatch = { archivedAt: now };
    }
    if (restoredStatus !== undefined) {
      treePatch = { ...treePatch, status: restoredStatus };
    }
  } else if (!treeWasAuthentic) {
    // AGREED + FAKE: restore the contested tree as REAL.
    treePatch = {
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
      ...(restoredStatus !== undefined ? { status: restoredStatus } : {}),
    };

    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: MIN_POLICING_POINTS,
    });

    if (tree.localBountyId !== null) {
      if (
        isQuickPlanting &&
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
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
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
        if (verification.treeIsAuthentic) {
          if (verification.trancheReward?.isClaimed !== true) {
            trancheRewards.push({
              userId: verification.verifierId,
              localBountyId: tree.localBountyId,
              stage: milestoneStage,
              field: "treesVerified",
              delta: 1,
              createIfMissing: true,
            });
          }
        } else if (
          verification.trancheReward !== null &&
          verification.trancheReward !== undefined &&
          !verification.trancheReward.isClaimed &&
          verification.trancheReward.treesVerified !== 0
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
  } else {
    // AGREED + REAL: mark the tree FAKE, archive it, and reward the reporter.
    treePatch = {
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
        shares: epochShareWeights.policingReport,
      });
    }

    if (tree.localBountyId !== null) {
      if (
        isQuickPlanting &&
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
        tree.planterTrancheReward.treesPlanted !== 0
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
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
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
        if (!verification.treeIsAuthentic) {
          if (verification.trancheReward?.isClaimed !== true) {
            trancheRewards.push({
              userId: verification.verifierId,
              localBountyId: tree.localBountyId,
              stage: milestoneStage,
              field: "treesVerified",
              delta: 1,
              createIfMissing: true,
            });
          }
        } else if (
          verification.trancheReward !== null &&
          verification.trancheReward !== undefined &&
          !verification.trancheReward.isClaimed &&
          verification.trancheReward.treesVerified !== 0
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
