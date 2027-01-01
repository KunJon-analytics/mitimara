import { addDays } from "date-fns";

import { floorToStroops, STROOP_SCALE } from "@/lib/payments/rules";
import { formatEpochPayoutMemo } from "@/lib/payments/rules/memos";
import type { PaymentCaller, Settled } from "@/lib/payments/types";
import {
  policingRewardPot,
  referralRewardPot,
  treeRewardPot,
} from "@/lib/pots/constants";

import {
  buildCurrentEpochRuleSnapshot,
  buildEpochEventId,
  computePoolBudgetPi,
  planEpochPoolSettlement,
  resolveEpochRuleSnapshot,
} from "./rules";
import {
  EPOCH_POOLS,
  type EpochActiveEpochSummary,
  type EpochClaimDecision,
  type EpochClaimSnapshot,
  type EpochClosePlan,
  type EpochDueEpochRecord,
  type EpochEvent,
  type EpochPool,
  type EpochPoolClosePlan,
  type EpochPoolTotals,
  type EpochRuleSnapshot,
  type EpochService,
  type EpochServiceDeps,
  type EpochSummarySnapshot,
  type EpochUserShare,
} from "./types";

export const EPOCH_POOL_POT_NAME: Readonly<Record<EpochPool, string>> =
  Object.freeze({
    WORK: treeRewardPot.name as string,
    POLICING: policingRewardPot.name as string,
    REFERRAL: referralRewardPot.name as string,
  });

export function piToStroopInteger(amountPi: number): number {
  if (!Number.isFinite(amountPi) || amountPi <= 0) {
    return 0;
  }
  return Math.round(floorToStroops(amountPi) * STROOP_SCALE);
}

export function stroopIntegerToPi(stroops: number): number {
  if (!Number.isFinite(stroops) || stroops <= 0) {
    return 0;
  }
  return stroops / STROOP_SCALE;
}

function emptyPoolTotals(): Record<EpochPool, number> {
  return { WORK: 0, POLICING: 0, REFERRAL: 0 };
}

function normalizeBudgetPi(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return floorToStroops(value);
}

function epochBudgets(epoch: {
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
}): Record<EpochPool, number> {
  return {
    WORK: epoch.workBudgetPi,
    POLICING: epoch.policingBudgetPi,
    REFERRAL: epoch.referralBudgetPi,
  };
}

export type PlanDueEpochCloseInput = Readonly<{
  epoch: EpochDueEpochRecord;
  shares: readonly Readonly<{
    userId: string;
    pool: EpochPool;
    shares: number;
  }>[];
  potBalances: EpochPoolTotals;
  now: Date;
  /**
   * Rule snapshot for the newly opening next epoch. Defaults to the live
   * `epochEconomyConfig` + `epochShareWeights`; callers that also persist the
   * next epoch row pass the same snapshot so `endsAt`, budgets, and stored
   * snapshot columns stay internally consistent.
   */
  nextEpochRules?: EpochRuleSnapshot;
}>;

export function planDueEpochClose(
  input: PlanDueEpochCloseInput,
): EpochClosePlan {
  const closingRules = resolveEpochRuleSnapshot(input.epoch);
  const nextRules = input.nextEpochRules ?? buildCurrentEpochRuleSnapshot();
  const expiresAt = addDays(input.now, closingRules.claimExpiryDays);
  const sharesByPool: Record<EpochPool, EpochUserShare[]> = {
    WORK: [],
    POLICING: [],
    REFERRAL: [],
  };
  for (const share of input.shares) {
    sharesByPool[share.pool].push({
      userId: share.userId,
      shares: share.shares,
    });
  }

  const declaredBudgets = epochBudgets(input.epoch);
  const pools = {} as Record<EpochPool, EpochPoolClosePlan>;
  const claims: (EpochClosePlan["claims"][number])[] = [];
  const rollovers: (EpochClosePlan["rollovers"][number])[] = [];

  for (const pool of EPOCH_POOLS) {
    const declaredBudgetPi = normalizeBudgetPi(declaredBudgets[pool]);
    const potBalanceBeforePi = input.potBalances[pool];
    const clampedRaw = Number.isFinite(potBalanceBeforePi)
      ? Math.max(0, potBalanceBeforePi)
      : 0;
    let stroops = Math.floor(clampedRaw * STROOP_SCALE);
    let availablePi = stroops / STROOP_SCALE;
    if (availablePi > clampedRaw && stroops > 0) {
      stroops -= 1;
      availablePi = stroops / STROOP_SCALE;
    }
    const budgetPi = normalizeBudgetPi(
      Math.min(declaredBudgetPi, availablePi),
    );
    const settlement = planEpochPoolSettlement({
      pool,
      budgetPi,
      userShares: sharesByPool[pool],
      expiresAt,
      ruleSnapshot: closingRules,
    });

    const afterStroops = Math.max(
      0,
      piToStroopInteger(potBalanceBeforePi) -
        piToStroopInteger(settlement.totalAllocatedPi),
    );
    const poolPlan: EpochPoolClosePlan = {
      pool,
      potName: EPOCH_POOL_POT_NAME[pool],
      declaredBudgetPi,
      budgetPi,
      potBalanceBeforePi,
      potBalanceAfterPi: stroopIntegerToPi(afterStroops),
      totalAllocatedPi: settlement.totalAllocatedPi,
      claims: settlement.claims,
      rollovers: settlement.rollovers,
    };
    pools[pool] = poolPlan;

    for (const claim of settlement.claims) {
      claims.push({ ...claim, pool });
    }
    for (const rollover of settlement.rollovers) {
      rollovers.push({ ...rollover, pool });
    }
  }

  const nextStartsAt =
    input.now.getTime() > input.epoch.endsAt.getTime()
      ? input.now
      : input.epoch.endsAt;

  return {
    epochId: input.epoch.id,
    epochNumber: input.epoch.epochNumber,
    expiresAt,
    pools,
    claims,
    rollovers,
    nextEpoch: {
      epochNumber: input.epoch.epochNumber + 1,
      startsAt: nextStartsAt,
      endsAt: addDays(nextStartsAt, nextRules.epochDurationDays),
      workBudgetPi: computePoolBudgetPi(
        pools.WORK.potBalanceAfterPi,
        nextRules,
      ),
      policingBudgetPi: computePoolBudgetPi(
        pools.POLICING.potBalanceAfterPi,
        nextRules,
      ),
      referralBudgetPi: computePoolBudgetPi(
        pools.REFERRAL.potBalanceAfterPi,
        nextRules,
      ),
    },
  };
}

function rejectClaim(
  code: Extract<EpochClaimDecision, { action: "reject" }>["code"],
  status: Extract<EpochClaimDecision, { action: "reject" }>["status"],
  message: string,
): EpochClaimDecision {
  return { action: "reject", code, status, message };
}

export function decideEpochClaim(
  snapshot: EpochClaimSnapshot,
  callerId: string,
  now: Date,
): EpochClaimDecision {
  const claim = snapshot.claim;
  if (!claim) {
    return rejectClaim("not_found", 404, "Epoch payout claim not found");
  }
  if (claim.userId !== callerId) {
    return rejectClaim(
      "forbidden",
      403,
      "You can only claim your own epoch payout",
    );
  }
  if (claim.status === "CLAIMED") {
    return rejectClaim(
      "not_claimable",
      409,
      "Epoch payout has already been claimed",
    );
  }
  if (claim.status === "EXPIRED") {
    return rejectClaim("not_claimable", 409, "Epoch payout has expired");
  }
  if (claim.status !== "CLAIMABLE") {
    return rejectClaim(
      "not_claimable",
      409,
      "Epoch payout is not claimable",
    );
  }
  if (!(claim.expiresAt.getTime() > now.getTime())) {
    return rejectClaim("not_claimable", 409, "Epoch payout has expired");
  }
  const amountPi = floorToStroops(claim.amountPi);
  if (!Number.isFinite(amountPi) || amountPi <= 0) {
    return rejectClaim(
      "not_claimable",
      409,
      "Epoch payout amount is not claimable",
    );
  }
  return { action: "claim", amountPi };
}

function sumPositiveShares(
  rows: readonly Readonly<{ shares: number }>[],
): number {
  let total = 0;
  for (const row of rows) {
    if (Number.isFinite(row.shares) && row.shares > 0) {
      total += row.shares;
    }
  }
  return total;
}

function compareNewestFirst(
  a: { createdAt: Date; id: string },
  b: { createdAt: Date; id: string },
): number {
  const byTime = b.createdAt.getTime() - a.createdAt.getTime();
  if (byTime !== 0) {
    return byTime;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? 1 : -1;
}

export function buildActiveEpochSummary(
  snapshot: EpochSummarySnapshot,
  userId?: string,
  now: Date = new Date(),
): EpochActiveEpochSummary | null {
  const epoch = snapshot.epoch;
  if (!epoch) {
    return null;
  }

  const budgets = epochBudgets(epoch);
  const ruleSnapshot = resolveEpochRuleSnapshot(epoch);
  const totalShares: Record<EpochPool, number> = emptyPoolTotals();
  const effectiveRatePi: Record<EpochPool, number> = emptyPoolTotals();
  const poolPlans: Record<
    EpochPool,
    ReturnType<typeof planEpochPoolSettlement>
  > = {} as Record<EpochPool, ReturnType<typeof planEpochPoolSettlement>>;
  const msRemaining = Math.max(0, epoch.endsAt.getTime() - now.getTime());

  for (const pool of EPOCH_POOLS) {
    const poolShares = snapshot.shares.filter((share) => share.pool === pool);
    totalShares[pool] = sumPositiveShares(poolShares);
    const plan = planEpochPoolSettlement({
      pool,
      budgetPi: budgets[pool],
      userShares: poolShares.map((share) => ({
        userId: share.userId,
        shares: share.shares,
      })),
      expiresAt: epoch.endsAt,
      ruleSnapshot,
    });
    poolPlans[pool] = plan;
    effectiveRatePi[pool] = plan.effectiveRate;
  }

  if (!userId) {
    return {
      epochId: epoch.id,
      epochNumber: epoch.epochNumber,
      startsAt: epoch.startsAt,
      endsAt: epoch.endsAt,
      msRemaining,
      workBudgetPi: epoch.workBudgetPi,
      policingBudgetPi: epoch.policingBudgetPi,
      referralBudgetPi: epoch.referralBudgetPi,
      totalShares,
      effectiveRatePi,
      user: null,
    };
  }

  const userShares: Record<EpochPool, number> = emptyPoolTotals();
  const estimatedPayoutPi: Record<EpochPool, number> = emptyPoolTotals();
  const willRollOver: Record<EpochPool, boolean> = {
    WORK: false,
    POLICING: false,
    REFERRAL: false,
  };

  for (const pool of EPOCH_POOLS) {
    const poolRows = snapshot.shares.filter(
      (share) => share.pool === pool && share.userId === userId,
    );
    userShares[pool] = sumPositiveShares(poolRows);
    const plan = poolPlans[pool];
    estimatedPayoutPi[pool] =
      plan.claims.find((claim) => claim.userId === userId)?.amountPi ?? 0;
    willRollOver[pool] = plan.rollovers.some(
      (rollover) => rollover.userId === userId,
    );
  }

  const rolloverShares: Record<EpochPool, number> = snapshot.rolloverShares
    ? { ...snapshot.rolloverShares }
    : emptyPoolTotals();

  const claims = [...snapshot.userClaims].sort(compareNewestFirst);

  return {
    epochId: epoch.id,
    epochNumber: epoch.epochNumber,
    startsAt: epoch.startsAt,
    endsAt: epoch.endsAt,
    msRemaining,
    workBudgetPi: epoch.workBudgetPi,
    policingBudgetPi: epoch.policingBudgetPi,
    referralBudgetPi: epoch.referralBudgetPi,
    totalShares,
    effectiveRatePi,
    user: {
      shares: userShares,
      estimatedPayoutPi,
      rolloverShares,
      willRollOver,
      claims,
    },
  };
}

export function createEpochService(deps: EpochServiceDeps): EpochService {
  const {
    stores,
    events,
    now = () => new Date(),
    onEventError,
  } = deps;

  function reportEventError(error: unknown, eventName: EpochEvent["name"]) {
    try {
      onEventError?.(error, eventName);
    } catch {
      // Event error reporting is best-effort.
    }
  }

  async function claimEpochPayout(
    caller: PaymentCaller,
    claimId: string,
  ): Promise<Settled<{ claimId: string; amountPi: number }>> {
    try {
      const currentNow = now();
      const decision = await stores.claimPayout(
        claimId,
        caller.id,
        currentNow,
        (snapshot) => decideEpochClaim(snapshot, caller.id, currentNow),
      );

      if (decision.action === "reject") {
        return {
          ok: false,
          failure: decision.code,
          status: decision.status,
          message: decision.message,
        };
      }

      const event: EpochEvent = {
        id: buildEpochEventId.claimPayout(claimId),
        name: "payments/app-to-user",
        data: {
          type: "EPOCH_PAYOUT",
          purpose: claimId,
          amount: decision.amountPi,
          uid: caller.uid,
          memo: formatEpochPayoutMemo(),
        },
      };

      try {
        await events.send(event);
      } catch (error) {
        reportEventError(error, event.name);

        let rolledBack = false;
        try {
          const rollback = await stores.rollbackClaimPayout({
            claimId,
            callerId: caller.id,
            claimedAt: currentNow,
            now: now(),
          });
          rolledBack = rollback.rolledBack;
        } catch (rollbackError) {
          reportEventError(rollbackError, event.name);
          rolledBack = false;
        }

        return {
          ok: false,
          failure: "provider_unavailable",
          status: 503,
          message: rolledBack
            ? "Failed to emit epoch payout event; claim was restored and can be retried"
            : "Failed to emit epoch payout event after claim commit",
          retryable: true,
          committed: !rolledBack,
        };
      }

      return { ok: true, claimId, amountPi: decision.amountPi };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        failure: "provider_unavailable",
        status: 503,
        message,
        retryable: true,
      };
    }
  }

  async function getActiveEpochSummary(
    userId?: string,
  ): Promise<EpochActiveEpochSummary | null> {
    const snapshot = await stores.getActiveEpochSnapshot(userId);
    return buildActiveEpochSummary(snapshot, userId, now());
  }

  return { claimEpochPayout, getActiveEpochSummary };
}
