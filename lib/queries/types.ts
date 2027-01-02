import type * as $Enums from "@/generated/prisma/enums";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import type { UserOnboardingState } from "@/lib/onboarding/state";

export type GeoBoundingBox = {
  minLat: number;
  maxLat: number;
  minLng: number | null;
  maxLng: number | null;
};

export type TreeMapItem = {
  id: string;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  status: $Enums.TreeStatus;
  isAuthentic: boolean;
  createdAt: Date;
  planter: {
    username: string;
  };
  verificationBadge?: string | null;
  speciesName?: string | null;
  thumbnailUrl?: string | null;
  verificationCount?: number;
  localBounty?: { id: string; title: string } | null;
  hasOpenMilestone?: boolean;
  verifiedMilestoneStages?: string[];
};

export type TreeData = TreeMapItem;

export type TreeMapItemWithDistance = TreeMapItem & {
  distance?: number;
};

export type RecentVerifiedTree = {
  id: string;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  createdAt: Date;
  planter: {
    username: string;
  };
  _count: {
    verifications: number;
  };
  mediaEvidence: {
    url: string;
  }[];
  verificationBadge?: string | null;
};

export type PublicTreeSitemapItem = {
  id: string;
  updatedAt: Date;
};

export type TreeMapQueryParams = {
  latitude?: number | null;
  longitude?: number | null;
  status?: $Enums.TreeStatus | null;
  stage?: LivingGridStageFilter | null;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange | null;
  sortBy?: "distance" | "newest" | "oldest";
  radius?: number;
  limit?: number;
  offset?: number;
  query?: string | null;
  now?: Date;
};

export type TreeMapPageResult = {
  trees: TreeMapItemWithDistance[];
  hasMore: boolean;
  nextOffset: number;
  totalMatching: number;
};

export type LocalBountyGroveSummary = {
  id: string;
  name: string;
  slug: string;
  isPublic: boolean;
};

export type LocalBountySummary = {
  id: string;
  title: string;
  description: string | null;
  totalBounty: number;
  bountyClaimed?: number;
  taxRateApplied?: number;
  radius: number;
  centerLatitude: number;
  centerLongitude: number;
  location: string | null;
  startDate: Date;
  endDate: Date;
  mode?: $Enums.LocalBountyMode;
  creatorId?: string;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  h3Resolution?: number | null;
  h3CoverageCount?: number;
  grove?: LocalBountyGroveSummary | null;
};

export type BountyCardItem = {
  id: string;
  title: string;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  location?: string | null;
  startDate: Date;
  endDate: Date;
  totalBounty: number;
  paymentId?: string | null;
  mode?: $Enums.LocalBountyMode;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
};

export type EligibleBountyOption = {
  id: string;
  title: string;
  mode: LocalBountyMode;
  totalBounty: number;
  bountyClaimed: number;
  remainingPoolPi: number;
  endDate: Date;
  location: string | null;
  hasPolygonBoundary: boolean;
};

export type BountyHuntTrancheReward = {
  stage: $Enums.MilestoneStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
};

export type BountyHuntDetail = LocalBountySummary & {
  paymentId: string | null;
  creator: {
    username: string;
    id: string;
  };
  trees: { isAuthentic: boolean; status?: $Enums.TreeStatus }[];
  _count: { participantRewards: number };
  mode?: $Enums.LocalBountyMode;
  bountyClaimed?: number;
  survival90SweptAt?: Date | null;
  survival365SweptAt?: Date | null;
  taxRateApplied?: number;
  sweepEmptyTranchesToGlobal?: boolean;
  rolloverCycle?: number;
  rolledFromBountyId?: string | null;
  rolledFromStage?: $Enums.MilestoneStage | null;
  trancheRewards?: BountyHuntTrancheReward[];
  pendingStageTrees?: Partial<Record<$Enums.MilestoneStage, number>>;
  hasPendingDeposit?: boolean;
  participantCount?: number;
};

export type NearbyTree = {
  id: string;
  latitude: number;
  longitude: number;
  additionalInfo: string | null;
  localBounty: LocalBountySummary | null;
  mediaEvidence: { id: string; type: $Enums.MediaType; url: string }[];
  milestones: { id: string; stage: $Enums.MilestoneStage }[];
};

export type VerificationMissionStageLabel =
  | "1-Year Survival"
  | "90-Day Survival"
  | "Day-0 Planting";

export type VerificationMission = {
  h3Res7: string;
  zoneCode: string;
  pendingPlantingCount: number;
  pendingSurvivalCount: number;
  totalPending: number;
  nearestDistanceMeters: number;
  nextStageLabel: VerificationMissionStageLabel;
};

export type VerificationMissionsResult = {
  eligible: boolean;
  restrictionReason?: "restricted_tier";
  missions: VerificationMission[];
  totalPendingTrees: number;
};

export type TreeMilestoneVerificationSummary = {
  id: string;
  createdAt: Date;
  rewardSettled: boolean;
  verifier: { username: string };
};

export type TreeMilestoneSummary = {
  id: string;
  stage: $Enums.MilestoneStage;
  status: $Enums.MilestoneStatus;
  windowOpensAt: Date | null;
  windowClosesAt: Date | null;
  openedLocalAt: Date | null;
  escalatedJuryAt?: Date | null;
  verifiedAt: Date | null;
  rejectedAt?: Date | null;
  aiSummary: string | null;
  aiReuploadUsed: boolean;
  legacyGrandfathered: boolean;
  requiresLandmarkPhoto?: boolean;
  createdAt: Date;
  updatedAt: Date;
  verificationCount?: number;
  verifications?: TreeMilestoneVerificationSummary[];
};

export type TreeDetail = {
  id: string;
  status: $Enums.TreeStatus;
  isAuthentic: boolean;
  rewardClaimed: boolean;
  additionalInfo: string | null;
  speciesName?: string | null;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  publicHexBoundary: [number, number][];
  countryCode?: string | null;
  createdAt: Date;
  localBounty: LocalBountySummary | null;
  planter: { id: string; username: string; supporterUntil?: Date | null };
  mediaEvidence: {
    id: string;
    type: $Enums.MediaType;
    url: string;
    milestoneId?: string | null;
  }[];
  report: { id: string } | null;
  milestones: TreeMilestoneSummary[];
  verifications: {
    id: string;
    createdAt: Date;
    rewardClaimed: boolean;
    verifier: { username: string };
  }[];
};

export type UnverifiedTreeSummary = {
  id: string;
  latitude: number;
  longitude: number;
  createdAt: Date;
  status: $Enums.TreeStatus;
  isAuthentic?: boolean;
  failedMilestoneStage?: $Enums.MilestoneStage | null;
  failedMilestoneStatus?: "VERIFIED_FAKE" | "EXPIRED_DEAD" | null;
};

export type TreeForReportRecord = {
  id: string;
  isAuthentic: boolean;
  createdAt: Date;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  publicHexBoundary: [number, number][];
  planter: { id: string; username: string };
  verifications: { verifierId: string }[];
  report: { id: string } | null;
  milestones?: {
    id: string;
    stage: $Enums.MilestoneStage;
    status: $Enums.MilestoneStatus;
    verifiedAt: Date | null;
    verifications: { verifierId: string }[];
  }[];
};

export type TreeForReport = TreeForReportRecord | null;

export type TreeCodeResult = { code: string } | null;

export type UserProfile = {
  noOfReferrals: number;
  verifiedReferrals?: number;
  points: number;
  policingPoints: number;
  trustScore: number;
  trustTier: $Enums.TrustTier;
  accurateVerifications: number;
  totalVerifications: number;
  stewardSuspendedUntil: Date | null;
  supporterUntil: Date | null;
  freeAiRecsRemaining: number;
  piNotificationsEnabled: boolean;
  onboardingState: UserOnboardingState;
  starterChecklistDismissedAt: string | null;
  unreadNotificationCount: number;
  milestoneVerificationsCount: number;
  createdBountiesCount: number;
  claimedPayoutsCount: number;
  _count: { plantedTrees: number; treeVerifications: number };
  bountyRewards: {
    id: string;
    treesPlanted: number;
    treesVerified: number;
    localBounty: {
      title: string;
      endDate?: Date;
      mode?: $Enums.LocalBountyMode;
    };
  }[];
  treeRecommendations: {
    id: string;
    commonName: string | null;
    scientificName: string | null;
    description: string | null;
    error: string | null;
    latitude: number;
    longitude: number;
    status: $Enums.TreeRecommendationStatus;
    recommendedAt?: Date;
    debitKind?: $Enums.RecommendationDebitKind | null;
    pointsDebited?: number | null;
  }[];
};

export type UserExchangeHistoryItem = {
  id: string;
  amount: number;
  updatedAt: Date;
  status: $Enums.PointsExchangeStatus;
};

export type UserRewardsSummary = {
  points: number;
  nextClaimDate: Date;
  verifiedOrPlantedAuthTrees: boolean;
  hasPendingExchange: boolean;
  exchangeHistory: UserExchangeHistoryItem[];
};

export type ReferrerSummary = {
  username: string;
};

export type ReferralLeaderboardEntry = {
  username: string;
  noOfReferrals: number;
};

export type PublicPot = {
  balance: number;
  name: string;
  revenueFraction: number;
};

export type PublicActiveRewardEpoch = {
  id: string;
  epochNumber: number;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
};

export type EpochTrancheStageRewardQueryRow = {
  userId: string;
  stage: $Enums.MilestoneStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
};

export type EpochTrancheRewardQueryRow = {
  id: string;
  localBountyId: string;
  userId: string;
  stage: $Enums.MilestoneStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  pendingStageTrees?: number;
  createdAt: Date;
  localBounty: {
    id: string;
    title: string;
    endDate: Date;
    totalBounty: number;
    bountyClaimed: number;
    mode: $Enums.LocalBountyMode;
    paymentId: string | null;
    survival90SweptAt: Date | null;
    survival365SweptAt: Date | null;
    taxRateApplied?: number;
    trancheRewards: EpochTrancheStageRewardQueryRow[];
  };
};

export type EpochAccountQueryRow = {
  trustScore: number;
  trustTier: $Enums.TrustTier;
  points: number;
  supporterUntil: Date | null;
  freeAiRecsRemaining: number;
  lastOperationalRefillAt: Date | null;
};

export type EpochPayoutClaimQueryRow = {
  id: string;
  epochId: string;
  epochNumber: number;
  pool: $Enums.EpochPool;
  shares: number;
  amountPi: number;
  status: $Enums.EpochPayoutStatus;
  expiresAt: Date;
  claimedAt: Date | null;
  createdAt: Date;
  paymentStatus?: $Enums.PiTransactionStatus | null;
  piTransactionLink?: string | null;
};

export type EpochAdoptionRewardQueryRow = {
  id: string;
  adoptionId: string;
  treeId: string;
  treeName: string;
  stage: "SURVIVAL_90D" | "SURVIVAL_365D";
  amountPi: number;
  status: "LOCKED" | "CLAIMABLE" | "CLAIMED" | "SWEPT_TO_POTS";
  unlockedAt: Date | null;
  claimedAt: Date | null;
  sweptAt: Date | null;
};

export type EpochRewardsSummaryQueryData = {
  trancheRewards: EpochTrancheRewardQueryRow[];
  epochClaims: EpochPayoutClaimQueryRow[];
  adoptionRewards: EpochAdoptionRewardQueryRow[];
  account: EpochAccountQueryRow | null;
  pendingTrees: number;
};

export type SiteStats = {
  treesSubmitted: number;
  treesPublicListed: number;
  treesConfirmedPlanting: number;
  treesSurvived90d: number;
  treesSurvived365d: number;
  totalVerifications: number;
  registeredUsers: number;
  openPoolBalancePi: number;
  reservedClaimsPi: number;
  activeCountries: number;
  pots: PublicPot[];
};

export type ExchangeDetails = {
  id: string;
  amount: number;
  pointsTraded: number;
  status: $Enums.PointsExchangeStatus;
  type: $Enums.PointsExchangeType;
  lastExchange: Date;
  createdAt: Date;
  piTransactionLink: string | null;
};

export type ParticipantRewardDetail = {
  localBounty: {
    title: string;
    id: string;
    endDate: Date;
    startDate: Date;
    bountyClaimed: number;
    totalBounty: number;
    mode?: $Enums.LocalBountyMode;
    paymentId?: string | null;
    participantRewards: {
      treesVerified: number;
      treesPlanted: number;
    }[];
  };
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  userId: string;
  claimedAmount?: number | null;
  pendingStageTrees?: number;
};

export type CompletedTreeRecommendation = {
  id: string;
  userId: string;
  status: $Enums.TreeRecommendationStatus;
  commonName: string | null;
  scientificName: string | null;
  description: string | null;
  imageUrl: string | null;
  plantingSeason: string | null;
  plantingDepth: string | null;
  spacing: string | null;
  wateringNeeds: string | null;
  sunlightNeeds: string | null;
  soilRequirements: string | null;
  growthRate: string | null;
  matureHeight: string | null;
  matureWidth: string | null;
  recommendedClimate: string | null;
  nativeToRegion: boolean;
  indigenousUses: string | null;
  carbonSequestration: string | null;
  wildlifeValue: string | null;
  otherBenefits: string | null;
  recommendationReason: string | null;
  latitude: number;
  longitude: number;
};

export type ReportDetails = {
  id: string;
  status: $Enums.TreeReportStatus;
  resolver: string | null;
  report: string;
  createdAt: Date;
  updatedAt: Date;
  milestone?: {
    id: string;
    stage: $Enums.MilestoneStage;
    status: $Enums.MilestoneStatus;
  } | null;
  tree: {
    id: string;
    isAuthentic: boolean;
    createdAt: Date;
    planter: { id: string; username: string };
    verifications: {
      verifier: { id: string; username: string };
    }[];
  };
  reporter: { id: string; username: string };
};

export type AdminUserSummary = {
  id: string;
  username: string;
  points: number;
  policingPoints: number;
  isActive: boolean;
};
