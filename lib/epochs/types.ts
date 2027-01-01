import type {
  EpochPayoutStatus,
  EpochPool,
  EpochShareSource,
  EpochShareStatus,
  EpochStatus,
} from "@/generated/prisma/enums";
import type { UserNotifyEventData } from "@/lib/notifications/triggers";
import type {
  PaymentCaller,
  PaymentFailure,
  Settled,
} from "@/lib/payments/types";
import type { EpochShareWeights } from "@/types/config";

export type {
  EpochPayoutStatus,
  EpochPool,
  EpochShareSource,
  EpochShareStatus,
  EpochStatus,
};

export const EPOCH_POOLS = ["WORK", "POLICING", "REFERRAL"] as const;

export const EPOCH_GENESIS_SOURCE_ID = "genesis-v2" as const;

/**
 * Canonical meaning of `EpochShare.sourceId` for each share source type
 * (pre-flight ruling #3). GENESIS_MIGRATION uses the literal `genesis-v2`.
 */
export type EpochShareSourceIdKind =
  | "milestoneId"
  | "juryAssignmentId"
  | "reportId"
  | "referredUserId"
  | "closingEpochId"
  | "genesis-v2";

export const EPOCH_SHARE_SOURCE_ID_KIND: Readonly<
  Record<EpochShareSource, EpochShareSourceIdKind>
> = Object.freeze({
  MILESTONE_PLANTING: "milestoneId",
  MILESTONE_90D: "milestoneId",
  MILESTONE_365D: "milestoneId",
  LOCAL_VERIFY: "milestoneId",
  JURY_VERIFY: "milestoneId",
  HONEYPOT_PASS: "juryAssignmentId",
  POLICING_REPORT: "reportId",
  DISPUTE_PANEL: "reportId",
  REFERRAL_ACTIVATE: "referredUserId",
  REFERRAL_90D: "referredUserId",
  ROLLOVER: "closingEpochId",
  GENESIS_MIGRATION: "genesis-v2",
});

export type EpochUserShare = Readonly<{
  userId: string;
  shares: number;
}>;

export type RewardEpochSnapshotColumns = Readonly<{
  workCapPerSharePi: number | null;
  policingCapPerSharePi: number | null;
  referralCapPerSharePi: number | null;
  minPotPi: number | null;
  potReleaseFraction: number | null;
  concentrationCap: number | null;
  concentrationMinEarners: number | null;
  minClaimPi: number | null;
  claimExpiryDays: number | null;
  epochDurationDays: number | null;
  workWeightsJson: unknown;
}>;

export type EpochRuleSnapshot = Readonly<{
  workCapPerSharePi: number;
  policingCapPerSharePi: number;
  referralCapPerSharePi: number;
  minPotPi: number;
  potReleaseFraction: number;
  concentrationCap: number;
  concentrationMinEarners: number;
  minClaimPi: number;
  claimExpiryDays: number;
  epochDurationDays: number;
  workWeightsJson: EpochShareWeights;
}>;

export type EpochPoolSettlementInput = Readonly<{
  pool: EpochPool;
  budgetPi: number;
  userShares: readonly EpochUserShare[];
  expiresAt: Date;
  ruleSnapshot?: EpochRuleSnapshot;
}>;

export type EpochPayoutClaimPlan = Readonly<{
  userId: string;
  shares: number;
  amountPi: number;
  expiresAt: Date;
}>;

export type EpochRolloverPlan = Readonly<{
  userId: string;
  shares: number;
}>;

export type EpochPoolSettlementPlan = Readonly<{
  claims: EpochPayoutClaimPlan[];
  rollovers: EpochRolloverPlan[];
  totalAllocatedPi: number;
  unspentBudgetPi: number;
  effectiveRate: number;
}>;

export type EpochEventIds = Readonly<{
  epochSettled: (epochNumber: number) => string;
  claimPayout: (claimId: string) => string;
  tgEpochSettled: (epochNumber: number) => string;
}>;

export type EpochPoolTotals = Readonly<Record<EpochPool, number>>;

export type EpochEvent =
  | Readonly<{
      id: string;
      name: "payments/app-to-user";
      data: Readonly<{
        memo: string;
        amount: number;
        purpose: string;
        uid: string;
        type: "EPOCH_PAYOUT";
      }>;
    }>
  | Readonly<{
      id: string;
      name: "notifications/user.notify";
      data: UserNotifyEventData;
    }>
  | Readonly<{
      id: string;
      name: "notifications/telegram.post";
      data: Readonly<{
        message: string;
        type: "BROADCAST";
      }>;
    }>;

export type EpochEventPort = Readonly<{
  send(event: EpochEvent): Promise<void>;
}>;

export type EpochStepPort = Readonly<{
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  emit(stepId: string, event: EpochEvent): Promise<void>;
}>;

export type EpochActiveEpochSnapshot = Readonly<{
  id: string;
  epochNumber: number;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
}> &
  Partial<RewardEpochSnapshotColumns>;

export type EpochActiveSummaryClaim = Readonly<{
  id: string;
  epochId: string;
  pool: EpochPool;
  shares: number;
  amountPi: number;
  status: EpochPayoutStatus;
  expiresAt: Date;
  claimedAt: Date | null;
  createdAt: Date;
}>;

export type EpochSummarySnapshot = Readonly<{
  epoch: EpochActiveEpochSnapshot | null;
  shares: readonly Readonly<{
    userId: string;
    pool: EpochPool;
    shares: number;
  }>[];
  userClaims: readonly EpochActiveSummaryClaim[];
  rolloverShares?: EpochPoolTotals;
}>;

export type EpochActiveEpochSummary = Readonly<{
  epochId: string;
  epochNumber: number;
  startsAt: Date;
  endsAt: Date;
  msRemaining: number;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
  totalShares: EpochPoolTotals;
  effectiveRatePi: EpochPoolTotals;
  user: null | Readonly<{
    shares: EpochPoolTotals;
    estimatedPayoutPi: EpochPoolTotals;
    rolloverShares: EpochPoolTotals;
    willRollOver: Readonly<Record<EpochPool, boolean>>;
    claims: readonly EpochActiveSummaryClaim[];
  }>;
}>;

export type EpochClaimSnapshot = Readonly<{
  claim: null | Readonly<{
    id: string;
    userId: string;
    status: EpochPayoutStatus;
    expiresAt: Date;
    amountPi: number;
  }>;
}>;

export type EpochClaimFailureCode = Extract<
  PaymentFailure["failure"],
  "not_found" | "forbidden" | "not_claimable"
>;

export type EpochClaimDecision =
  | Readonly<{ action: "claim"; amountPi: number }>
  | Readonly<{
      action: "reject";
      code: EpochClaimFailureCode;
      status: 403 | 404 | 409;
      message: string;
    }>;

export type EpochDueEpochRecord = Readonly<{
  id: string;
  epochNumber: number;
  status: EpochStatus;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
}> &
  Partial<RewardEpochSnapshotColumns>;

export type EpochActiveShareRecord = Readonly<{
  userId: string;
  pool: EpochPool;
  shares: number;
}>;

export type EpochPoolClosePlan = Readonly<{
  pool: EpochPool;
  potName: string;
  declaredBudgetPi: number;
  budgetPi: number;
  potBalanceBeforePi: number;
  potBalanceAfterPi: number;
  totalAllocatedPi: number;
  claims: readonly EpochPayoutClaimPlan[];
  rollovers: readonly EpochRolloverPlan[];
}>;

export type EpochNextEpochPlan = Readonly<{
  epochNumber: number;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
}>;

export type EpochClosePlan = Readonly<{
  epochId: string;
  epochNumber: number;
  expiresAt: Date;
  pools: Readonly<Record<EpochPool, EpochPoolClosePlan>>;
  claims: readonly (EpochPayoutClaimPlan & {
    readonly pool: EpochPool;
  })[];
  rollovers: readonly (EpochRolloverPlan & {
    readonly pool: EpochPool;
  })[];
  nextEpoch: EpochNextEpochPlan;
}>;

export type EpochClaimNotice = Readonly<{
  id: string;
  userId: string;
  pool: EpochPool;
  amountPi: number;
  expiresAt: Date;
}>;

export type EpochCloseDueResult =
  | Readonly<{ outcome: "noop" }>
  | Readonly<{
      outcome: "settled";
      epochId: string;
      epochNumber: number;
      nextEpochId: string;
      nextEpochNumber: number;
      claimsCreated: number;
      rolloversCreated: number;
      claims?: readonly EpochClaimNotice[];
      totalAllocatedPi: EpochPoolTotals;
      nextBudgets: Readonly<{
        workBudgetPi: number;
        policingBudgetPi: number;
        referralBudgetPi: number;
      }>;
    }>;

export type EpochExpiryResult = Readonly<{
  expiredCount: number;
  returnedPi: EpochPoolTotals;
}>;

export type EpochReconcileResult = Readonly<{
  epochClaimsReconciledCompleted: number;
  epochClaimsRevertedClaimable: number;
  epochClaimsExpired: number;
  returnedPi: EpochPoolTotals;
  bountyTranchesRestored: number;
  bountyQuickClaimsRestored: number;
}>;

export type EpochClaimRollbackInput = Readonly<{
  claimId: string;
  callerId: string;
  claimedAt: Date;
  now: Date;
}>;

export type EpochStore = {
  getActiveEpochSnapshot(userId?: string): Promise<EpochSummarySnapshot>;
  claimPayout(
    claimId: string,
    callerId: string,
    now: Date,
    decide: (snapshot: EpochClaimSnapshot) => EpochClaimDecision,
  ): Promise<EpochClaimDecision>;
  rollbackClaimPayout(
    input: EpochClaimRollbackInput,
  ): Promise<{ rolledBack: boolean }>;
  findDueEpoch(
    now: Date,
  ): Promise<{ epochId: string; epochNumber: number } | null>;
  settleDueEpoch(
    epochNumber: number,
    now: Date,
  ): Promise<EpochCloseDueResult>;
  expireUnclaimedPayouts(
    now: Date,
    take: number,
  ): Promise<EpochExpiryResult>;
  reconcileStrandedClaims(
    now: Date,
    graceMinutes: number,
    take: number,
  ): Promise<EpochReconcileResult>;
};

export type EpochServiceDeps = {
  stores: EpochStore;
  events: EpochEventPort;
  now?: () => Date;
  onEventError?: (error: unknown, eventName: EpochEvent["name"]) => void;
};

export type EpochService = {
  claimEpochPayout(
    caller: PaymentCaller,
    claimId: string,
  ): Promise<Settled<{ claimId: string; amountPi: number }>>;
  getActiveEpochSummary(
    userId?: string,
  ): Promise<EpochActiveEpochSummary | null>;
};

export type EpochWorkersDeps = {
  stores: EpochStore;
  now?: () => Date;
};

export type EpochWorkers = {
  closeDueEpoch(steps: EpochStepPort): Promise<EpochCloseDueResult>;
  expireUnclaimedPayouts(steps: EpochStepPort): Promise<EpochExpiryResult>;
  reconcileStrandedClaims(
    steps: EpochStepPort,
  ): Promise<EpochReconcileResult>;
};
