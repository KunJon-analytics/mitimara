import * as z from "zod";
import * as $Enums from "@/generated/prisma/enums";

const poolTotalsSchema = z.object({
  WORK: z.number(),
  POLICING: z.number(),
  REFERRAL: z.number(),
});

const epochClaimSchema = z.object({
  id: z.string(),
  epochId: z.string(),
  pool: z.nativeEnum($Enums.EpochPool),
  shares: z.number(),
  amountPi: z.number(),
  status: z.nativeEnum($Enums.EpochPayoutStatus),
  expiresAt: z.coerce.date(),
  claimedAt: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
});

export const epochPayoutClaimSchema = epochClaimSchema.extend({
  epochNumber: z.number(),
  paymentStatus: z
    .nativeEnum($Enums.PiTransactionStatus)
    .nullable()
    .optional()
    .default(null),
  piTransactionLink: z.string().nullable().optional().default(null),
});

const epochSummarySchema = z
  .object({
    epochId: z.string(),
    epochNumber: z.number(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    msRemaining: z.number(),
    workBudgetPi: z.number(),
    policingBudgetPi: z.number(),
    referralBudgetPi: z.number(),
    totalShares: poolTotalsSchema,
    effectiveRatePi: poolTotalsSchema.optional(),
    user: z
      .object({
        shares: poolTotalsSchema,
        estimatedPayoutPi: poolTotalsSchema,
        rolloverShares: poolTotalsSchema.optional(),
        willRollOver: z
          .object({
            WORK: z.boolean(),
            POLICING: z.boolean(),
            REFERRAL: z.boolean(),
          })
          .optional(),
        claims: z.array(epochClaimSchema),
      })
      .nullable(),
  })
  .nullable();

const trancheRewardSchema = z.object({
  id: z.string(),
  localBountyId: z.string(),
  stage: z.nativeEnum($Enums.MilestoneStage),
  treesPlanted: z.number(),
  treesVerified: z.number(),
  isClaimed: z.boolean(),
  claimedAmount: z.number().nullable(),
  bountyTitle: z.string(),
  endDate: z.coerce.date(),
  totalBounty: z.number(),
  bountyClaimed: z.number(),
  mode: z.nativeEnum($Enums.LocalBountyMode),
  paymentId: z.string().nullable(),
  survival90SweptAt: z.coerce.date().nullable(),
  survival365SweptAt: z.coerce.date().nullable(),
  unlockDate: z.coerce.date(),
  trancheBudgetPi: z.number(),
  estimatedAmountPi: z.number(),
  status: z.enum([
    "CLAIMABLE",
    "LOCKED",
    "SWEPT",
    "CLAIMED",
    "UNAVAILABLE",
  ]),
  claimable: z.boolean(),
  reason: z.string().nullable(),
});

const adoptionRewardSchema = z.object({
  id: z.string(),
  adoptionId: z.string(),
  treeId: z.string(),
  treeName: z.string(),
  stage: z.enum(["SURVIVAL_90D", "SURVIVAL_365D"]),
  amountPi: z.number(),
  status: z.enum(["LOCKED", "CLAIMABLE", "CLAIMED", "SWEPT_TO_POTS"]),
  unlockedAt: z.coerce.date().nullable(),
  claimedAt: z.coerce.date().nullable(),
  sweptAt: z.coerce.date().nullable(),
});

export const epochRewardsSchema = z.object({
  epoch: epochSummarySchema,
  epochClaims: z.array(epochPayoutClaimSchema),
  trancheRewards: z.array(trancheRewardSchema),
  adoptionRewards: z.array(adoptionRewardSchema).default([]),
  account: z.object({
    trustScore: z.number(),
    trustTier: z.nativeEnum($Enums.TrustTier),
    points: z.number(),
    supporterUntil: z.coerce.date().nullable(),
    freeAiRecsRemaining: z.number(),
    operationalRefill: z.object({
      eligible: z.boolean(),
      reason: z.string().nullable(),
      nextEligibleAt: z.coerce.date().nullable(),
    }),
  }),
});

export type EpochRewardsData = z.infer<typeof epochRewardsSchema>;
export type EpochClaimData = z.infer<typeof epochClaimSchema>;
export type EpochPayoutClaimData = z.infer<typeof epochPayoutClaimSchema>;
export type TrancheRewardData = z.infer<typeof trancheRewardSchema>;
export type AdoptionRewardData = z.infer<typeof adoptionRewardSchema>;
