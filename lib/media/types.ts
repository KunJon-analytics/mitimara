import type { MediaType } from "@/generated/prisma/enums";

export type { MediaType };

export type MediaProvider = "cloudinary" | "uploadthing";

export type MediaResourceType = "image" | "video";

export type MediaDeleteEventData = Readonly<{
  provider: MediaProvider;
  handle: string;
  resourceType: MediaResourceType;
}>;

export type MediaDeleteEvent = Readonly<{
  id: string;
  name: "media/file.delete";
  data: MediaDeleteEventData;
}>;

export type CloudinarySignParams = Readonly<{
  timestamp: string;
  source: "uw";
  upload_preset: string;
  asset_folder?: string;
}>;

export type UploadSignFailureCode =
  | "invalid_tree_id"
  | "invalid_upload_params"
  | "stale_timestamp"
  | "signing_unavailable";

export type UploadSignResult =
  | Readonly<{ ok: true; signature: string }>
  | Readonly<{
      ok: false;
      failure: UploadSignFailureCode;
      status: 400 | 503;
      message: string;
    }>;

export type TreeEvidenceMediaInput = Readonly<{
  type: MediaType;
  url: string;
  handle?: string | null;
  dedupeKey?: string;
}>;

export type EvidenceMediaValidationResult =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; message: string }>;

export type EvidenceDeletionIgnoreReason =
  | "not_image"
  | "missing_handle"
  | "invalid_url"
  | "unmanaged_url"
  | "handle_mismatch";

export type EvidenceDeletionPlan =
  | Readonly<{ action: "delete"; event: MediaDeleteEvent }>
  | Readonly<{ action: "ignore"; reason: EvidenceDeletionIgnoreReason }>;

export type MediaDeleteJob = Readonly<{
  provider: MediaProvider;
  handle: string;
  resourceType?: MediaResourceType;
}>;

export type MediaDeleteOutcome =
  | Readonly<{ outcome: "deleted" | "already_absent"; provider: MediaProvider }>
  | Readonly<{ outcome: "skipped_blank_handle"; provider: MediaProvider }>
  | Readonly<{
      outcome: "skipped_referenced";
      provider: MediaProvider;
      references: number;
    }>;

export type MediaPortName =
  | "signer"
  | "cloudinary"
  | "uploadthing"
  | "references";

export type MediaPortErrorReason = "rejected" | "unavailable";

export class MediaPortError extends Error {
  readonly port: MediaPortName;
  readonly reason: MediaPortErrorReason;
  readonly retryable = true as const;

  constructor(
    port: MediaPortName,
    reason: MediaPortErrorReason,
    message?: string,
  ) {
    super(message ?? `${port}: ${reason}`);
    this.name = "MediaPortError";
    this.port = port;
    this.reason = reason;
  }
}

export type MediaStepPort = Readonly<{
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
}>;

export type UploadSignerPort = Readonly<{
  sign(params: CloudinarySignParams): Promise<string> | string;
}>;

export type CloudinaryDeletePort = Readonly<{
  destroy(
    handle: string,
    options: Readonly<{ resourceType: MediaResourceType }>,
  ): Promise<Readonly<{ result?: unknown }>>;
}>;

export type UploadThingDeletePort = Readonly<{
  deleteFile(
    handle: string,
  ): Promise<Readonly<{ success: boolean; deletedCount?: number }>>;
}>;

export type MediaReferenceStorePort = Readonly<{
  countByHandle(handle: string): Promise<number>;
}>;

export type MediaConfig = Readonly<{
  cloudinaryCloudName: string;
  uploadPreset?: string;
  folderBase?: string;
  maxPastSkewSeconds?: number;
  maxFutureSkewSeconds?: number;
}>;

export type MediaDeps = Readonly<{
  config: MediaConfig;
  signer: UploadSignerPort;
  cloudinaryDeleter: CloudinaryDeletePort;
  uploadThingDeleter: UploadThingDeletePort;
  references: MediaReferenceStorePort;
  now?: () => Date;
}>;

export type MediaStorage = Readonly<{
  signTreeEvidenceUpload(
    input: Readonly<{
      treeId: string;
      paramsToSign: Readonly<Record<string, unknown>>;
    }>,
  ): Promise<UploadSignResult>;
  validateTreeEvidence(
    input: TreeEvidenceMediaInput,
  ): EvidenceMediaValidationResult;
  planEvidenceDeletion(input: TreeEvidenceMediaInput): EvidenceDeletionPlan;
}>;

export type MediaWorkers = Readonly<{
  deleteFile(
    job: MediaDeleteJob,
    steps: MediaStepPort,
  ): Promise<MediaDeleteOutcome>;
}>;
