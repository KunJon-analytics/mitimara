import {
  getLocalVerifyShareWeight,
  getVerificationQuorum,
  operationalPointsConfig,
  survivalWindowConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";
import { calculateDistance } from "@/lib/utils";

import type {
  BountyRewardAdjustment,
  BountyTrancheRewardAdjustment,
  Coords,
  EpochShareMint,
  MilestoneSettlementPlan,
  MilestoneSettlementSnapshot,
  MilestoneSettlementTrustUpdate,
  MilestoneVerifierSettlement,
  ReferralActivationPlan,
  ScheduledMilestoneWindow,
  SurvivalMilestoneStage,
  TrustTier,
  TreeFailure,
  TreeStatus,
  UserPointAdjustment,
} from "../types";
import { resolveMaxPhysicalVerifyMeters } from "./gps-telemetry";
import type { VerificationResult } from "./lifecycle";
import { computeEffectiveStake } from "./trust";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const AI_SCREEN_RETRY_BACKOFF_MINUTES = [2, 5, 8] as const;

export function getAiScreenRetryDelayMs(
  nextAttempt: number,
  maxAttempts: number = verificationV2Config.aiScreenMaxAttempts,
): number | null {
  if (nextAttempt >= maxAttempts) {
    return null;
  }
  const index = Math.min(
    Math.max(nextAttempt - 1, 0),
    AI_SCREEN_RETRY_BACKOFF_MINUTES.length - 1,
  );
  return (AI_SCREEN_RETRY_BACKOFF_MINUTES[index] ?? 2) * MINUTE_MS;
}

export type PhysicalProximityResult =
  | Readonly<{
      ok: true;
      distanceMeters: number;
      appliedMaxDistanceMeters: number;
    }>
  | Readonly<{
      ok: false;
      distanceMeters: number;
      appliedMaxDistanceMeters: number;
      failure: "outside_physical_radius";
    }>;

export type PhysicalProximityOptions = Readonly<{
  maxMeters?: number;
  gpsAccuracyMeters?: number | null;
}>;

export function readMatchesPriorLandmark(rawSignals: unknown): boolean | null {
  if (
    rawSignals === null ||
    rawSignals === undefined ||
    typeof rawSignals !== "object" ||
    Array.isArray(rawSignals)
  ) {
    return null;
  }
  const value = (rawSignals as Record<string, unknown>).matchesPriorLandmark;
  return typeof value === "boolean" ? value : null;
}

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

function resolveProximityMaxMeters(
  maxMetersOrOptions: number | PhysicalProximityOptions | undefined,
): number {
  if (typeof maxMetersOrOptions === "number") {
    return maxMetersOrOptions;
  }
  if (
    maxMetersOrOptions &&
    typeof maxMetersOrOptions.maxMeters === "number"
  ) {
    return maxMetersOrOptions.maxMeters;
  }
  return resolveMaxPhysicalVerifyMeters(
    maxMetersOrOptions?.gpsAccuracyMeters,
  );
}

export function checkPhysicalProximity(
  treeCoords: Coords,
  actorCoords: Coords,
  maxMetersOrOptions?: number | PhysicalProximityOptions,
): PhysicalProximityResult {
  const appliedMaxDistanceMeters = resolveProximityMaxMeters(
    maxMetersOrOptions,
  );
  if (
    !isFiniteCoords(treeCoords) ||
    !isFiniteCoords(actorCoords) ||
    !Number.isFinite(appliedMaxDistanceMeters)
  ) {
    return {
      ok: false,
      distanceMeters: Number.POSITIVE_INFINITY,
      appliedMaxDistanceMeters,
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
      appliedMaxDistanceMeters,
      failure: "outside_physical_radius",
    };
  }

  if (distanceMeters <= appliedMaxDistanceMeters) {
    return { ok: true, distanceMeters, appliedMaxDistanceMeters };
  }

  return {
    ok: false,
    distanceMeters,
    appliedMaxDistanceMeters,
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

export type SoftCappedRefillInput = Readonly<{
  postDebitPoints: number;
  stakeRefund: number;
  activityRefill: number;
}>;

export function computeSoftCappedRefill(
  input: SoftCappedRefillInput,
): number {
  const cap = operationalPointsConfig.activitySoftCap;
  const postRefundBalance =
    Math.max(0, input.postDebitPoints) + Math.max(0, input.stakeRefund);
  const headroom = Math.max(0, cap - postRefundBalance);
  return Math.min(Math.max(0, input.activityRefill), headroom);
}

export function planMilestoneSettlement(
  snapshot: MilestoneSettlementSnapshot,
  now: Date,
): MilestoneSettlementPlan {
  const { milestone, tree } = snapshot;
  const authentic = milestone.status === "VERIFIED_AUTHENTIC";
  const { deltas } = trustTierConfig;
  const openEpochId = snapshot.openEpochId ?? null;
  const shareWeights = resolveEpochWorkWeights(snapshot.openEpochWeights);
  const localVerifyShares = getLocalVerifyShareWeight(
    milestone.stage,
    shareWeights,
  );
  const isOpenWorld = tree.localBountyId === null;
  const bountyMode = tree.bountyMode ?? "QUICK_PLANTING";

  const userPoints: UserPointAdjustment[] = [];
  const trustByUser = new Map<string, number>();
  const verifierRewards: MilestoneVerifierSettlement[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];
  const trancheRewards: BountyTrancheRewardAdjustment[] = [];
  const epochShares: EpochShareMint[] = [];
  let referralActivation: ReferralActivationPlan | null = null;

  const addTrust = (userId: string, delta: number): void => {
    if (delta === 0) {
      return;
    }
    trustByUser.set(userId, (trustByUser.get(userId) ?? 0) + delta);
  };

  const isQuickPlantingPlanting =
    milestone.stage === "PLANTING" &&
    tree.localBountyId !== null &&
    bountyMode === "QUICK_PLANTING";

  if (authentic) {
    const planterTier: TrustTier = tree.planterTrustTier ?? "SEEDLING";
    const stakeRefund =
      milestone.stage === "PLANTING"
        ? (milestone.stakeDebited ??
          computeEffectiveStake(
            trustTierConfig.baseStakes.PLANTING,
            planterTier,
          ))
        : 0;
    const requestedRefill =
      milestone.stage === "PLANTING"
        ? operationalPointsConfig.plantingRefill
        : 0;
    const refill = computeSoftCappedRefill({
      postDebitPoints: tree.planterPoints ?? 0,
      stakeRefund,
      activityRefill: requestedRefill,
    });
    const planterDelta = stakeRefund + refill;
    if (planterDelta > 0) {
      userPoints.push({
        userId: tree.planterId,
        ecosystemDelta: planterDelta,
        policingDelta: 0,
      });
    }
    addTrust(tree.planterId, deltas.planterAuthentic[milestone.stage]);

    if (isOpenWorld && openEpochId !== null) {
      const sourceType =
        milestone.stage === "PLANTING"
          ? "MILESTONE_PLANTING"
          : milestone.stage === "SURVIVAL_90D"
            ? "MILESTONE_90D"
            : "MILESTONE_365D";
      const shares =
        milestone.stage === "PLANTING"
          ? shareWeights.planting
          : milestone.stage === "SURVIVAL_90D"
            ? shareWeights.survival90d
            : shareWeights.survival365d;
      epochShares.push({
        epochId: openEpochId,
        userId: tree.planterId,
        pool: "WORK",
        sourceType,
        sourceId: milestone.id,
        shares,
      });
    }

    if (
      isOpenWorld &&
      openEpochId !== null &&
      (milestone.stage === "PLANTING" ||
        milestone.stage === "SURVIVAL_90D")
    ) {
      const referrerUsername = (tree.planterReferrer ?? "").trim();
      const isPlanting = milestone.stage === "PLANTING";
      const alreadyActivated = isPlanting
        ? tree.planterReferralActivatedAt != null
        : tree.planterReferralSurvivalBonusAt != null;
      if (referrerUsername.length > 0 && !alreadyActivated) {
        referralActivation = {
          epochId: openEpochId,
          planterId: tree.planterId,
          referrerUsername,
          field: isPlanting
            ? "referralActivatedAt"
            : "referralSurvivalBonusAt",
          pool: "REFERRAL",
          sourceType: isPlanting ? "REFERRAL_ACTIVATE" : "REFERRAL_90D",
          sourceId: tree.planterId,
          shares: isPlanting
            ? shareWeights.referralActivate
            : shareWeights.referral90d,
        };
      }
    }

    if (tree.localBountyId !== null) {
      if (
        isQuickPlantingPlanting &&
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
        bountyMode === "SURVIVAL_ESCROW" &&
        tree.planterTrancheReward?.isClaimed !== true
      ) {
        trancheRewards.push({
          userId: tree.planterId,
          localBountyId: tree.localBountyId,
          stage: milestone.stage,
          field: "treesPlanted",
          delta: 1,
          createIfMissing: true,
        });
      }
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
    const stakeRefund = Math.max(0, verification.stakeDebited ?? 0);
    const refill = computeSoftCappedRefill({
      postDebitPoints: verification.verifierPoints ?? 0,
      stakeRefund,
      activityRefill: operationalPointsConfig.verifyRefill,
    });
    const verifierDelta = stakeRefund + refill;
    if (verifierDelta > 0) {
      userPoints.push({
        userId: verification.verifierId,
        ecosystemDelta: verifierDelta,
        policingDelta: 0,
      });
    }
    verifierRewards.push({
      verificationId: verification.id,
      verifierId: verification.verifierId,
      rewardSettled: true,
    });

    if (isOpenWorld && openEpochId !== null) {
      const isLocal = verification.channel === "LOCAL_PHYSICAL";
      epochShares.push({
        epochId: openEpochId,
        userId: verification.verifierId,
        pool: "WORK",
        sourceType: isLocal ? "LOCAL_VERIFY" : "JURY_VERIFY",
        sourceId: milestone.id,
        shares: isLocal ? localVerifyShares : shareWeights.juryVerify,
      });
    }

    if (authentic && tree.localBountyId !== null) {
      if (
        isQuickPlantingPlanting &&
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
      if (
        bountyMode === "SURVIVAL_ESCROW" &&
        verification.trancheReward?.isClaimed !== true
      ) {
        trancheRewards.push({
          userId: verification.verifierId,
          localBountyId: tree.localBountyId,
          stage: milestone.stage,
          field: "treesVerified",
          delta: 1,
          createIfMissing: true,
        });
      }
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
    trancheRewards,
    epochShares,
    referralActivation,
    nextMilestoneWindow,
  };
}

export const planR1MilestoneSettlement = planMilestoneSettlement;
