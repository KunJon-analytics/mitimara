import type {
  AiScreenVerdict,
  EpochPool,
  EpochShareSource,
  ExifStatus,
  JuryAssignmentStatus,
  LocalBountyMode,
  MediaType,
  MilestoneStage,
  MilestoneStatus,
  TrustTier,
  TreeReportStatus,
  TreeStatus,
  VerificationChannel,
} from "@/generated/prisma/enums";
import type { Caller } from "@/lib/auth/core";
import type {
  CaptureWarningCode,
  MediaDeleteEvent,
} from "@/lib/media/types";
import type {
  NotificationTriggerPayload,
  UserNotifyEventData,
} from "@/lib/notifications/triggers";
import type { EpochShareWeights } from "@/types/config";

export type {
  AiScreenVerdict,
  EpochPool,
  EpochShareSource,
  ExifStatus,
  JuryAssignmentStatus,
  LocalBountyMode,
  MediaType,
  MilestoneStage,
  MilestoneStatus,
  TrustTier,
  TreeReportStatus,
  TreeStatus,
  VerificationChannel,
};

export type Coords = Readonly<{
  latitude: number;
  longitude: number;
}>;

export type TreeCaller = Readonly<Pick<Caller, "id" | "username">>;

export type TreeAdminCaller = TreeCaller & { readonly isAdmin: true };

export type EditableTreeStatus = "PLANTED" | "LISTED";

export type VerifiableTreeStatus = "LISTED" | "VERIFYING";

export type SkipNearbyTreeReason =
  | "UNREACHABLE"
  | "BARRIER"
  | "PRIVATE_PROPERTY"
  | "OTHER";

export type TreeFailureCode =
  | "not_found"
  | "forbidden"
  | "bounty_not_eligible"
  | "tree_not_editable"
  | "max_evidence_reached"
  | "duplicate_evidence"
  | "tree_too_close"
  | "insufficient_points"
  | "wrong_tree_code"
  | "self_verification"
  | "referral_collusion_blocked"
  | "collusion_pair_limit"
  | "outside_physical_radius"
  | "already_verified"
  | "verification_closed"
  | "insufficient_policing_points"
  | "already_reported"
  | "report_not_pending"
  | "report_escalated"
  | "invalid_media"
  | "provider_unavailable"
  | "daily_plant_limit"
  | "milestone_not_editable"
  | "stale_photo"
  | "exif_location_mismatch"
  | "capture_timestamp_invalid"
  | "verifier_photo_not_distinct"
  | "asset_not_found"
  | "ai_not_rejected"
  | "assignment_not_active"
  | "already_voted"
  | "invalid_vote"
  | "verification_v2_required"
  | "invalid_milestone"
  | "invalid_media_folder"
  | "invalid_media_url"
  | "media_url_mismatch"
  | "active_assignment_exists"
  | "refill_not_eligible";

export type TreeFailure = Readonly<{
  ok: false;
  failure: TreeFailureCode;
  status: 400 | 403 | 404 | 409 | 429 | 503;
  message: string;
  retryable?: boolean;
}>;

export type TreeResult<T> = ({ readonly ok: true } & T) | TreeFailure;


export type TreeConfig = Readonly<{
  appUrl: string;
  siteName: string;
}>;

export type TreeTelegramEventType =
  | "BUG_REPORT"
  | "DEV_MODE"
  | "BROADCAST"
  | "ANNOUNCEMENT";

export type TreePlantedEventData = Readonly<{
  treeId: string;
}>;

export type TreeInfoUpdatedEventData = Readonly<{
  treeId: string;
}>;

export type TreeEvidenceAddedEventData = Readonly<{
  evidenceId: string;
}>;

export type TreeVerificationAddedEventData = Readonly<{
  verificationId: string;
}>;

export type TreeVerificationCompletedEventData = Readonly<{
  treeId: string;
}>;

export type TreeReportedEventData = Readonly<{
  treeId: string;
  report: string;
  reporterId: string;
  reportId?: string;
  reporterUsername?: string;
  treeIsAuthentic?: boolean;
}>;

export type ReportResolvedEventData = Readonly<{
  reportId: string;
  notes: string;
  treeId?: string;
  resolution?: "AGREED" | "DECLINED";
  resolver?: string;
  treeWasAuthentic?: boolean;
  reporterId?: string;
  planterId?: string;
}>;

export type TreeMilestoneScreenEventData = Readonly<{
  milestoneId: string;
  mediaId: string;
  attempt?: number;
  recoveryKey?: string;
}>;

export type TreeTelegramEventData = Readonly<{
  message: string;
  type: TreeTelegramEventType;
}>;

export type TreeH3CellStatsRefreshEventData = Readonly<{
  treeId?: string;
  localBountyId?: string;
  cells?: { h3Index: string; resolution: 6 | 7 | 8 | 9 }[];
}>;

export type TreeEvent =
  | Readonly<{
      id: string;
      name: "tree/tree.planted";
      data: TreePlantedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/info.updated";
      data: TreeInfoUpdatedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/evidence.added";
      data: TreeEvidenceAddedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/verification.added";
      data: TreeVerificationAddedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/verification.completed";
      data: TreeVerificationCompletedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/tree.reported";
      data: TreeReportedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/report.resolved";
      data: ReportResolvedEventData;
    }>
  | Readonly<{
      id: string;
      name: "tree/milestone.screen";
      data: TreeMilestoneScreenEventData;
    }>
  | Readonly<{
      id: string;
      name: "h3/cell-stats.refresh";
      data: TreeH3CellStatsRefreshEventData;
    }>
  | MediaDeleteEvent
  | Readonly<{
      id: string;
      name: "notifications/user.notify";
      data: UserNotifyEventData;
    }>
  | Readonly<{
      id: string;
      name: "notifications/telegram.post";
      data: TreeTelegramEventData;
    }>;

export type ReportableTargetMilestone = Readonly<{
  id: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
  verifications?: readonly Readonly<{ verifierId: string }>[];
}>;

export type ReportableTree = Readonly<{
  isAuthentic: boolean;
  planter: Readonly<{ id: string }>;
  verifications: readonly Readonly<{ verifierId: string }>[];
  report: Readonly<{ id: string }> | null;
  targetMilestone?: ReportableTargetMilestone | null;
}>;

export type Reporter = Readonly<{
  id: string;
  policingPoints: number;
}> | null;

export type TreeReportAuthorization =
  | Readonly<{ canReport: true; reason: null }>
  | Readonly<{ canReport: false; reason: string }>;

export type VerificationUploadAuthSnapshot = Readonly<{
  treeId: string;
  planterId: string;
  archivedAt: Date | null;
  callerId: string;
  callerTrustTier: TrustTier;
  hasOpenLocalMilestone: boolean;
  alreadyVerifiedByCaller: boolean;
  bountyCreatorId?: string | null;
  treeStatus?: TreeStatus;
}>;

export type PriorSubmission = Readonly<{
  latitude: number;
  longitude: number;
  capturedAt: Date;
}>;

export type MilestoneEvidenceContext = Readonly<{
  milestoneId: string;
  treeId: string;
  planterId: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
  treeLatitude: number;
  treeLongitude: number;
  treeArchivedAt: Date | null;
  treeStatus?: TreeStatus;
  treeCountryCode?: string | null;
  previousSubmission?: PriorSubmission | null;
  aiReuploadUsed: boolean;
  rejectedAt: Date | null;
  windowOpensAt?: Date | null;
  windowClosesAt?: Date | null;
  requiresLandmarkPhoto?: boolean;
  imageCount?: number;
}>;

export type MilestoneScreeningContext = Readonly<{
  milestoneId: string;
  treeId: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
  code: string;
  latitude: number;
  longitude: number;
  exifStatus: ExifStatus;
  imageUrls: readonly string[];
  priorImageUrls: readonly string[];
  captureWarnings: readonly CaptureWarningCode[];
  aiSummary: string | null;
}>;

export type LocalVerificationContext = Readonly<{
  milestoneId: string;
  treeId: string;
  planterId: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
  treeLatitude: number;
  treeLongitude: number;
  treeStatus: TreeStatus;
  treeArchivedAt: Date | null;
  planterUsername: string;
  planterReferrer: string | null;
  callerUsername: string;
  callerReferrer: string | null;
  callerTrustTier: TrustTier;
  alreadyVerified: boolean;
  pairwiseCount30d: number;
  planterPhashes: readonly string[];
  planterImageUrls: readonly string[];
  bountyCreatorId?: string | null;
  treeCountryCode?: string | null;
  previousSubmission?: PriorSubmission | null;
}>;

export type MilestoneEvidenceSubmissionResult = Readonly<{
  milestoneId: string;
  treeId: string;
  mediaId: string;
}>;

export type ReferralActivationGrant = Readonly<{
  referrerUserId: string;
  referredUserId: string;
  sourceType: "REFERRAL_ACTIVATE" | "REFERRAL_90D";
  shares: number;
}>;

export type LocalVerificationSubmissionResult = Readonly<{
  verificationId: string;
  milestoneId: string;
  treeId: string;
  settled: boolean;
  milestoneStatus: MilestoneStatus;
  planterId?: string;
  referralActivation?: ReferralActivationGrant | null;
  adoptionNotifications?: NotificationTriggerPayload[];
}>;

export type JuryAssignmentDto = Readonly<{
  assignmentId: string;
  stage: MilestoneStage;
  expiresAt: Date;
  mediaUrls: string[];
  priorMediaUrls: string[];
  latitude: number;
  longitude: number;
  exifStatus: ExifStatus;
  contestReason: string | null;
  aiUnverifiedFlag: boolean;
  captureWarnings: string[];
  gpsAccuracyMeters: number | null;
  matchesPriorLandmark: boolean | null;
  hasLandmarkPhoto: boolean;
}>;

export type JuryVoteResult = Readonly<{
  assignmentId: string;
  outcome: "honeypot_scored" | "submitted";
  passedHoneypot?: boolean;
  suspendedUntil?: Date | null;
  settled?: boolean;
  milestoneStatus?: MilestoneStatus;
  treeId?: string;
  milestoneId?: string;
  planterId?: string;
  referralActivation?: ReferralActivationGrant | null;
  adoptionNotifications?: NotificationTriggerPayload[];
}>;

export type DisputePanelAssignmentDto = Readonly<{
  reportId: string;
  expiresAt: Date;
  reportDueAt: Date;
  treeId: string;
  reportText: string;
  milestoneStage: MilestoneStage | null;
  latitude: number;
  longitude: number;
  mediaUrls: string[];
}>;

export type DisputePanelVoteResult = Readonly<{
  reportId: string;
  autoResolved: boolean;
  escalatedToAdmin: boolean;
  resolution: "AGREED" | "DECLINED" | null;
  treeWasAuthentic?: boolean;
}>;

export type MilestoneScreenApplyResult = Readonly<{
  outcome:
    | "ai_rejected"
    | "open_local"
    | "open_jury"
    | "ai_pending_retry"
    | "ignored";
  nextAttempt?: number;
  nextRetryAt?: Date;
  /** Canonical first IMAGE media id for the milestone, matching listDueAiScreenings. */
  retryMediaId?: string;
}>;

export type DueAiScreening = Readonly<{
  milestoneId: string;
  mediaId: string;
  attempt: number;
}>;

export type EscalateUnverifiedResult = Readonly<{ escalatedCount: number }>;

export type OpenSurvivalWindowsResult = Readonly<{
  openedCount: number;
  expiredDeadCount: number;
  openedMilestones?: readonly SurvivalWindowNoticeMilestone[];
  reminders?: readonly SurvivalWindowReminderMilestone[];
}>;

export type ExpireStaleJuryResult = Readonly<{ expiredCount: number }>;

export type ExpireAiRejectedResult = Readonly<{
  expiredFakeCount: number;
  expiredUnresolvedCount: number;
  adoptionNotifications?: NotificationTriggerPayload[];
}>;

export type DetectCollusionRingsResult = Readonly<{
  clustersDetected: number;
  usersFlagged: number;
  flagsCleared: number;
  usersCleared: number;
}>;

export type EvidenceAuthSnapshot = Readonly<{
  treeId: string;
  planterId: string;
  status: TreeStatus;
  archivedAt: Date | null;
  mediaCount: number;
  hasUploadableMilestone?: boolean;
}>;

export type VerificationSubmissionSnapshot = Readonly<{
  treeId: string;
  planterId: string;
  status: TreeStatus;
  archivedAt: Date | null;
  code: string;
  callerId: string;
  callerPoints: number;
  submissions: readonly boolean[];
  alreadyVerified: boolean;
}>;

export type UserPointAdjustment = Readonly<{
  userId: string;
  ecosystemDelta: number;
  policingDelta: number;
}>;

export type BountyRewardAdjustment = Readonly<{
  userId: string;
  localBountyId: string;
  field: "treesPlanted" | "treesVerified";
  delta: 1 | -1;
  createIfMissing: boolean;
}>;

export type BountyTrancheRewardAdjustment = Readonly<{
  userId: string;
  localBountyId: string;
  stage: MilestoneStage;
  field: "treesPlanted" | "treesVerified";
  delta: 1 | -1;
  createIfMissing: boolean;
}>;

export type EpochShareMint = Readonly<{
  epochId: string;
  userId: string;
  pool: EpochPool;
  sourceType: EpochShareSource;
  sourceId: string;
  shares: number;
}>;

export type ReferralActivationPlan = Readonly<{
  epochId: string;
  planterId: string;
  referrerUsername: string;
  field: "referralActivatedAt" | "referralSurvivalBonusAt";
  pool: "REFERRAL";
  sourceType: "REFERRAL_ACTIVATE" | "REFERRAL_90D";
  sourceId: string;
  shares: number;
}>;

export type VerifierClaimUpdate = Readonly<{
  verificationId: string;
  verifierId: string;
  rewardClaimed: boolean;
}>;

export type AdminLogEntry = Readonly<{
  action: string;
  reason: string;
  admin: string;
}>;

export type VerificationMaturitySnapshot = Readonly<{
  tree: Readonly<{
    id: string;
    status: TreeStatus;
    isAuthentic: boolean;
    planterId: string;
    planterPoints?: number;
    localBountyId: string | null;
    bountyMode?: LocalBountyMode | null;
    rewardClaimed: boolean;
    mediaEvidence: readonly Readonly<{
      url: string;
      type: MediaType;
    }>[];
    planterBountyReward: Readonly<{
      isClaimed: boolean;
      treesPlanted: number;
    }> | null;
  }>;
  verifications: readonly Readonly<{
    id: string;
    verifierId: string;
    treeIsAuthentic: boolean;
    rewardClaimed: boolean;
    verifierPoints?: number;
    bountyReward: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
  }>[];
}>;

export type VerificationMaturityPlan = Readonly<{
  treeId: string;
  status: "MATURED";
  treeIsAuthentic: boolean;
  treeRewardClaimed: boolean;
  userPoints: readonly UserPointAdjustment[];
  verifierRewards: readonly VerifierClaimUpdate[];
  bountyRewards: readonly BountyRewardAdjustment[];
}>;

export type AdditionalTrancheReversalSnapshot = Readonly<{
  stage: MilestoneStage;
  planterTrancheReward: Readonly<{
    isClaimed: boolean;
    treesPlanted: number;
  }> | null;
  verifications: readonly Readonly<{
    verifierId: string;
    treeIsAuthentic: boolean;
    trancheReward: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
  }>[];
}>;

export type ReportResolutionSnapshot = Readonly<{
  openEpochId?: string | null;
  openEpochWeights?: Partial<EpochShareWeights> | null;
  report: Readonly<{
    id: string;
    status: TreeReportStatus;
    reporterId: string;
    reporterPolicingPoints: number;
    milestoneId?: string | null;
    milestoneStage?: MilestoneStage | null;
    milestoneStatus?: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" | null;
  }>;
  tree: Readonly<{
    id: string;
    status?: TreeStatus;
    isAuthentic: boolean;
    archivedAt: Date | null;
    planterId: string;
    planterPoints: number;
    localBountyId: string | null;
    bountyMode?: LocalBountyMode | null;
    rewardClaimed: boolean;
    planterBountyReward: Readonly<{
      isClaimed: boolean;
      treesPlanted: number;
    }> | null;
    planterTrancheReward?: Readonly<{
      isClaimed: boolean;
      treesPlanted: number;
    }> | null;
    milestones?: readonly Readonly<{
      stage: MilestoneStage;
      status: MilestoneStatus;
      legacyGrandfathered: boolean;
    }>[];
  }>;
  verifications: readonly Readonly<{
    id: string;
    verifierId: string;
    treeIsAuthentic: boolean;
    rewardClaimed: boolean;
    verifierPoints: number;
    bountyReward: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
    trancheReward?: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
  }>[];
  milestoneVerifications?: readonly Readonly<{
    verifierId: string;
    treeIsAuthentic: boolean;
    channel?: VerificationChannel;
    trancheReward?: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
  }>[];
  additionalTrancheReversals?: readonly AdditionalTrancheReversalSnapshot[];
}>;

export type ReportResolutionPlan = Readonly<{
  resolution: "AGREED" | "DECLINED";
  treeId: string;
  reportPatch: Readonly<{
    status: "AGREED" | "DECLINED";
    resolver: string;
  }>;
  treePatch: Readonly<{
    status?: TreeStatus;
    isAuthentic?: boolean;
    archivedAt?: Date | null;
    rewardClaimed?: boolean;
  }>;
  userPoints: readonly UserPointAdjustment[];
  verifierRewards: readonly VerifierClaimUpdate[];
  bountyRewards: readonly BountyRewardAdjustment[];
  trancheRewards: readonly BountyTrancheRewardAdjustment[];
  epochShares: readonly EpochShareMint[];
  adminLog: AdminLogEntry;
}>;

export type MilestoneSettlementOutcome =
  | "VERIFIED_AUTHENTIC"
  | "VERIFIED_FAKE";

export type SurvivalMilestoneStage = "SURVIVAL_90D" | "SURVIVAL_365D";

export type SurvivalWindowNoticeMilestone = Readonly<{
  milestoneId: string;
  treeId: string;
  planterId: string;
  stage: SurvivalMilestoneStage;
  windowClosesAt: Date;
}>;

export type SurvivalWindowReminderMilestone = SurvivalWindowNoticeMilestone &
  Readonly<{ bucket: "14d" | "3d" }>;

export type MilestoneSettlementSnapshot = Readonly<{
  openEpochId?: string | null;
  openEpochWeights?: Partial<EpochShareWeights> | null;
  milestone: Readonly<{
    id: string;
    treeId: string;
    stage: MilestoneStage;
    status: MilestoneSettlementOutcome;
    stakeDebited?: number | null;
  }>;
  tree: Readonly<{
    id: string;
    planterId: string;
    status: TreeStatus;
    isAuthentic: boolean;
    dateVerified: Date | null;
    localBountyId: string | null;
    bountyMode?: "QUICK_PLANTING" | "SURVIVAL_ESCROW" | null;
    planterPoints?: number;
    planterTrustTier?: TrustTier | null;
    planterReferrer?: string | null;
    planterReferralActivatedAt?: Date | null;
    planterReferralSurvivalBonusAt?: Date | null;
    planterBountyReward?: Readonly<{ isClaimed: boolean }> | null;
    planterTrancheReward?: Readonly<{ isClaimed: boolean }> | null;
  }>;
  verifications: readonly Readonly<{
    id: string;
    verifierId: string;
    treeIsAuthentic: boolean;
    channel: VerificationChannel;
    rewardSettled: boolean;
    stakeDebited?: number;
    verifierPoints?: number;
    bountyReward?: Readonly<{ isClaimed: boolean }> | null;
    trancheReward?: Readonly<{ isClaimed: boolean }> | null;
  }>[];
}>;

export type MilestoneSettlementTrustUpdate = Readonly<{
  userId: string;
  delta: number;
}>;

export type MilestoneVerifierSettlement = Readonly<{
  verificationId: string;
  verifierId: string;
  rewardSettled: true;
}>;

export type ScheduledMilestoneWindow = Readonly<{
  stage: SurvivalMilestoneStage;
  opensAt: Date;
  closesAt: Date;
}>;

export type MilestoneSettlementPlan = Readonly<{
  milestoneId: string;
  treeId: string;
  milestonePatch: Readonly<{
    status: MilestoneSettlementOutcome;
    verifiedAt: Date;
  }>;
  treePatch: Readonly<{
    status?: TreeStatus;
    isAuthentic?: boolean;
    dateVerified?: Date | null;
  }>;
  userPoints: readonly UserPointAdjustment[];
  trustUpdates: readonly MilestoneSettlementTrustUpdate[];
  verifierRewards: readonly MilestoneVerifierSettlement[];
  bountyRewards: readonly BountyRewardAdjustment[];
  trancheRewards: readonly BountyTrancheRewardAdjustment[];
  epochShares: readonly EpochShareMint[];
  referralActivation: ReferralActivationPlan | null;
  nextMilestoneWindow: ScheduledMilestoneWindow | null;
}>;
