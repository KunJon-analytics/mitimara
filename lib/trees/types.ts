import type {
  MediaType,
  TreeReportStatus,
  TreeStatus,
} from "@/generated/prisma/enums";
import type { Caller } from "@/lib/auth/core";

export type { MediaType, TreeReportStatus, TreeStatus };

export type TreeCaller = Readonly<Pick<Caller, "id" | "username">>;

export type TreeAdminCaller = TreeCaller & { readonly isAdmin: true };

export type EditableTreeStatus = "PLANTED" | "LISTED";

export type VerifiableTreeStatus = "LISTED" | "VERIFYING";

export type TreeFailureCode =
  | "not_found"
  | "forbidden"
  | "bounty_not_eligible"
  | "tree_not_editable"
  | "max_evidence_reached"
  | "duplicate_evidence"
  | "insufficient_points"
  | "wrong_tree_code"
  | "self_verification"
  | "already_verified"
  | "verification_closed"
  | "insufficient_policing_points"
  | "already_reported"
  | "report_not_pending"
  | "provider_unavailable";

export type TreeFailure = Readonly<{
  ok: false;
  failure: TreeFailureCode;
  status: 400 | 403 | 404 | 409 | 503;
  message: string;
  retryable?: boolean;
}>;

export type TreeResult<T> = ({ readonly ok: true } & T) | TreeFailure;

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
}>;

export type TreeFileDeleteEventData = Readonly<{
  fileHandle: string;
}>;

export type TreeTelegramEventData = Readonly<{
  message: string;
  type: TreeTelegramEventType;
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
      name: "cloudinary/file.delete";
      data: TreeFileDeleteEventData;
    }>
  | Readonly<{
      id: string;
      name: "uploadthing/file.delete";
      data: TreeFileDeleteEventData;
    }>
  | Readonly<{
      id: string;
      name: "notifications/telegram.post";
      data: TreeTelegramEventData;
    }>;

export type TreeStepPort = Readonly<{
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  emit(stepId: string, event: TreeEvent): Promise<void>;
}>;

export type TreeEventPort = Readonly<{
  send(event: TreeEvent): Promise<void>;
}>;

export type ReportableTree = Readonly<{
  isAuthentic: boolean;
  planter: Readonly<{ id: string }>;
  verifications: readonly Readonly<{ verifierId: string }>[];
  report: Readonly<{ id: string }> | null;
}>;

export type Reporter = Readonly<{
  id: string;
  policingPoints: number;
}> | null;

export type TreeReportAuthorization =
  | Readonly<{ canReport: true; reason: null }>
  | Readonly<{ canReport: false; reason: string }>;

export type EvidenceAuthSnapshot = Readonly<{
  treeId: string;
  planterId: string;
  status: TreeStatus;
  archivedAt: Date | null;
  mediaCount: number;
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
    localBountyId: string | null;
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

export type ReportResolutionSnapshot = Readonly<{
  report: Readonly<{
    id: string;
    status: TreeReportStatus;
    reporterId: string;
    reporterPolicingPoints: number;
  }>;
  tree: Readonly<{
    id: string;
    isAuthentic: boolean;
    archivedAt: Date | null;
    planterId: string;
    planterPoints: number;
    localBountyId: string | null;
    rewardClaimed: boolean;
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
    verifierPoints: number;
    bountyReward: Readonly<{
      isClaimed: boolean;
      treesVerified: number;
    }> | null;
  }>[];
}>;

export type ReportResolutionPlan = Readonly<{
  resolution: "AGREED" | "DECLINED";
  treeId: string;
  reportPatch: Readonly<{
    status: "AGREED" | "DECLINED";
    resolver: string;
  }>;
  treePatch: Readonly<{
    isAuthentic?: boolean;
    archivedAt?: Date | null;
    rewardClaimed?: boolean;
  }>;
  userPoints: readonly UserPointAdjustment[];
  verifierRewards: readonly VerifierClaimUpdate[];
  bountyRewards: readonly BountyRewardAdjustment[];
  adminLog: AdminLogEntry;
}>;

export type TreeLifecycleStorePort = Readonly<{
  createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      localBountyId?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>>;
  editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>>;
  getEvidenceAuthSnapshot(
    treeId: string,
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
}>;

export type TreePolicingStorePort = Readonly<{
  createReport(
    input: {
      callerId: string;
      treeId: string;
      report: string;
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
    }>
  >;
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
    treeIsAuthentic: boolean;
    treeArchivedAt: Date | null;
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
    treeWasAuthentic: boolean;
  }> | null>;
}>;

export type TreeStores = Readonly<{
  lifecycle: TreeLifecycleStorePort;
  policing: TreePolicingStorePort;
  workers: TreeWorkerStorePort;
}>;

export type TreeLifecycle = Readonly<{
  createTree(
    caller: TreeCaller,
    input: { latitude: number; longitude: number; localBountyId?: string },
  ): Promise<TreeResult<{ treeId: string }>>;
  editTreeInfo(
    caller: TreeCaller,
    input: { treeId: string; additionalInfo?: string },
  ): Promise<TreeResult<{ treeId: string }>>;
  authorizeEvidenceUpload(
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
}>;

export type TreePolicing = Readonly<{
  createTreeReport(
    caller: TreeCaller,
    input: { treeId: string; report: string },
  ): Promise<TreeResult<{ reportId: string }>>;
  resolveReport(
    admin: TreeAdminCaller,
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
    },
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
}>;

export type TreeDeps = Readonly<{
  stores: TreeStores;
  events: TreeEventPort;
  config: TreeConfig;
  now?: () => Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: (error: unknown, eventName: TreeEvent["name"]) => void;
}>;
