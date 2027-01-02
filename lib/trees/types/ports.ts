import type { CaptureWarningCode, MediaStorage } from "@/lib/media/types";
import type { TreeVisionScreener } from "@/lib/ai/types";
import type { GeocoderPort } from "@/lib/payments/types";

import type {
  AiScreenVerdict,
  DetectCollusionRingsResult,
  DisputePanelAssignmentDto,
  DisputePanelVoteResult,
  DueAiScreening,
  EscalateUnverifiedResult,
  EvidenceAuthSnapshot,
  ExifStatus,
  ExpireAiRejectedResult,
  ExpireStaleJuryResult,
  JuryAssignmentDto,
  JuryVoteResult,
  LocalVerificationContext,
  LocalVerificationSubmissionResult,
  MediaType,
  MilestoneStage,
  MilestoneStatus,
  MilestoneEvidenceContext,
  MilestoneEvidenceSubmissionResult,
  MilestoneScreenApplyResult,
  MilestoneScreeningContext,
  OpenSurvivalWindowsResult,
  ReportResolvedEventData,
  SkipNearbyTreeReason,
  TreeAdminCaller,
  TreeCaller,
  TreeConfig,
  TreeEvent,
  TreeReportedEventData,
  TreeResult,
  TreeStatus,
  VerificationUploadAuthSnapshot,
} from "./domain";

export type TreePortName = "store" | "events";

export class TreePortError extends Error {
  readonly port: TreePortName;
  readonly reason: "not_found" | "conflict" | "duplicate" | "unavailable";

  constructor(
    port: TreePortName,
    reason: "not_found" | "conflict" | "duplicate" | "unavailable",
    message?: string,
  ) {
    super(message ?? `${port}: ${reason}`);
    this.name = "TreePortError";
    this.port = port;
    this.reason = reason;
  }
}

export type TreeStepPort = Readonly<{
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  emit(stepId: string, eventOrEvents: TreeEvent | readonly TreeEvent[]): Promise<void>;
  sleep?(stepId: string, duration: string | number): Promise<void>;
}>;

export type TreeEventPort = Readonly<{
  send(event: TreeEvent): Promise<void>;
}>;

export type TreeLifecycleStorePort = Readonly<{
  createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      speciesName?: string;
      localBountyId?: string;
      countryCode?: string | null;
      isPublicExactPin?: boolean;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>>;
  updateLocationPrivacy(
    input: {
      callerId: string;
      treeId: string;
      isPublicExactPin: boolean;
      isAdmin?: boolean;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; isPublicExactPin: boolean }>>;
  editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>>;
  skipNearbyTree(
    input: {
      callerId: string;
      treeId: string;
      reason?: SkipNearbyTreeReason;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>>;
  getEvidenceAuthSnapshot(
    treeId: string,
    now?: Date,
  ): Promise<EvidenceAuthSnapshot | null>;
  addEvidence(
    input: {
      callerId: string;
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>>;
  deleteEvidence(
    input: {
      callerId: string;
      evidenceId: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      evidenceId: string;
      url: string;
      type: MediaType;
      handle: string | null;
    }>
  >;
  submitVerification(
    input: {
      callerId: string;
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  >;
  getVerificationUploadAuthSnapshot(
    treeId: string,
    callerId: string,
  ): Promise<VerificationUploadAuthSnapshot | null>;
  getMilestoneEvidenceContext(
    milestoneId: string,
    now?: Date,
  ): Promise<MilestoneEvidenceContext | null>;
  getMilestoneScreeningContext(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null>;
  attachMilestoneEvidence(
    input: {
      callerId: string;
      milestoneId: string;
      url: string;
      type: MediaType;
      handle?: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date;
      phash: string | null;
      exifStatus: ExifStatus;
      exifTakenAt: Date | null;
      exifLat: number | null;
      exifLng: number | null;
      captureWarnings?: readonly CaptureWarningCode[];
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      isLandmarkPhoto?: boolean;
    },
    now: Date,
  ): Promise<
    TreeResult<
      MilestoneEvidenceSubmissionResult & {
        replacedMedia?: readonly Readonly<{
          id: string;
          url: string;
          type: MediaType;
          handle: string | null;
        }>[];
      }
    >
  >;
  contestAiRejection(
    input: { callerId: string; milestoneId: string; reason: string },
    now: Date,
  ): Promise<TreeResult<{ milestoneId: string; treeId: string }>>;
  getLocalVerificationContext(
    milestoneId: string,
    callerId: string,
    now: Date,
  ): Promise<LocalVerificationContext | null>;
  submitLocalVerification(
    input: {
      callerId: string;
      milestoneId: string;
      latitude: number;
      longitude: number;
      isAuthentic: boolean;
      mediaUrl: string;
      mediaHandle: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date;
      additionalInfo?: string;
      videoUrl?: string;
      phash: string | null;
      exifStatus: ExifStatus;
      exifTakenAt: Date | null;
      exifLat: number | null;
      exifLng: number | null;
      distanceMeters: number;
      captureWarnings?: readonly CaptureWarningCode[];
      aiContinuityMatched?: boolean | null;
      aiContinuityCheckedAt?: Date | null;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      appliedMaxDistanceMeters?: number | null;
    },
    now: Date,
  ): Promise<TreeResult<LocalVerificationSubmissionResult>>;
  claimNextJuryAssignment(
    input: { stewardId: string; random: () => number },
    now: Date,
  ): Promise<TreeResult<JuryAssignmentDto>>;
  submitJuryVote(
    input: {
      stewardId: string;
      assignmentId: string;
      isAuthentic: boolean;
      notes?: string;
    },
    now: Date,
  ): Promise<TreeResult<JuryVoteResult>>;
  releaseJuryAssignment(
    input: { stewardId: string; assignmentId: string },
    now: Date,
  ): Promise<TreeResult<{ assignmentId: string }>>;
  claimOperationalRefill(
    input: { callerId: string },
    now: Date,
  ): Promise<TreeResult<{ points: number }>>;
}>;

export type TreePolicingStorePort = Readonly<{
  createReport(
    input: {
      callerId: string;
      treeId: string;
      report: string;
      milestoneId?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  >;
  resolveReport(
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
      adminUsername: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      treeId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      treeWasAuthentic: boolean;
      reporterId?: string;
      planterId?: string;
    }>
  >;
  claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>>;
  submitDisputePanelVote(
    input: {
      panelistId: string;
      reportId: string;
      vote: "AGREED" | "DECLINED";
      notes: string;
    },
    now: Date,
  ): Promise<TreeResult<DisputePanelVoteResult>>;
  releaseDisputePanelAssignment(
    input: { panelistId: string; reportId: string },
    now: Date,
  ): Promise<TreeResult<{ reportId: string }>>;
}>;

export type VerificationCompletedStoreResult =
  | Readonly<{ outcome: "ignored" }>
  | Readonly<{
      outcome: "matured";
      treeId: string;
      treeIsAuthentic: boolean;
      mediaEvidence: readonly Readonly<{
        url: string;
        type: MediaType;
      }>[];
    }>;

export type TreeWorkerStorePort = Readonly<{
  completeVerification(
    treeId: string,
    now: Date,
  ): Promise<VerificationCompletedStoreResult>;
  archiveOutdated(now: Date): Promise<{ archivedCount: number }>;
  getPlantedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    latitude: number;
    longitude: number;
  }> | null>;
  getUpdatedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    additionalInfo: string | null;
    updatedAt: Date;
  }> | null>;
  getEvidence(evidenceId: string): Promise<Readonly<{
    evidenceId: string;
    url: string;
    type: MediaType;
    planterUsername: string | null;
  }> | null>;
  getVerification(verificationId: string): Promise<Readonly<{
    verificationId: string;
    verifierUsername: string;
    additionalInfo: string | null;
    treeIsAuthentic: boolean;
    tree: Readonly<{
      id: string;
      status: TreeStatus;
      isAuthentic: boolean;
    }>;
  }> | null>;
  getReportContext(treeId: string): Promise<Readonly<{
    reportId: string;
    treeId: string;
    report: string;
    reporterUsername: string;
    treeIsAuthentic: boolean;
  }> | null>;
  getReportResolutionContext(reportId: string): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    reporterId?: string;
    planterId?: string;
    treeIsAuthentic: boolean;
    treeArchivedAt: Date | null;
    milestoneStage?: MilestoneStage | null;
    milestoneStatus?: MilestoneStatus | null;
  }> | null>;
  settleLegacyResolvedReport(
    reportId: string,
    notes: string,
    now: Date,
  ): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    reporterId?: string;
    planterId?: string;
    treeWasAuthentic: boolean;
  }> | null>;
  loadMilestoneForScreening(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null>;
  applyMilestoneScreen(
    milestoneId: string,
    result: Readonly<{
      route: "AI_REJECTED" | "OPEN_LOCAL" | "OPEN_JURY" | "AI_PENDING_RETRY";
      verdict: AiScreenVerdict;
      confidence: number | null;
      summary: string;
      rawSignals?: unknown;
    }>,
    now: Date,
    mediaId?: string,
    expectedAttempt?: number,
  ): Promise<MilestoneScreenApplyResult>;
  listDueAiScreenings(
    now: Date,
    limit?: number,
  ): Promise<readonly DueAiScreening[]>;
  escalateUnverifiedMilestones(now: Date): Promise<EscalateUnverifiedResult>;
  openSurvivalWindows(now: Date): Promise<OpenSurvivalWindowsResult>;
  expireStaleJuryAssignments(now: Date): Promise<ExpireStaleJuryResult>;
  expireAiRejectedMilestones(now: Date): Promise<ExpireAiRejectedResult>;
  escalateTimedOutDisputes(now: Date): Promise<{ escalatedCount: number }>;
  detectCollusionRings(now: Date): Promise<DetectCollusionRingsResult>;
}>;

export type TreeStores = Readonly<{
  lifecycle: TreeLifecycleStorePort;
  policing: TreePolicingStorePort;
  workers: TreeWorkerStorePort;
}>;

export type TreeLifecycle = Readonly<{
  createTree(
    caller: TreeCaller,
    input: {
      latitude: number;
      longitude: number;
      speciesName?: string;
      localBountyId?: string;
      isPublicExactPin?: boolean;
    },
  ): Promise<TreeResult<{ treeId: string }>>;
  updateLocationPrivacy(
    caller: TreeCaller & { isAdmin?: boolean },
    input: { treeId: string; isPublicExactPin: boolean },
  ): Promise<TreeResult<{ treeId: string; isPublicExactPin: boolean }>>;
  editTreeInfo(
    caller: TreeCaller,
    input: { treeId: string; additionalInfo?: string },
  ): Promise<TreeResult<{ treeId: string }>>;
  skipNearbyTree(
    caller: TreeCaller,
    input: { treeId: string; reason?: SkipNearbyTreeReason },
  ): Promise<TreeResult<{ treeId: string }>>;
  authorizeEvidenceUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>>;
  authorizeVerificationUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>>;
  addTreeEvidence(
    caller: TreeCaller,
    input: {
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>>;
  deleteTreeEvidence(
    caller: TreeCaller,
    input: { evidenceId: string },
  ): Promise<TreeResult<{ evidenceId: string }>>;
  submitVerification(
    caller: TreeCaller,
    input: {
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  >;
  submitMilestoneEvidence(
    caller: TreeCaller,
    input: {
      milestoneId: string;
      url: string;
      type: MediaType;
      handle?: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date | string;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      ipCountryCode?: string | null;
      isLandmarkPhoto?: boolean;
    },
  ): Promise<TreeResult<MilestoneEvidenceSubmissionResult>>;
  contestAiRejection(
    caller: TreeCaller,
    input: { milestoneId: string; reason: string },
  ): Promise<TreeResult<{ milestoneId: string; treeId?: string }>>;
  submitLocalVerification(
    caller: TreeCaller,
    input: {
      milestoneId: string;
      latitude: number;
      longitude: number;
      isAuthentic: boolean;
      mediaUrl: string;
      mediaHandle: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date | string;
      additionalInfo?: string;
      videoUrl?: string;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      ipCountryCode?: string | null;
    },
  ): Promise<TreeResult<LocalVerificationSubmissionResult>>;
  claimNextJuryAssignment(
    caller: TreeCaller,
  ): Promise<TreeResult<JuryAssignmentDto>>;
  submitJuryVote(
    caller: TreeCaller,
    input: { assignmentId: string; isAuthentic: boolean; notes?: string },
  ): Promise<TreeResult<JuryVoteResult>>;
  releaseJuryAssignment(
    caller: TreeCaller,
    input: { assignmentId: string },
  ): Promise<TreeResult<{ assignmentId: string }>>;
  claimOperationalRefill(
    caller: TreeCaller,
  ): Promise<TreeResult<{ points: number }>>;
}>;

export type TreePolicing = Readonly<{
  createTreeReport(
    caller: TreeCaller,
    input: { treeId: string; report: string; milestoneId?: string },
  ): Promise<TreeResult<{ reportId: string }>>;
  resolveReport(
    admin: TreeAdminCaller,
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<{ reportId: string }>>;
  claimNextDisputePanelAssignment(
    caller: TreeCaller,
  ): Promise<TreeResult<DisputePanelAssignmentDto>>;
  submitDisputePanelVote(
    caller: TreeCaller,
    input: {
      reportId: string;
      vote: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<DisputePanelVoteResult>>;
  releaseDisputePanelAssignment(
    caller: TreeCaller,
    input: { reportId: string },
  ): Promise<TreeResult<{ reportId: string }>>;
}>;

export type TreeWorkers = Readonly<{
  completeVerification(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ outcome: "matured" | "ignored" }>;
  archiveOutdated(steps: TreeStepPort): Promise<{ archivedCount: number }>;
  notifyTreePlanted(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  notifyTreeInfoUpdated(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  notifyEvidenceAdded(
    evidenceId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  notifyVerificationAdded(
    verificationId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  notifyTreeReported(
    payload: TreeReportedEventData,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  notifyReportResolved(
    payload: ReportResolvedEventData,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }>;
  resolveReportTreeId(
    reportId: string,
    steps: TreeStepPort,
  ): Promise<{ treeId: string | null }>;
  screenMilestone(
    milestoneId: string,
    steps: TreeStepPort,
    mediaId?: string,
    attempt?: number,
  ): Promise<MilestoneScreenApplyResult>;
  retryAiScreening(
    steps: TreeStepPort,
  ): Promise<{ requeuedCount: number }>;
  escalateUnverifiedMilestones(
    steps: TreeStepPort,
  ): Promise<EscalateUnverifiedResult>;
  openSurvivalWindows(steps: TreeStepPort): Promise<OpenSurvivalWindowsResult>;
  expireStaleJuryAssignments(
    steps: TreeStepPort,
  ): Promise<ExpireStaleJuryResult>;
  expireAiRejectedMilestones(
    steps: TreeStepPort,
  ): Promise<ExpireAiRejectedResult>;
  escalateTimedOutDisputes(
    steps: TreeStepPort,
  ): Promise<{ escalatedCount: number }>;
  detectCollusionRings(
    steps: TreeStepPort,
  ): Promise<DetectCollusionRingsResult>;
}>;

export type TreeDeps = Readonly<{
  stores: TreeStores;
  events: TreeEventPort;
  config: TreeConfig;
  media: Pick<
    MediaStorage,
    | "validateTreeEvidence"
    | "planEvidenceDeletion"
    | "inspectAndValidateUpload"
  >;
  visionScreener?: TreeVisionScreener;
  geocoder?: GeocoderPort;
  now?: () => Date;
  random?: () => number;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: (error: unknown, eventName: TreeEvent["name"]) => void;
}>;
