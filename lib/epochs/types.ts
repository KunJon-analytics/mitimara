import type {
  EpochPayoutStatus,
  EpochPool,
  EpochShareSource,
  EpochShareStatus,
  EpochStatus,
} from "@/generated/prisma/enums";

export type {
  EpochPayoutStatus,
  EpochPool,
  EpochShareSource,
  EpochShareStatus,
  EpochStatus,
};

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

export type EpochPoolSettlementInput = Readonly<{
  pool: EpochPool;
  budgetPi: number;
  userShares: readonly EpochUserShare[];
  expiresAt: Date;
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
