import { trustTierConfig, verificationV2Config } from "@/config/rules";

import type { TrustTier } from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;
const STEWARD_MIN_VERIFIED_TREES = 3;

export type TrustTierInput = Readonly<{
  trustScore: number;
  accurateVerifications: number;
  totalVerifications: number;
  verifiedTrees: number;
  accountCreatedAt: Date;
  stewardSuspendedUntil: Date | null;
  now: Date;
}>;

export type HoneypotOutcomeInput = Readonly<{
  passed: boolean;
  currentScore: number;
  recentFails30d: number;
  now: Date;
}>;

export type HoneypotOutcome = Readonly<{
  trustDelta: number;
  nextScore: number;
  suspendUntil: Date | null;
  refundStake: boolean;
}>;

export function clampTrustScore(score: number): number {
  if (!Number.isFinite(score)) {
    return trustTierConfig.defaultScore;
  }
  return Math.min(
    trustTierConfig.maxScore,
    Math.max(trustTierConfig.minScore, Math.round(score)),
  );
}

function accountAgeDays(createdAt: Date, now: Date): number {
  const elapsedMs = now.getTime() - createdAt.getTime();
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return 0;
  }
  return elapsedMs / DAY_MS;
}

function isSuspended(
  stewardSuspendedUntil: Date | null,
  now: Date,
): boolean {
  if (stewardSuspendedUntil === null) {
    return false;
  }
  return stewardSuspendedUntil.getTime() > now.getTime();
}

export function computeTrustTier(input: TrustTierInput): TrustTier {
  const { tiers } = trustTierConfig;
  const score = clampTrustScore(input.trustScore);
  const accurate = Number.isFinite(input.accurateVerifications)
    ? Math.max(0, input.accurateVerifications)
    : 0;
  const total = Number.isFinite(input.totalVerifications)
    ? Math.max(0, input.totalVerifications)
    : 0;
  const verifiedTrees = Number.isFinite(input.verifiedTrees)
    ? Math.max(0, input.verifiedTrees)
    : 0;
  const ageDays = accountAgeDays(input.accountCreatedAt, input.now);
  const suspended = isSuspended(input.stewardSuspendedUntil, input.now);
  const accuracy = total > 0 ? accurate / total : 0;

  const guardian = tiers.GUARDIAN;
  if (
    score >= guardian.minScore &&
    accurate >= guardian.minAccurateVerifications &&
    total > 0 &&
    accuracy >= guardian.minAccuracy &&
    ageDays >= guardian.minAccountAgeDays &&
    !suspended
  ) {
    return "GUARDIAN";
  }

  const steward = tiers.STEWARD;
  const hasStewardVerificationHistory =
    accurate >= steward.minAccurateVerifications ||
    verifiedTrees >= STEWARD_MIN_VERIFIED_TREES;
  const hasStewardAccuracy =
    total === 0 || accuracy >= steward.minAccuracy;
  if (
    score >= steward.minScore &&
    hasStewardVerificationHistory &&
    hasStewardAccuracy &&
    ageDays >= steward.minAccountAgeDays &&
    !suspended
  ) {
    return "STEWARD";
  }

  if (score >= steward.minScore) {
    return "PLANTER";
  }
  if (score >= tiers.PLANTER.minScore) {
    return "PLANTER";
  }
  if (score >= tiers.SEEDLING.minScore) {
    return "SEEDLING";
  }
  return "RESTRICTED";
}

export function computeEffectiveStake(
  baseStake: number,
  tier: TrustTier,
): number {
  if (!Number.isFinite(baseStake) || baseStake <= 0) {
    return 0;
  }
  const multiplier = trustTierConfig.tiers[tier].stakeMultiplier;
  return Math.max(1, Math.round(baseStake * multiplier));
}

export function getDailyPlantCap(tier: TrustTier): number {
  return trustTierConfig.tiers[tier].dailyPlantCap;
}

export function evaluateHoneypotOutcome(
  input: HoneypotOutcomeInput,
): HoneypotOutcome {
  const { deltas } = trustTierConfig;
  if (input.passed) {
    const trustDelta = deltas.honeypotPass;
    return {
      trustDelta,
      nextScore: clampTrustScore(input.currentScore + trustDelta),
      suspendUntil: null,
      refundStake: true,
    };
  }

  const trustDelta = deltas.honeypotFail;
  const priorFails = Number.isFinite(input.recentFails30d)
    ? Math.max(0, Math.floor(input.recentFails30d))
    : 0;
  const shouldSuspend =
    priorFails + 1 >= verificationV2Config.honeypotSuspensionThreshold;
  const suspendUntil = shouldSuspend
    ? new Date(
        input.now.getTime() +
          verificationV2Config.honeypotSuspensionDays * DAY_MS,
      )
    : null;

  return {
    trustDelta,
    nextScore: clampTrustScore(input.currentScore + trustDelta),
    suspendUntil,
    refundStake: false,
  };
}
