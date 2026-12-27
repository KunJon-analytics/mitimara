import type { MediaStorage } from "@/lib/media/types";

import type {
  EvidenceAuthSnapshot,
  MediaType,
  ReportResolvedEventData,
  TreeAdminCaller,
  TreeCaller,
  TreeConfig,
  TreeEvent,
  TreeReportedEventData,
  TreeResult,
  TreeStatus,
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
  emit(stepId: string, event: TreeEvent): Promise<void>;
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
  media: Pick<MediaStorage, "validateTreeEvidence" | "planEvidenceDeletion">;
  now?: () => Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: (error: unknown, eventName: TreeEvent["name"]) => void;
}>;
