import {
  getVerificationQuorum,
  r1BridgePoints,
  survivalWindowConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { calculateDistance } from "@/lib/utils";

import type {
  BountyRewardAdjustment,
  Coords,
  MilestoneSettlementPlan,
  MilestoneSettlementSnapshot,
  MilestoneSettlementTrustUpdate,
  MilestoneVerifierSettlement,
  ScheduledMilestoneWindow,
  SurvivalMilestoneStage,
  TreeFailure,
  TreeStatus,
  UserPointAdjustment,
} from "../types";
import type { VerificationResult } from "./lifecycle";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PhysicalProximityResult =
  | Readonly<{ ok: true; distanceMeters: number }>
  | Readonly<{
      ok: false;
      distanceMeters: number;
      failure: "outside_physical_radius";
    }>;

export type CollusionGuardInput = Readonly<{
  planterId: string;
  planterUsername: string;
  planterReferrer: string | null;
  verifierId: string;
  verifierUsername: string;
  verifierReferrer: string | null;
  pairwiseCount30d: number;
}>;

function isFiniteCoords(coords: Coords): boolean {
  return (
    Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
  );
}

function normalizeHandle(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function checkPhysicalProximity(
  treeCoords: Coords,
  actorCoords: Coords,
  maxMeters: number = verificationV2Config.maxPhysicalVerifyMeters,
): PhysicalProximityResult {
  if (
    !isFiniteCoords(treeCoords) ||
    !isFiniteCoords(actorCoords) ||
    !Number.isFinite(maxMeters)
  ) {
    return {
      ok: false,
      distanceMeters: Number.POSITIVE_INFINITY,
      failure: "outside_physical_radius",
    };
  }

  const distanceMeters =
    calculateDistance(
      treeCoords.latitude,
      treeCoords.longitude,
      actorCoords.latitude,
      actorCoords.longitude,
    ) * 1000;

  if (!Number.isFinite(distanceMeters)) {
    return {
      ok: false,
      distanceMeters: Number.POSITIVE_INFINITY,
      failure: "outside_physical_radius",
    };
  }

  if (distanceMeters <= maxMeters) {
    return { ok: true, distanceMeters };
  }

  return {
    ok: false,
    distanceMeters,
    failure: "outside_physical_radius",
  };
}

export function evaluateCollusionGuards(
  input: CollusionGuardInput,
): { ok: true } | TreeFailure {
  if (input.planterId === input.verifierId) {
    return {
      ok: false,
      failure: "self_verification",
      status: 403,
      message: "You cannot verify your own tree",
    };
  }

  const planterUsername = normalizeHandle(input.planterUsername);
  const verifierUsername = normalizeHandle(input.verifierUsername);
  const planterReferrer = normalizeHandle(input.planterReferrer);
  const verifierReferrer = normalizeHandle(input.verifierReferrer);

  const referrerMatchesVerifier =
    planterReferrer.length > 0 &&
    verifierUsername.length > 0 &&
    planterReferrer === verifierUsername;
  const refereeMatchesPlanter =
    verifierReferrer.length > 0 &&
    planterUsername.length > 0 &&
    verifierReferrer === planterUsername;

  if (referrerMatchesVerifier || refereeMatchesPlanter) {
    return {
      ok: false,
      failure: "referral_collusion_blocked",
      status: 403,
      message: "Referral-linked users cannot verify each other's trees",
    };
  }

  if (
    Number.isFinite(input.pairwiseCount30d) &&
    input.pairwiseCount30d >= verificationV2Config.maxPairwiseVerifications30d
  ) {
    return {
      ok: false,
      failure: "collusion_pair_limit",
      status: 409,
      message:
        "You have reached the verification limit for this planter within 30 days",
    };
  }

  return { ok: true };
}

export function computeSurvivalWindow(
  plantedVerifiedAt: Date,
  stage: SurvivalMilestoneStage,
): { opensAt: Date; closesAt: Date } {
  const openDays =
    stage === "SURVIVAL_90D"
      ? survivalWindowConfig.day90OpenDays
      : survivalWindowConfig.day365OpenDays;
  const closeDays =
    stage === "SURVIVAL_90D"
      ? survivalWindowConfig.day90CloseDays
      : survivalWindowConfig.day365CloseDays;

  return {
    opensAt: new Date(plantedVerifiedAt.getTime() + openDays * DAY_MS),
    closesAt: new Date(plantedVerifiedAt.getTime() + closeDays * DAY_MS),
  };
}

export function checkMilestoneQuorum(
  votes: readonly boolean[],
  newVote: boolean,
  channelMode: "OPEN_LOCAL" | "OPEN_JURY",
): VerificationResult {
  const maxVerifications =
    channelMode === "OPEN_LOCAL"
      ? treeLogicConfig.maxNoOfTreeVerifications
      : verificationV2Config.juryQuorumMaxVerifications;
  const cutoff = getVerificationQuorum(maxVerifications);
  const allVotes = [...votes, newVote];
  const realCount = allVotes.filter((vote) => vote === true).length;
  const fakeCount = allVotes.filter((vote) => vote === false).length;

  if (realCount >= cutoff && realCount > fakeCount) {
    return { status: "complete", result: true };
  }

  if (fakeCount >= cutoff && fakeCount > realCount) {
    return { status: "complete", result: false };
  }

  return { status: "incomplete" };
}

export function planR1MilestoneSettlement(
  snapshot: MilestoneSettlementSnapshot,
  now: Date,
): MilestoneSettlementPlan {
  const { milestone, tree } = snapshot;
  const authentic = milestone.status === "VERIFIED_AUTHENTIC";
  const { deltas } = trustTierConfig;

  const userPoints: UserPointAdjustment[] = [];
  const trustByUser = new Map<string, number>();
  const verifierRewards: MilestoneVerifierSettlement[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];

  const addTrust = (userId: string, delta: number): void => {
    if (delta === 0) {
      return;
    }
    trustByUser.set(userId, (trustByUser.get(userId) ?? 0) + delta);
  };

  const isQuickPlantingPlanting =
    milestone.stage === "PLANTING" &&
    tree.localBountyId !== null &&
    (tree.bountyMode ?? "QUICK_PLANTING") === "QUICK_PLANTING";

  if (authentic) {
    const planterBridgePoints =
      milestone.stage === "PLANTING"
        ? r1BridgePoints.planting
        : milestone.stage === "SURVIVAL_90D"
          ? r1BridgePoints.survival90d
          : r1BridgePoints.survival365d;
    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: planterBridgePoints,
      policingDelta: 0,
    });
    addTrust(tree.planterId, deltas.planterAuthentic[milestone.stage]);

    if (
      isQuickPlantingPlanting &&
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
  } else {
    addTrust(tree.planterId, deltas.milestoneFakePlanter);
  }

  for (const verification of snapshot.verifications) {
    if (verification.rewardSettled) {
      continue;
    }

    const matchesFinalVerdict = verification.treeIsAuthentic === authentic;
    if (!matchesFinalVerdict) {
      addTrust(
        verification.verifierId,
        !authentic && verification.treeIsAuthentic
          ? deltas.milestoneFakeColludingVerifier
          : deltas.verificationMiss,
      );
      continue;
    }

    addTrust(verification.verifierId, deltas.verificationMatch);
    const verifierBridgePoints =
      verification.channel === "LOCAL_PHYSICAL"
        ? r1BridgePoints.localVerify
        : r1BridgePoints.juryVerify;
    userPoints.push({
      userId: verification.verifierId,
      ecosystemDelta: verifierBridgePoints,
      policingDelta: 0,
    });
    verifierRewards.push({
      verificationId: verification.id,
      verifierId: verification.verifierId,
      rewardSettled: true,
    });

    if (
      isQuickPlantingPlanting &&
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

  const trustUpdates: MilestoneSettlementTrustUpdate[] = Array.from(
    trustByUser,
    ([userId, delta]) => ({ userId, delta }),
  );

  let treePatch: {
    status?: TreeStatus;
    isAuthentic?: boolean;
    dateVerified?: Date | null;
  } = {};

  if (milestone.stage === "PLANTING") {
    treePatch = authentic
      ? { status: "ESTABLISHED", isAuthentic: true, dateVerified: now }
      : { status: "MATURED", isAuthentic: false };
  } else if (milestone.stage === "SURVIVAL_90D") {
    if (authentic) {
      treePatch = { status: "ESTABLISHED" };
    }
  } else if (authentic) {
    treePatch = { status: "MATURED", isAuthentic: true };
  }

  let nextMilestoneWindow: ScheduledMilestoneWindow | null = null;
  if (authentic && milestone.stage === "PLANTING") {
    nextMilestoneWindow = {
      stage: "SURVIVAL_90D",
      ...computeSurvivalWindow(now, "SURVIVAL_90D"),
    };
  } else if (authentic && milestone.stage === "SURVIVAL_90D") {
    const plantedVerifiedAt = tree.dateVerified ?? now;
    nextMilestoneWindow = {
      stage: "SURVIVAL_365D",
      ...computeSurvivalWindow(plantedVerifiedAt, "SURVIVAL_365D"),
    };
  }

  return {
    milestoneId: milestone.id,
    treeId: tree.id,
    milestonePatch: {
      status: milestone.status,
      verifiedAt: now,
    },
    treePatch,
    userPoints,
    trustUpdates,
    verifierRewards,
    bountyRewards,
    nextMilestoneWindow,
  };
}
