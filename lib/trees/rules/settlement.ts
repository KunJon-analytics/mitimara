import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
  trustTierConfig,
} from "@/config/rules";

import type {
  AdminLogEntry,
  BountyRewardAdjustment,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  UserPointAdjustment,
  VerificationMaturityPlan,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "../types";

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
  let treePatch: ReportResolutionPlan["treePatch"] = {};

  if (resolution === "DECLINED") {
    if (!treeWasAuthentic) {
      treePatch = { archivedAt: now };
    }
  } else if (!treeWasAuthentic) {
    // AGREED + FAKE: restore the contested tree as REAL.
    treePatch = {
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    };

    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: MIN_POLICING_POINTS,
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
  } else {
    // AGREED + REAL: mark the tree FAKE, archive it, and reward the reporter.
    treePatch = {
      isAuthentic: false,
      archivedAt: now,
      rewardClaimed: false,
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

    if (
      tree.localBountyId !== null &&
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
    adminLog,
  };
}
