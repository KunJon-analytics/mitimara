import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import { floorToStroops, STROOP_SCALE } from "@/lib/payments/rules";
import type { EpochShareWeights } from "@/types/config";

import type {
  EpochEventIds,
  EpochPoolSettlementInput,
  EpochPoolSettlementPlan,
  EpochPayoutClaimPlan,
  EpochRolloverPlan,
  EpochRuleSnapshot,
  RewardEpochSnapshotColumns,
} from "./types";

const STROOP_EPSILON = 1e-7;

function toStroops(amountPi: number): number {
  return Math.round(floorToStroops(amountPi) * STROOP_SCALE);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readNonNegativeNumber(value: unknown): number | null {
  const parsed = readFiniteNumber(value);
  return parsed !== null && parsed >= 0 ? parsed : null;
}

function readNonNegativeFraction(value: unknown): number | null {
  const parsed = readFiniteNumber(value);
  return parsed !== null && parsed >= 0 && parsed <= 1 ? parsed : null;
}

function readPositiveFraction(value: unknown): number | null {
  const parsed = readFiniteNumber(value);
  return parsed !== null && parsed > 0 && parsed <= 1 ? parsed : null;
}

function readPositiveInteger(value: unknown): number | null {
  const parsed = readFiniteNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed >= 1
    ? parsed
    : null;
}

export function resolveEpochWorkWeights(raw: unknown): EpochShareWeights {
  const source = isPlainRecord(raw) ? raw : {};
  const legacyLocalVerify = readNonNegativeNumber(source.localVerify);
  const pick = (key: keyof EpochShareWeights): number =>
    readNonNegativeNumber(source[key]) ?? epochShareWeights[key];

  return {
    planting: pick("planting"),
    survival90d: pick("survival90d"),
    survival365d: pick("survival365d"),
    localVerifyPlanting:
      readNonNegativeNumber(source.localVerifyPlanting) ??
      legacyLocalVerify ??
      epochShareWeights.localVerifyPlanting,
    localVerifySurvival:
      readNonNegativeNumber(source.localVerifySurvival) ??
      legacyLocalVerify ??
      epochShareWeights.localVerifySurvival,
    localVerify: legacyLocalVerify ?? epochShareWeights.localVerify,
    juryVerify: pick("juryVerify"),
    honeypotPass: pick("honeypotPass"),
    policingReport: pick("policingReport"),
    disputePanel: pick("disputePanel"),
    referralActivate: pick("referralActivate"),
    referral90d: pick("referral90d"),
  };
}

export function buildCurrentEpochRuleSnapshot(): EpochRuleSnapshot {
  return {
    workCapPerSharePi: epochEconomyConfig.maxPiPerShare.WORK,
    policingCapPerSharePi: epochEconomyConfig.maxPiPerShare.POLICING,
    referralCapPerSharePi: epochEconomyConfig.maxPiPerShare.REFERRAL,
    minPotPi: epochEconomyConfig.minActivePotPi,
    potReleaseFraction: epochEconomyConfig.potReleaseFraction,
    concentrationCap: epochEconomyConfig.workConcentrationCap,
    concentrationMinEarners: epochEconomyConfig.workConcentrationMinEarners,
    minClaimPi: epochEconomyConfig.minClaimPi,
    claimExpiryDays: epochEconomyConfig.claimExpiryDays,
    epochDurationDays: epochEconomyConfig.epochDurationDays,
    workWeightsJson: { ...epochShareWeights },
  };
}

export function resolveEpochRuleSnapshot(
  record?: Partial<RewardEpochSnapshotColumns> | null,
): EpochRuleSnapshot {
  const live = buildCurrentEpochRuleSnapshot();
  if (!record) {
    return live;
  }

  return {
    workCapPerSharePi:
      readNonNegativeNumber(record.workCapPerSharePi) ??
      live.workCapPerSharePi,
    policingCapPerSharePi:
      readNonNegativeNumber(record.policingCapPerSharePi) ??
      live.policingCapPerSharePi,
    referralCapPerSharePi:
      readNonNegativeNumber(record.referralCapPerSharePi) ??
      live.referralCapPerSharePi,
    minPotPi: readNonNegativeNumber(record.minPotPi) ?? live.minPotPi,
    potReleaseFraction:
      readPositiveFraction(record.potReleaseFraction) ??
      live.potReleaseFraction,
    concentrationCap:
      readNonNegativeFraction(record.concentrationCap) ??
      live.concentrationCap,
    concentrationMinEarners:
      readPositiveInteger(record.concentrationMinEarners) ??
      live.concentrationMinEarners,
    minClaimPi: readNonNegativeNumber(record.minClaimPi) ?? live.minClaimPi,
    claimExpiryDays:
      readPositiveInteger(record.claimExpiryDays) ?? live.claimExpiryDays,
    epochDurationDays:
      readPositiveInteger(record.epochDurationDays) ??
      live.epochDurationDays,
    workWeightsJson: resolveEpochWorkWeights(record.workWeightsJson),
  };
}

export function computePoolBudgetPi(
  potBalance: number,
  ruleSnapshot?: EpochRuleSnapshot,
): number {
  const rules = ruleSnapshot ?? buildCurrentEpochRuleSnapshot();
  if (!Number.isFinite(potBalance) || potBalance < rules.minPotPi) {
    return 0;
  }

  return floorToStroops(potBalance * rules.potReleaseFraction);
}

type AggregatedShare = {
  userId: string;
  shares: number;
};

function aggregateShares(
  userShares: EpochPoolSettlementInput["userShares"],
): AggregatedShare[] {
  const totals = new Map<string, number>();

  for (const row of userShares) {
    if (!Number.isFinite(row.shares) || row.shares <= 0) {
      continue;
    }

    const next = (totals.get(row.userId) ?? 0) + row.shares;
    if (Number.isFinite(next)) {
      totals.set(row.userId, next);
    }
  }

  return Array.from(totals, ([userId, shares]) => ({ userId, shares })).sort(
    (a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
  );
}

function emptyPlan(budgetStroops: number): EpochPoolSettlementPlan {
  return {
    claims: [],
    rollovers: [],
    totalAllocatedPi: 0,
    unspentBudgetPi: budgetStroops / STROOP_SCALE,
    effectiveRate: 0,
  };
}

/**
 * Plans a single epoch pool's payouts using stroop-exact integer accounting.
 *
 * Algorithm:
 * 1. Aggregate positive finite shares per user, sorted by userId.
 * 2. Normalize budgetPi to floored stroops.
 * 3. Compute each earner's hard ceiling: `min(shares * maxPiPerShare[pool],`
 *    `budgetPi * workConcentrationCap)` where the concentration cap applies
 *    only to WORK with at least `workConcentrationMinEarners` distinct earners.
 * 4. Iteratively water-fill the remaining budget proportional to shares among
 *    uncapped earners; earners that would exceed their hard ceiling lock at the
 *    ceiling and their excess redistributes to the remaining uncapped earners.
 * 5. Any earner allocated less than `minClaimPi` moves to `rollovers` with its
 *    original shares and is excluded from `totalAllocatedPi` (its stroops stay
 *    in `unspentBudgetPi`).
 *
 * `effectiveRate` is the initial proportionally implied rate, clipped to the
 * pool's per-share ceiling: `min(budgetPi / totalShares, maxPiPerShare[pool])`,
 * or `0` when the pool has no budget or no valid shares.
 */
export function planEpochPoolSettlement(
  input: EpochPoolSettlementInput,
): EpochPoolSettlementPlan {
  const rules = input.ruleSnapshot ?? buildCurrentEpochRuleSnapshot();
  const earners = aggregateShares(input.userShares);
  const budgetStroops = toStroops(input.budgetPi);
  const totalShares = earners.reduce((sum, earner) => sum + earner.shares, 0);

  if (
    budgetStroops <= 0 ||
    earners.length === 0 ||
    !Number.isFinite(totalShares) ||
    totalShares <= 0
  ) {
    return emptyPlan(budgetStroops);
  }

  const budgetPi = budgetStroops / STROOP_SCALE;
  const maxRate =
    input.pool === "WORK"
      ? rules.workCapPerSharePi
      : input.pool === "POLICING"
        ? rules.policingCapPerSharePi
        : rules.referralCapPerSharePi;
  const rawInitialRate = budgetPi / totalShares;
  const effectiveRate = Math.min(rawInitialRate, maxRate);
  const minClaimStroops = Math.round(rules.minClaimPi * STROOP_SCALE);

  const applyConcentrationCap =
    input.pool === "WORK" &&
    earners.length >= rules.concentrationMinEarners;
  const concentrationCapStroops = applyConcentrationCap
    ? toStroops(input.budgetPi * rules.concentrationCap)
    : Number.POSITIVE_INFINITY;

  const capsStroops = new Map<string, number>();
  for (const earner of earners) {
    const maxByRateStroops = toStroops(earner.shares * maxRate);
    capsStroops.set(
      earner.userId,
      Math.min(maxByRateStroops, concentrationCapStroops),
    );
  }

  const allocatedStroops = new Map<string, number>();
  let remainingStroops = budgetStroops;
  let uncapped = earners.slice();

  while (uncapped.length > 0 && remainingStroops > 0) {
    const uncappedShares = uncapped.reduce(
      (sum, earner) => sum + earner.shares,
      0,
    );
    if (!Number.isFinite(uncappedShares) || uncappedShares <= 0) {
      break;
    }

    const rawRate = remainingStroops / STROOP_SCALE / uncappedShares;
    const rawAllocations = uncapped.map((earner) => ({
      earner,
      rawStroops: Math.floor(
        earner.shares * rawRate * STROOP_SCALE + STROOP_EPSILON,
      ),
    }));

    const capped = rawAllocations.filter(
      ({ earner, rawStroops }) =>
        rawStroops >= (capsStroops.get(earner.userId) ?? 0),
    );

    if (capped.length === 0) {
      for (const { earner, rawStroops } of rawAllocations) {
        allocatedStroops.set(
          earner.userId,
          Math.min(capsStroops.get(earner.userId) ?? rawStroops, rawStroops),
        );
      }
      break;
    }

    for (const { earner } of capped) {
      const lockStroops = Math.min(
        capsStroops.get(earner.userId) ?? 0,
        remainingStroops,
      );
      allocatedStroops.set(earner.userId, lockStroops);
      remainingStroops -= lockStroops;
    }

    const cappedIds = new Set(capped.map(({ earner }) => earner.userId));
    uncapped = uncapped.filter((earner) => !cappedIds.has(earner.userId));
  }

  const claims: EpochPayoutClaimPlan[] = [];
  const rollovers: EpochRolloverPlan[] = [];
  let totalAllocatedStroops = 0;

  for (const earner of earners) {
    const allocated = allocatedStroops.get(earner.userId) ?? 0;

    if (allocated < minClaimStroops) {
      rollovers.push({ userId: earner.userId, shares: earner.shares });
      continue;
    }

    claims.push({
      userId: earner.userId,
      shares: earner.shares,
      amountPi: allocated / STROOP_SCALE,
      expiresAt: input.expiresAt,
    });
    totalAllocatedStroops += allocated;
  }

  return {
    claims,
    rollovers,
    totalAllocatedPi: totalAllocatedStroops / STROOP_SCALE,
    unspentBudgetPi: (budgetStroops - totalAllocatedStroops) / STROOP_SCALE,
    effectiveRate,
  };
}

export const buildEpochEventId: EpochEventIds = {
  epochSettled: (epochNumber: number) => `epochs/epoch-settled:${epochNumber}`,
  claimPayout: (claimId: string) => `epochs/claim-payout:${claimId}`,
  tgEpochSettled: (epochNumber: number) =>
    `notifications/telegram.post:epoch-settled:${epochNumber}`,
};
