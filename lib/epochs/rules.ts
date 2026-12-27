import { epochEconomyConfig } from "@/config/rules";
import { floorToStroops, STROOP_SCALE } from "@/lib/payments/rules";

import type {
  EpochEventIds,
  EpochPoolSettlementInput,
  EpochPoolSettlementPlan,
  EpochPayoutClaimPlan,
  EpochRolloverPlan,
} from "./types";

const STROOP_EPSILON = 1e-7;

function toStroops(amountPi: number): number {
  return Math.round(floorToStroops(amountPi) * STROOP_SCALE);
}

export function computePoolBudgetPi(potBalance: number): number {
  if (
    !Number.isFinite(potBalance) ||
    potBalance < epochEconomyConfig.minActivePotPi
  ) {
    return 0;
  }

  return floorToStroops(potBalance * epochEconomyConfig.potReleaseFraction);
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
  const maxRate = epochEconomyConfig.maxPiPerShare[input.pool];
  const rawInitialRate = budgetPi / totalShares;
  const effectiveRate = Math.min(rawInitialRate, maxRate);
  const minClaimStroops = Math.round(
    epochEconomyConfig.minClaimPi * STROOP_SCALE,
  );

  const applyConcentrationCap =
    input.pool === "WORK" &&
    earners.length >= epochEconomyConfig.workConcentrationMinEarners;
  const concentrationCapStroops = applyConcentrationCap
    ? toStroops(input.budgetPi * epochEconomyConfig.workConcentrationCap)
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
