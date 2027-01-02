import * as z from "zod";
import * as $Enums from "@/generated/prisma/enums";
import { userOnboardingStateSchema } from "@/lib/onboarding/state";

export const profileSchema = z
  .object({
    points: z.number(),
    policingPoints: z.number(),
    noOfReferrals: z.number(),
    verifiedReferrals: z.number().default(0),
    trustScore: z.number(),
    trustTier: z.nativeEnum($Enums.TrustTier),
    accurateVerifications: z.number(),
    totalVerifications: z.number(),
    stewardSuspendedUntil: z.coerce.date().nullable(),
    supporterUntil: z.coerce.date().nullable().default(null),
    freeAiRecsRemaining: z.number().default(0),
    piNotificationsEnabled: z.boolean().default(false),
    onboardingState: userOnboardingStateSchema.default({}),
    starterChecklistDismissedAt: z.string().nullable().default(null),
    unreadNotificationCount: z.number().int().nonnegative().default(0),
    milestoneVerificationsCount: z.number().int().nonnegative().default(0),
    createdBountiesCount: z.number().int().nonnegative().default(0),
    claimedPayoutsCount: z.number().int().nonnegative().default(0),
    activeTreeAdoptionsCount: z.number().int().nonnegative().default(0),
    activeHexAdoptionsCount: z.number().int().nonnegative().default(0),
    sponsoredGrovesCount: z.number().int().nonnegative().default(0),
    _count: z.object({
      plantedTrees: z.number(),
      treeVerifications: z.number(),
    }),
    bountyRewards: z
      .object({
        id: z.string(),
        treesPlanted: z.number(),
        treesVerified: z.number(),
        localBounty: z.object({
          title: z.string(),
          endDate: z.coerce.date().optional(),
          mode: z.nativeEnum($Enums.LocalBountyMode).optional(),
        }),
      })
      .array(),
    treeRecommendations: z
      .object({
        id: z.string(),
        commonName: z.string().nullable(),
        description: z.string().nullable(),
        scientificName: z.string().nullable(),
        error: z.string().nullable(),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        status: z.nativeEnum($Enums.TreeRecommendationStatus),
        recommendedAt: z.coerce.date().optional(),
        debitKind: z.nativeEnum($Enums.RecommendationDebitKind).nullable().optional(),
        pointsDebited: z.number().nullable().optional(),
      })
      .array(),
  })
  .nullable();

export const profileRewardsSchema = z
  .object({
    points: z.number(),
    verifiedOrPlantedAuthTrees: z.boolean(),
    hasPendingExchange: z.boolean(),
    nextClaimDate: z.coerce.date(),

    exchangeHistory: z
      .object({
        id: z.string(),
        amount: z.number(),
        updatedAt: z.coerce.date(),
        status: z.nativeEnum($Enums.PointsExchangeStatus),
      })
      .array(),
  })
  .nullable();

export type ProfileData = z.infer<typeof profileSchema>;
export type ProfileRewardsData = z.infer<typeof profileRewardsSchema>;

export const defaultProfile: ProfileData = null;
