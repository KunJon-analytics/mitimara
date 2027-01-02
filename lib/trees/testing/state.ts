import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import type { CaptureWarningCode } from "@/lib/media/types";
import {
  createPrismaCodeError,
  isP2034Error,
  MAX_SERIALIZABLE_RETRIES,
} from "@/lib/shared/prisma-errors";

import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
} from "../rules";
import type {
  AiScreenVerdict,
  ExifStatus,
  JuryAssignmentStatus,
  MediaType,
  MilestoneStage,
  MilestoneStatus,
  TreeConfig,
  TreeFailure,
  TreeFailureCode,
  TreeReportStatus,
  TreeStatus,
  TreeStores,
  TrustTier,
  VerificationChannel,
} from "../types";

export const DEFAULT_TEST_TREE_CONFIG: TreeConfig = {
  appUrl: "https://app.example.test",
  siteName: "MitiMara",
};

export type InMemoryTreeUser = {
  id: string;
  username: string;
  points: number;
  policingPoints: number;
  referrer?: string | null;
  trustScore?: number;
  trustTier?: TrustTier;
  accurateVerifications?: number;
  totalVerifications?: number;
  stewardSuspendedUntil?: Date | null;
  referralActivatedAt?: Date | null;
  referralSurvivalBonusAt?: Date | null;
  lastOperationalRefillAt?: Date | null;
  collusionFlaggedUntil?: Date | null;
  collusionClusterKey?: string | null;
  createdAt?: Date;
};

export type InMemoryLocalBounty = {
  id: string;
  title: string;
  totalBounty?: number;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  startDate: Date;
  endDate: Date;
  paymentId: string | null;
  mode?: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
  creatorId?: string;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  h3Coverage?: string[];
  h3Resolution?: number | null;
};

export type InMemoryRewardEpoch = {
  id: string;
  epochNumber: number;
  status: "OPEN" | "SETTLING" | "SETTLED";
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
  workCapPerSharePi?: number | null;
  policingCapPerSharePi?: number | null;
  referralCapPerSharePi?: number | null;
  minPotPi?: number | null;
  potReleaseFraction?: number | null;
  concentrationCap?: number | null;
  concentrationMinEarners?: number | null;
  minClaimPi?: number | null;
  claimExpiryDays?: number | null;
  epochDurationDays?: number | null;
  workWeightsJson?: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryEpochShare = {
  id: string;
  epochId: string;
  userId: string;
  pool: "WORK" | "POLICING" | "REFERRAL";
  sourceType:
    | "MILESTONE_PLANTING"
    | "MILESTONE_90D"
    | "MILESTONE_365D"
    | "LOCAL_VERIFY"
    | "JURY_VERIFY"
    | "HONEYPOT_PASS"
    | "POLICING_REPORT"
    | "DISPUTE_PANEL"
    | "REFERRAL_ACTIVATE"
    | "REFERRAL_90D"
    | "ROLLOVER"
    | "GENESIS_MIGRATION";
  sourceId: string;
  shares: number;
  status: "ACTIVE" | "REVOKED";
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryBountyTrancheReward = {
  id: string;
  localBountyId: string;
  userId: string;
  stage: MilestoneStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryTree = {
  id: string;
  planterId: string;
  code: string;
  latitude: number;
  longitude: number;
  countryCode?: string | null;
  h3Res6?: string | null;
  h3Res7?: string | null;
  h3Res8?: string | null;
  h3Res9?: string | null;
  h3Res10?: string | null;
  isPublicExactPin?: boolean;
  status: TreeStatus;
  additionalInfo: string | null;
  speciesName?: string | null;
  isAuthentic: boolean;
  rewardClaimed: boolean;
  dateVerified: Date | null;
  localBountyId: string | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
};

export type InMemoryMedia = {
  id: string;
  url: string;
  type: MediaType;
  handle: string | null;
  treeId: string | null;
  treeVerificationId: string | null;
  milestoneId?: string | null;
  milestoneVerificationId?: string | null;
  phash?: string | null;
  exifStatus?: ExifStatus;
  exifTakenAt?: Date | null;
  exifLatitude?: number | null;
  exifLongitude?: number | null;
  capturedLatitude?: number | null;
  capturedLongitude?: number | null;
  capturedAt?: Date | null;
  captureWarnings?: readonly CaptureWarningCode[];
  gpsAccuracyMeters?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsSpeedMps?: number | null;
  isLandmarkPhoto?: boolean;
};

export type InMemoryTreeMilestone = {
  id: string;
  treeId: string;
  stage: MilestoneStage;
  status: MilestoneStatus;
  windowOpensAt: Date | null;
  windowClosesAt: Date | null;
  openedLocalAt: Date | null;
  escalatedJuryAt: Date | null;
  verifiedAt: Date | null;
  aiVerdict: AiScreenVerdict | null;
  aiConfidence: number | null;
  aiSummary: string | null;
  contestReason?: string | null;
  rejectedAt?: Date | null;
  aiRawSignals?: unknown;
  aiReuploadUsed: boolean;
  legacyGrandfathered: boolean;
  stakeDebited?: number | null;
  aiAttempts?: number;
  aiUnverifiedFlag?: boolean;
  aiNextRetryAt?: Date | null;
  requiresLandmarkPhoto?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryMilestoneVerification = {
  id: string;
  milestoneId: string;
  verifierId: string;
  channel: VerificationChannel;
  treeIsAuthentic: boolean;
  verifierLatitude: number | null;
  verifierLongitude: number | null;
  verifierH3Res7?: string | null;
  distanceMeters: number | null;
  stakeDebited: number;
  additionalInfo: string | null;
  rewardSettled: boolean;
  captureWarnings?: readonly CaptureWarningCode[];
  aiContinuityMatched?: boolean | null;
  aiContinuityCheckedAt?: Date | null;
  gpsAccuracyMeters?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsSpeedMps?: number | null;
  appliedMaxDistanceMeters?: number | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryJuryAssignment = {
  id: string;
  stewardId: string;
  milestoneId: string | null;
  honeypotMilestoneId: string | null;
  isHoneypot: boolean;
  status: JuryAssignmentStatus;
  assignedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  passedHoneypot: boolean | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryDisputePanelVote = {
  id: string;
  reportId: string;
  panelistId: string;
  vote: "AGREED" | "DECLINED";
  notes: string;
  createdAt: Date;
};

export type InMemoryDisputePanelAssignment = {
  id: string;
  reportId: string;
  panelistId: string;
  status: JuryAssignmentStatus;
  assignedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryTreeVerification = {
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
  additionalInfo: string | null;
  rewardClaimed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryVerifierTreeSkip = {
  id: string;
  treeId: string;
  verifierId: string;
  reason: string | null;
  createdAt: Date;
};

export type InMemoryTreeReport = {
  id: string;
  treeId: string;
  reporterId: string;
  report: string;
  status: TreeReportStatus;
  resolver: string | null;
  milestoneId?: string | null;
  escalatedToAdmin?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryCollusionClusterFlag = {
  id: string;
  clusterKey: string;
  userIds: string[];
  internalEdgeRatio: number;
  windowDays: number;
  detectedAt: Date;
  expiresAt: Date;
  clearedAt: Date | null;
  clearedBy: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryParticipantReward = {
  id: string;
  localBountyId: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryAdminLogAction = {
  id: string;
  admin: string;
  reason: string;
  action: string;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryTreeAdoption = {
  id: string;
  adopterUserId: string;
  treeId: string;
};

export type InMemoryAdoptionSurvivalReward = {
  id: string;
  adoptionId: string;
  treeId: string;
  planterUserId: string;
  stage: MilestoneStage;
  amountPi: number;
  status: "LOCKED" | "CLAIMABLE" | "CLAIMED" | "SWEPT_TO_POTS";
  unlockedAt: Date | null;
  claimedAt: Date | null;
  sweptAt: Date | null;
  createdAt: Date;
};

export type InMemoryTreePot = {
  name: string;
  balance: number;
};

export type InMemoryTreeStoreSeed = {
  users?: readonly InMemoryTreeUser[];
  localBounties?: readonly InMemoryLocalBounty[];
  trees?: readonly InMemoryTree[];
  media?: readonly InMemoryMedia[];
  verifications?: readonly InMemoryTreeVerification[];
  reports?: readonly InMemoryTreeReport[];
  participantRewards?: readonly InMemoryParticipantReward[];
  adminLogs?: readonly InMemoryAdminLogAction[];
  milestones?: readonly InMemoryTreeMilestone[];
  milestoneVerifications?: readonly InMemoryMilestoneVerification[];
  verifierSkips?: readonly InMemoryVerifierTreeSkip[];
  juryAssignments?: readonly InMemoryJuryAssignment[];
  disputePanelVotes?: readonly InMemoryDisputePanelVote[];
  disputePanelAssignments?: readonly InMemoryDisputePanelAssignment[];
  rewardEpochs?: readonly InMemoryRewardEpoch[];
  epochShares?: readonly InMemoryEpochShare[];
  bountyTrancheRewards?: readonly InMemoryBountyTrancheReward[];
  collusionClusterFlags?: readonly InMemoryCollusionClusterFlag[];
  treeAdoptions?: readonly InMemoryTreeAdoption[];
  adoptionRewards?: readonly InMemoryAdoptionSurvivalReward[];
  pots?: readonly InMemoryTreePot[];
};

export type InMemoryTreeStoresSnapshot = {
  users: InMemoryTreeUser[];
  localBounties: InMemoryLocalBounty[];
  trees: InMemoryTree[];
  media: InMemoryMedia[];
  verifications: InMemoryTreeVerification[];
  reports: InMemoryTreeReport[];
  participantRewards: InMemoryParticipantReward[];
  adminLogs: InMemoryAdminLogAction[];
  milestones: InMemoryTreeMilestone[];
  milestoneVerifications: InMemoryMilestoneVerification[];
  verifierSkips: InMemoryVerifierTreeSkip[];
  juryAssignments: InMemoryJuryAssignment[];
  disputePanelVotes: InMemoryDisputePanelVote[];
  disputePanelAssignments: InMemoryDisputePanelAssignment[];
  rewardEpochs: InMemoryRewardEpoch[];
  epochShares: InMemoryEpochShare[];
  bountyTrancheRewards: InMemoryBountyTrancheReward[];
  collusionClusterFlags: InMemoryCollusionClusterFlag[];
  treeAdoptions: InMemoryTreeAdoption[];
  adoptionRewards: InMemoryAdoptionSurvivalReward[];
  pots: InMemoryTreePot[];
};

export type InMemoryTreeStores = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
  milestones: Map<string, InMemoryTreeMilestone>;
  milestoneVerifications: Map<string, InMemoryMilestoneVerification>;
  verifierSkips: Map<string, InMemoryVerifierTreeSkip>;
  juryAssignments: Map<string, InMemoryJuryAssignment>;
  disputePanelVotes: Map<string, InMemoryDisputePanelVote>;
  disputePanelAssignments: Map<string, InMemoryDisputePanelAssignment>;
  rewardEpochs: Map<string, InMemoryRewardEpoch>;
  epochShares: Map<string, InMemoryEpochShare>;
  bountyTrancheRewards: Map<string, InMemoryBountyTrancheReward>;
  collusionClusterFlags: Map<string, InMemoryCollusionClusterFlag>;
  treeAdoptions: Map<string, InMemoryTreeAdoption>;
  adoptionRewards: Map<string, InMemoryAdoptionSurvivalReward>;
  pots: Map<string, InMemoryTreePot>;
  ports: TreeStores;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryTreeStoresSnapshot;
};

export function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

export function cloneDate(date: Date): Date {
  return new Date(date.getTime());
}

function cloneUser(user: InMemoryTreeUser): InMemoryTreeUser {
  return {
    ...user,
    stewardSuspendedUntil:
      user.stewardSuspendedUntil instanceof Date
        ? cloneDate(user.stewardSuspendedUntil)
        : (user.stewardSuspendedUntil ?? null),
    referralActivatedAt:
      user.referralActivatedAt instanceof Date
        ? cloneDate(user.referralActivatedAt)
        : (user.referralActivatedAt ?? null),
    referralSurvivalBonusAt:
      user.referralSurvivalBonusAt instanceof Date
        ? cloneDate(user.referralSurvivalBonusAt)
        : (user.referralSurvivalBonusAt ?? null),
    lastOperationalRefillAt:
      user.lastOperationalRefillAt instanceof Date
        ? cloneDate(user.lastOperationalRefillAt)
        : (user.lastOperationalRefillAt ?? null),
    collusionFlaggedUntil:
      user.collusionFlaggedUntil instanceof Date
        ? cloneDate(user.collusionFlaggedUntil)
        : (user.collusionFlaggedUntil ?? null),
    collusionClusterKey: user.collusionClusterKey ?? null,
    createdAt:
      user.createdAt instanceof Date ? cloneDate(user.createdAt) : user.createdAt,
  };
}

function cloneBounty(bounty: InMemoryLocalBounty): InMemoryLocalBounty {
  return {
    ...bounty,
    mode: bounty.mode ?? "QUICK_PLANTING",
    boundaryGeoJson:
      bounty.boundaryGeoJson === null || bounty.boundaryGeoJson === undefined
        ? (bounty.boundaryGeoJson ?? null)
        : (JSON.parse(JSON.stringify(bounty.boundaryGeoJson)) as BountyBoundaryGeoJson),
    h3Coverage: bounty.h3Coverage ? [...bounty.h3Coverage] : [],
    h3Resolution: bounty.h3Resolution ?? null,
    startDate: cloneDate(bounty.startDate),
    endDate: cloneDate(bounty.endDate),
  };
}

function cloneSnapshotJson(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "object") {
    return JSON.parse(JSON.stringify(value)) as unknown;
  }
  return value;
}

function cloneRewardEpoch(epoch: InMemoryRewardEpoch): InMemoryRewardEpoch {
  return {
    ...epoch,
    startsAt: cloneDate(epoch.startsAt),
    endsAt: cloneDate(epoch.endsAt),
    workWeightsJson: cloneSnapshotJson(epoch.workWeightsJson),
    createdAt: epoch.createdAt ? cloneDate(epoch.createdAt) : cloneDate(epoch.startsAt),
    updatedAt: epoch.updatedAt ? cloneDate(epoch.updatedAt) : cloneDate(epoch.startsAt),
  };
}

function cloneEpochShare(share: InMemoryEpochShare): InMemoryEpochShare {
  return {
    ...share,
    createdAt: share.createdAt ? cloneDate(share.createdAt) : new Date(0),
    updatedAt: share.updatedAt ? cloneDate(share.updatedAt) : new Date(0),
  };
}

function cloneTrancheReward(
  reward: InMemoryBountyTrancheReward,
): InMemoryBountyTrancheReward {
  return {
    ...reward,
    createdAt: reward.createdAt ? cloneDate(reward.createdAt) : new Date(0),
    updatedAt: reward.updatedAt ? cloneDate(reward.updatedAt) : new Date(0),
  };
}

function cloneCollusionClusterFlag(
  flag: InMemoryCollusionClusterFlag,
): InMemoryCollusionClusterFlag {
  return {
    ...flag,
    userIds: [...flag.userIds],
    detectedAt: cloneDate(flag.detectedAt),
    expiresAt: cloneDate(flag.expiresAt),
    clearedAt: flag.clearedAt ? cloneDate(flag.clearedAt) : null,
    createdAt: cloneDate(flag.createdAt),
    updatedAt: cloneDate(flag.updatedAt),
  };
}

function cloneTree(tree: InMemoryTree): InMemoryTree {
  return {
    ...tree,
    speciesName: tree.speciesName ?? null,
    countryCode: tree.countryCode ?? null,
    h3Res6: tree.h3Res6 ?? null,
    h3Res7: tree.h3Res7 ?? null,
    h3Res8: tree.h3Res8 ?? null,
    h3Res9: tree.h3Res9 ?? null,
    h3Res10: tree.h3Res10 ?? null,
    isPublicExactPin: tree.isPublicExactPin === true,
    dateVerified: tree.dateVerified ? cloneDate(tree.dateVerified) : null,
    createdAt: cloneDate(tree.createdAt),
    updatedAt: cloneDate(tree.updatedAt),
    archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
  };
}

function cloneMedia(media: InMemoryMedia): InMemoryMedia {
  return {
    ...media,
    milestoneId: media.milestoneId ?? null,
    milestoneVerificationId: media.milestoneVerificationId ?? null,
    phash: media.phash ?? null,
    exifStatus: media.exifStatus ?? "UNKNOWN",
    exifTakenAt: media.exifTakenAt ? cloneDate(media.exifTakenAt) : null,
    exifLatitude: media.exifLatitude ?? null,
    exifLongitude: media.exifLongitude ?? null,
    capturedLatitude: media.capturedLatitude ?? null,
    capturedLongitude: media.capturedLongitude ?? null,
    capturedAt: media.capturedAt ? cloneDate(media.capturedAt) : null,
    captureWarnings: media.captureWarnings ? [...media.captureWarnings] : [],
    gpsAccuracyMeters: media.gpsAccuracyMeters ?? null,
    gpsAltitudeMeters: media.gpsAltitudeMeters ?? null,
    gpsSpeedMps: media.gpsSpeedMps ?? null,
    isLandmarkPhoto: media.isLandmarkPhoto === true,
  };
}

function cloneMilestone(
  milestone: InMemoryTreeMilestone,
): InMemoryTreeMilestone {
  return {
    ...milestone,
    windowOpensAt: milestone.windowOpensAt
      ? cloneDate(milestone.windowOpensAt)
      : null,
    windowClosesAt: milestone.windowClosesAt
      ? cloneDate(milestone.windowClosesAt)
      : null,
    openedLocalAt: milestone.openedLocalAt
      ? cloneDate(milestone.openedLocalAt)
      : null,
    escalatedJuryAt: milestone.escalatedJuryAt
      ? cloneDate(milestone.escalatedJuryAt)
      : null,
    verifiedAt: milestone.verifiedAt ? cloneDate(milestone.verifiedAt) : null,
    rejectedAt: milestone.rejectedAt ? cloneDate(milestone.rejectedAt) : null,
    aiAttempts: milestone.aiAttempts ?? 0,
    aiUnverifiedFlag: milestone.aiUnverifiedFlag ?? false,
    aiNextRetryAt: milestone.aiNextRetryAt
      ? cloneDate(milestone.aiNextRetryAt)
      : null,
    requiresLandmarkPhoto: milestone.requiresLandmarkPhoto ?? false,
    createdAt: cloneDate(milestone.createdAt),
    updatedAt: cloneDate(milestone.updatedAt),
  };
}

function cloneMilestoneVerification(
  verification: InMemoryMilestoneVerification,
): InMemoryMilestoneVerification {
  return {
    ...verification,
    verifierH3Res7: verification.verifierH3Res7 ?? null,
    captureWarnings: verification.captureWarnings
      ? [...verification.captureWarnings]
      : [],
    aiContinuityMatched: verification.aiContinuityMatched ?? null,
    aiContinuityCheckedAt: verification.aiContinuityCheckedAt
      ? cloneDate(verification.aiContinuityCheckedAt)
      : null,
    gpsAccuracyMeters: verification.gpsAccuracyMeters ?? null,
    gpsAltitudeMeters: verification.gpsAltitudeMeters ?? null,
    gpsSpeedMps: verification.gpsSpeedMps ?? null,
    appliedMaxDistanceMeters: verification.appliedMaxDistanceMeters ?? null,
    createdAt: cloneDate(verification.createdAt),
    updatedAt: cloneDate(verification.updatedAt),
  };
}

function cloneJuryAssignment(
  assignment: InMemoryJuryAssignment,
): InMemoryJuryAssignment {
  return {
    ...assignment,
    assignedAt: cloneDate(assignment.assignedAt),
    expiresAt: cloneDate(assignment.expiresAt),
    submittedAt: assignment.submittedAt
      ? cloneDate(assignment.submittedAt)
      : null,
    createdAt: cloneDate(assignment.createdAt),
    updatedAt: cloneDate(assignment.updatedAt),
  };
}

function cloneDisputePanelVote(
  vote: InMemoryDisputePanelVote,
): InMemoryDisputePanelVote {
  return {
    ...vote,
    createdAt: cloneDate(vote.createdAt),
  };
}

function cloneDisputePanelAssignment(
  assignment: InMemoryDisputePanelAssignment,
): InMemoryDisputePanelAssignment {
  return {
    ...assignment,
    assignedAt: cloneDate(assignment.assignedAt),
    expiresAt: cloneDate(assignment.expiresAt),
    submittedAt: assignment.submittedAt
      ? cloneDate(assignment.submittedAt)
      : null,
    createdAt: cloneDate(assignment.createdAt),
    updatedAt: cloneDate(assignment.updatedAt),
  };
}

function cloneVerification(
  verification: InMemoryTreeVerification,
): InMemoryTreeVerification {
  return {
    ...verification,
    createdAt: cloneDate(verification.createdAt),
    updatedAt: cloneDate(verification.updatedAt),
  };
}

function cloneVerifierTreeSkip(
  skip: InMemoryVerifierTreeSkip,
): InMemoryVerifierTreeSkip {
  return {
    ...skip,
    createdAt: cloneDate(skip.createdAt),
  };
}

function cloneReport(report: InMemoryTreeReport): InMemoryTreeReport {
  return {
    ...report,
    milestoneId: report.milestoneId ?? null,
    escalatedToAdmin: report.escalatedToAdmin ?? false,
    createdAt: cloneDate(report.createdAt),
    updatedAt: cloneDate(report.updatedAt),
  };
}

function cloneReward(
  reward: InMemoryParticipantReward,
): InMemoryParticipantReward {
  return {
    ...reward,
    createdAt: cloneDate(reward.createdAt),
    updatedAt: cloneDate(reward.updatedAt),
  };
}

function cloneAdminLog(
  log: InMemoryAdminLogAction,
): InMemoryAdminLogAction {
  return {
    ...log,
    createdAt: cloneDate(log.createdAt),
    updatedAt: cloneDate(log.updatedAt),
  };
}

function cloneAdoptionSurvivalReward(
  reward: InMemoryAdoptionSurvivalReward,
): InMemoryAdoptionSurvivalReward {
  return {
    ...reward,
    unlockedAt: reward.unlockedAt ? cloneDate(reward.unlockedAt) : null,
    claimedAt: reward.claimedAt ? cloneDate(reward.claimedAt) : null,
    sweptAt: reward.sweptAt ? cloneDate(reward.sweptAt) : null,
    createdAt: cloneDate(reward.createdAt),
  };
}

export function isEditableStatus(status: TreeStatus): boolean {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

export function isVerifiableStatus(status: TreeStatus): boolean {
  return (VERIFIABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

type TreeStateBackup = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
  milestones: Map<string, InMemoryTreeMilestone>;
  milestoneVerifications: Map<string, InMemoryMilestoneVerification>;
  verifierSkips: Map<string, InMemoryVerifierTreeSkip>;
  juryAssignments: Map<string, InMemoryJuryAssignment>;
  disputePanelVotes: Map<string, InMemoryDisputePanelVote>;
  disputePanelAssignments: Map<string, InMemoryDisputePanelAssignment>;
  rewardEpochs: Map<string, InMemoryRewardEpoch>;
  epochShares: Map<string, InMemoryEpochShare>;
  bountyTrancheRewards: Map<string, InMemoryBountyTrancheReward>;
  collusionClusterFlags: Map<string, InMemoryCollusionClusterFlag>;
  treeAdoptions: Map<string, InMemoryTreeAdoption>;
  adoptionRewards: Map<string, InMemoryAdoptionSurvivalReward>;
  pots: Map<string, InMemoryTreePot>;
};

function restoreMap<K, V>(target: Map<K, V>, source: Map<K, V>): void {
  target.clear();
  for (const [key, value] of source) {
    target.set(key, value);
  }
}

export type InMemoryTreeState = {
  users: Map<string, InMemoryTreeUser>;
  localBounties: Map<string, InMemoryLocalBounty>;
  trees: Map<string, InMemoryTree>;
  media: Map<string, InMemoryMedia>;
  verifications: Map<string, InMemoryTreeVerification>;
  reports: Map<string, InMemoryTreeReport>;
  participantRewards: Map<string, InMemoryParticipantReward>;
  adminLogs: Map<string, InMemoryAdminLogAction>;
  milestones: Map<string, InMemoryTreeMilestone>;
  milestoneVerifications: Map<string, InMemoryMilestoneVerification>;
  verifierSkips: Map<string, InMemoryVerifierTreeSkip>;
  juryAssignments: Map<string, InMemoryJuryAssignment>;
  disputePanelVotes: Map<string, InMemoryDisputePanelVote>;
  disputePanelAssignments: Map<string, InMemoryDisputePanelAssignment>;
  rewardEpochs: Map<string, InMemoryRewardEpoch>;
  epochShares: Map<string, InMemoryEpochShare>;
  bountyTrancheRewards: Map<string, InMemoryBountyTrancheReward>;
  collusionClusterFlags: Map<string, InMemoryCollusionClusterFlag>;
  treeAdoptions: Map<string, InMemoryTreeAdoption>;
  adoptionRewards: Map<string, InMemoryAdoptionSurvivalReward>;
  pots: Map<string, InMemoryTreePot>;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  nextId(prefix: string, exists: (id: string) => boolean): string;
  nextTreeCode(): string;
  runSerializable<T>(
    fn: () => T,
    shouldCommit?: (result: T) => boolean,
  ): Promise<T>;
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryTreeStoresSnapshot;
};

export function createInMemoryState(
  seed: InMemoryTreeStoreSeed = {},
): InMemoryTreeState {
  const users = new Map<string, InMemoryTreeUser>();
  const localBounties = new Map<string, InMemoryLocalBounty>();
  const trees = new Map<string, InMemoryTree>();
  const media = new Map<string, InMemoryMedia>();
  const verifications = new Map<string, InMemoryTreeVerification>();
  const reports = new Map<string, InMemoryTreeReport>();
  const participantRewards = new Map<string, InMemoryParticipantReward>();
  const adminLogs = new Map<string, InMemoryAdminLogAction>();
  const milestones = new Map<string, InMemoryTreeMilestone>();
  const milestoneVerifications = new Map<
    string,
    InMemoryMilestoneVerification
  >();
  const verifierSkips = new Map<string, InMemoryVerifierTreeSkip>();
  const juryAssignments = new Map<string, InMemoryJuryAssignment>();
  const disputePanelVotes = new Map<string, InMemoryDisputePanelVote>();
  const disputePanelAssignments = new Map<
    string,
    InMemoryDisputePanelAssignment
  >();
  const rewardEpochs = new Map<string, InMemoryRewardEpoch>();
  const epochShares = new Map<string, InMemoryEpochShare>();
  const bountyTrancheRewards = new Map<string, InMemoryBountyTrancheReward>();
  const collusionClusterFlags = new Map<
    string,
    InMemoryCollusionClusterFlag
  >();
  const treeAdoptions = new Map<string, InMemoryTreeAdoption>();
  const adoptionRewards = new Map<string, InMemoryAdoptionSurvivalReward>();
  const pots = new Map<string, InMemoryTreePot>();
  const stats = { p2034Injected: 0, p2034Retries: 0 };
  const counters = new Map<string, number>();
  let pendingP2034 = 0;
  let codeSequence = 0;

  for (const user of seed.users ?? []) {
    users.set(user.id, cloneUser(user));
  }
  for (const bounty of seed.localBounties ?? []) {
    localBounties.set(bounty.id, cloneBounty(bounty));
  }
  for (const tree of seed.trees ?? []) {
    trees.set(tree.id, cloneTree(tree));
  }
  for (const item of seed.media ?? []) {
    media.set(item.id, cloneMedia(item));
  }
  for (const verification of seed.verifications ?? []) {
    verifications.set(verification.id, cloneVerification(verification));
  }
  for (const report of seed.reports ?? []) {
    reports.set(report.id, cloneReport(report));
  }
  for (const reward of seed.participantRewards ?? []) {
    participantRewards.set(reward.id, cloneReward(reward));
  }
  for (const log of seed.adminLogs ?? []) {
    adminLogs.set(log.id, cloneAdminLog(log));
  }
  for (const milestone of seed.milestones ?? []) {
    milestones.set(milestone.id, cloneMilestone(milestone));
  }
  for (const verification of seed.milestoneVerifications ?? []) {
    milestoneVerifications.set(
      verification.id,
      cloneMilestoneVerification(verification),
    );
  }
  for (const skip of seed.verifierSkips ?? []) {
    verifierSkips.set(skip.id, cloneVerifierTreeSkip(skip));
  }
  for (const assignment of seed.juryAssignments ?? []) {
    juryAssignments.set(assignment.id, cloneJuryAssignment(assignment));
  }
  for (const vote of seed.disputePanelVotes ?? []) {
    disputePanelVotes.set(vote.id, cloneDisputePanelVote(vote));
  }
  for (const assignment of seed.disputePanelAssignments ?? []) {
    disputePanelAssignments.set(
      assignment.id,
      cloneDisputePanelAssignment(assignment),
    );
  }
  for (const epoch of seed.rewardEpochs ?? []) {
    rewardEpochs.set(epoch.id, cloneRewardEpoch(epoch));
  }
  for (const share of seed.epochShares ?? []) {
    epochShares.set(share.id, cloneEpochShare(share));
  }
  for (const reward of seed.bountyTrancheRewards ?? []) {
    bountyTrancheRewards.set(reward.id, cloneTrancheReward(reward));
  }
  for (const flag of seed.collusionClusterFlags ?? []) {
    collusionClusterFlags.set(flag.id, cloneCollusionClusterFlag(flag));
  }
  for (const adoption of seed.treeAdoptions ?? []) {
    treeAdoptions.set(adoption.id, { ...adoption });
  }
  for (const reward of seed.adoptionRewards ?? []) {
    adoptionRewards.set(reward.id, cloneAdoptionSurvivalReward(reward));
  }
  for (const pot of seed.pots ?? []) {
    pots.set(pot.name, { ...pot });
  }

  function nextId(prefix: string, exists: (id: string) => boolean): string {
    let value = counters.get(prefix) ?? 0;
    let candidate: string;
    do {
      value += 1;
      candidate = `${prefix}-${value}`;
    } while (exists(candidate));
    counters.set(prefix, value);
    return candidate;
  }

  function nextTreeCode(): string {
    for (;;) {
      codeSequence += 1;
      const hex = codeSequence.toString(16).padStart(12, "0");
      const candidate = `00000000-0000-4000-8000-${hex}`;
      let exists = false;
      for (const tree of trees.values()) {
        if (tree.code === candidate) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        return candidate;
      }
    }
  }

  function backupState(): TreeStateBackup {
    return {
      users: new Map(
        [...users.entries()].map(([id, user]) => [id, cloneUser(user)]),
      ),
      localBounties: new Map(
        [...localBounties.entries()].map(([id, bounty]) => [
          id,
          cloneBounty(bounty),
        ]),
      ),
      trees: new Map(
        [...trees.entries()].map(([id, tree]) => [id, cloneTree(tree)]),
      ),
      media: new Map(
        [...media.entries()].map(([id, item]) => [id, cloneMedia(item)]),
      ),
      verifications: new Map(
        [...verifications.entries()].map(([id, verification]) => [
          id,
          cloneVerification(verification),
        ]),
      ),
      reports: new Map(
        [...reports.entries()].map(([id, report]) => [
          id,
          cloneReport(report),
        ]),
      ),
      participantRewards: new Map(
        [...participantRewards.entries()].map(([id, reward]) => [
          id,
          cloneReward(reward),
        ]),
      ),
      adminLogs: new Map(
        [...adminLogs.entries()].map(([id, log]) => [id, cloneAdminLog(log)]),
      ),
      milestones: new Map(
        [...milestones.entries()].map(([id, milestone]) => [
          id,
          cloneMilestone(milestone),
        ]),
      ),
      milestoneVerifications: new Map(
        [...milestoneVerifications.entries()].map(([id, verification]) => [
          id,
          cloneMilestoneVerification(verification),
        ]),
      ),
      verifierSkips: new Map(
        [...verifierSkips.entries()].map(([id, skip]) => [
          id,
          cloneVerifierTreeSkip(skip),
        ]),
      ),
      juryAssignments: new Map(
        [...juryAssignments.entries()].map(([id, assignment]) => [
          id,
          cloneJuryAssignment(assignment),
        ]),
      ),
      disputePanelVotes: new Map(
        [...disputePanelVotes.entries()].map(([id, vote]) => [
          id,
          cloneDisputePanelVote(vote),
        ]),
      ),
      disputePanelAssignments: new Map(
        [...disputePanelAssignments.entries()].map(([id, assignment]) => [
          id,
          cloneDisputePanelAssignment(assignment),
        ]),
      ),
      rewardEpochs: new Map(
        [...rewardEpochs.entries()].map(([id, epoch]) => [
          id,
          cloneRewardEpoch(epoch),
        ]),
      ),
      epochShares: new Map(
        [...epochShares.entries()].map(([id, share]) => [
          id,
          cloneEpochShare(share),
        ]),
      ),
      bountyTrancheRewards: new Map(
        [...bountyTrancheRewards.entries()].map(([id, reward]) => [
          id,
          cloneTrancheReward(reward),
        ]),
      ),
      collusionClusterFlags: new Map(
        [...collusionClusterFlags.entries()].map(([id, flag]) => [
          id,
          cloneCollusionClusterFlag(flag),
        ]),
      ),
      treeAdoptions: new Map(
        [...treeAdoptions.entries()].map(([id, adoption]) => [
          id,
          { ...adoption },
        ]),
      ),
      adoptionRewards: new Map(
        [...adoptionRewards.entries()].map(([id, reward]) => [
          id,
          cloneAdoptionSurvivalReward(reward),
        ]),
      ),
      pots: new Map(
        [...pots.entries()].map(([name, pot]) => [name, { ...pot }]),
      ),
    };
  }

  function restoreState(backup: TreeStateBackup): void {
    restoreMap(users, backup.users);
    restoreMap(localBounties, backup.localBounties);
    restoreMap(trees, backup.trees);
    restoreMap(media, backup.media);
    restoreMap(verifications, backup.verifications);
    restoreMap(reports, backup.reports);
    restoreMap(participantRewards, backup.participantRewards);
    restoreMap(adminLogs, backup.adminLogs);
    restoreMap(milestones, backup.milestones);
    restoreMap(milestoneVerifications, backup.milestoneVerifications);
    restoreMap(verifierSkips, backup.verifierSkips);
    restoreMap(juryAssignments, backup.juryAssignments);
    restoreMap(disputePanelVotes, backup.disputePanelVotes);
    restoreMap(disputePanelAssignments, backup.disputePanelAssignments);
    restoreMap(rewardEpochs, backup.rewardEpochs);
    restoreMap(epochShares, backup.epochShares);
    restoreMap(bountyTrancheRewards, backup.bountyTrancheRewards);
    restoreMap(collusionClusterFlags, backup.collusionClusterFlags);
    restoreMap(treeAdoptions, backup.treeAdoptions);
    restoreMap(adoptionRewards, backup.adoptionRewards);
    restoreMap(pots, backup.pots);
  }

  function injectP2034IfPending(): void {
    if (pendingP2034 <= 0) {
      return;
    }
    pendingP2034 -= 1;
    stats.p2034Injected += 1;
    throw createPrismaCodeError("P2034");
  }

  async function runSerializable<T>(
    fn: () => T,
    shouldCommit: (result: T) => boolean = () => true,
  ): Promise<T> {
    let attempt = 0;
    for (;;) {
      const backup = backupState();
      try {
        injectP2034IfPending();
        const result = fn();
        if (!shouldCommit(result)) {
          restoreState(backup);
        }
        return result;
      } catch (error) {
        restoreState(backup);
        if (isP2034Error(error) && attempt < MAX_SERIALIZABLE_RETRIES) {
          attempt += 1;
          stats.p2034Retries += 1;
          continue;
        }
        throw error;
      }
    }
  }
  const state: InMemoryTreeState = {
    users,
    localBounties,
    trees,
    media,
    verifications,
    reports,
    participantRewards,
    adminLogs,
    milestones,
    milestoneVerifications,
    verifierSkips,
    juryAssignments,
    disputePanelVotes,
    disputePanelAssignments,
    rewardEpochs,
    epochShares,
    bountyTrancheRewards,
    collusionClusterFlags,
    treeAdoptions,
    adoptionRewards,
    pots,
    stats,
    nextId,
    nextTreeCode,
    runSerializable,
    failNextWithP2034(count = 1) {
      const normalized = Number.isFinite(count) ? Math.floor(count) : 1;
      pendingP2034 += normalized > 0 ? normalized : 1;
    },
    snapshot() {
      return {
        users: [...users.values()]
          .map(cloneUser)
          .sort((a, b) => a.id.localeCompare(b.id)),
        localBounties: [...localBounties.values()]
          .map(cloneBounty)
          .sort((a, b) => a.id.localeCompare(b.id)),
        trees: [...trees.values()]
          .map(cloneTree)
          .sort((a, b) => a.id.localeCompare(b.id)),
        media: [...media.values()]
          .map(cloneMedia)
          .sort((a, b) => a.id.localeCompare(b.id)),
        verifications: [...verifications.values()]
          .map(cloneVerification)
          .sort((a, b) => a.id.localeCompare(b.id)),
        reports: [...reports.values()]
          .map(cloneReport)
          .sort((a, b) => a.id.localeCompare(b.id)),
        participantRewards: [...participantRewards.values()]
          .map(cloneReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
        adminLogs: [...adminLogs.values()]
          .map(cloneAdminLog)
          .sort((a, b) => a.id.localeCompare(b.id)),
        milestones: [...milestones.values()]
          .map(cloneMilestone)
          .sort((a, b) => a.id.localeCompare(b.id)),
        milestoneVerifications: [...milestoneVerifications.values()]
          .map(cloneMilestoneVerification)
          .sort((a, b) => a.id.localeCompare(b.id)),
        verifierSkips: [...verifierSkips.values()]
          .map(cloneVerifierTreeSkip)
          .sort((a, b) => a.id.localeCompare(b.id)),
        juryAssignments: [...juryAssignments.values()]
          .map(cloneJuryAssignment)
          .sort((a, b) => a.id.localeCompare(b.id)),
        disputePanelVotes: [...disputePanelVotes.values()]
          .map(cloneDisputePanelVote)
          .sort((a, b) => a.id.localeCompare(b.id)),
        disputePanelAssignments: [...disputePanelAssignments.values()]
          .map(cloneDisputePanelAssignment)
          .sort((a, b) => a.id.localeCompare(b.id)),
        rewardEpochs: [...rewardEpochs.values()]
          .map(cloneRewardEpoch)
          .sort((a, b) => a.id.localeCompare(b.id)),
        epochShares: [...epochShares.values()]
          .map(cloneEpochShare)
          .sort((a, b) => a.id.localeCompare(b.id)),
        bountyTrancheRewards: [...bountyTrancheRewards.values()]
          .map(cloneTrancheReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
        collusionClusterFlags: [...collusionClusterFlags.values()]
          .map(cloneCollusionClusterFlag)
          .sort((a, b) => a.id.localeCompare(b.id)),
        treeAdoptions: [...treeAdoptions.values()]
          .map((adoption) => ({ ...adoption }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        adoptionRewards: [...adoptionRewards.values()]
          .map(cloneAdoptionSurvivalReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
        pots: [...pots.values()]
          .map((pot) => ({ ...pot }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
  };
  return state;
}
