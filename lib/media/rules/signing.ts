import { isPlainRecord } from "@/lib/shared/guards";

import type { CloudinarySignParams, UploadSignPurpose } from "../types";

export const TREE_EVIDENCE_UPLOAD_PRESET = "mitimara";
export const TREE_EVIDENCE_FOLDER_BASE = "mitimara/tree-evidence";
export const TREE_VERIFICATION_FOLDER_BASE = "mitimara/tree-verifications";
export const DEFAULT_SIGN_MAX_PAST_SECONDS = 300;
export const DEFAULT_SIGN_MAX_FUTURE_SECONDS = 60;
export const ALLOWED_CLOUDINARY_SIGN_KEYS = [
  "timestamp",
  "source",
  "upload_preset",
  "asset_folder",
] as const;

const TREE_ID_SEGMENT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ALLOWED_SIGN_KEYS = new Set<string>(ALLOWED_CLOUDINARY_SIGN_KEYS);

export function isSafeTreeIdSegment(treeId: string): boolean {
  return TREE_ID_SEGMENT_PATTERN.test(treeId);
}

export function buildTreeEvidenceAssetFolder(
  treeId: string,
  folderBase = TREE_EVIDENCE_FOLDER_BASE,
): string {
  if (!isSafeTreeIdSegment(treeId)) {
    throw new RangeError("Unsafe tree id segment");
  }
  return `${folderBase}/${treeId}`;
}

export function buildTreeVerificationAssetFolder(
  treeId: string,
  folderBase = TREE_VERIFICATION_FOLDER_BASE,
): string {
  if (!isSafeTreeIdSegment(treeId)) {
    throw new RangeError("Unsafe tree id segment");
  }
  return `${folderBase}/${treeId}`;
}

function parseTimestampSeconds(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) {
      return null;
    }
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      return null;
    }
    return parsed;
  }
  return null;
}

export function validateUploadSignParams(
  input: Readonly<{
    treeId: string;
    paramsToSign: Readonly<Record<string, unknown>>;
    purpose?: UploadSignPurpose;
  }>,
  options?: Readonly<{
    now?: Date;
    uploadPreset?: string;
    folderBase?: string;
    verificationFolderBase?: string;
    maxPastSkewSeconds?: number;
    maxFutureSkewSeconds?: number;
  }>,
):
  | Readonly<{ ok: true; params: CloudinarySignParams }>
  | Readonly<{
      ok: false;
      failure: "invalid_tree_id" | "invalid_upload_params" | "stale_timestamp";
      status: 400;
      message: string;
    }> {
  if (
    typeof input.treeId !== "string" ||
    !isSafeTreeIdSegment(input.treeId)
  ) {
    return {
      ok: false,
      failure: "invalid_tree_id",
      status: 400,
      message: "Invalid tree id",
    };
  }

  const purpose: UploadSignPurpose = input.purpose ?? "evidence";
  if (purpose !== "evidence" && purpose !== "verification") {
    return {
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    };
  }

  const rawParams: unknown = input.paramsToSign;
  if (!isPlainRecord(rawParams)) {
    return {
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    };
  }

  for (const key of Reflect.ownKeys(rawParams)) {
    if (typeof key !== "string" || !ALLOWED_SIGN_KEYS.has(key)) {
      return {
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
        message: "Invalid upload parameters",
      };
    }
  }

  if (rawParams.source !== "uw") {
    return {
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    };
  }

  const expectedPreset =
    options?.uploadPreset ?? TREE_EVIDENCE_UPLOAD_PRESET;
  if (rawParams.upload_preset !== expectedPreset) {
    return {
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    };
  }

  const timestampSeconds = parseTimestampSeconds(rawParams.timestamp);
  if (timestampSeconds === null) {
    return {
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    };
  }

  const now = options?.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const maxPast = options?.maxPastSkewSeconds ?? DEFAULT_SIGN_MAX_PAST_SECONDS;
  const maxFuture =
    options?.maxFutureSkewSeconds ?? DEFAULT_SIGN_MAX_FUTURE_SECONDS;
  if (
    timestampSeconds < nowSeconds - maxPast ||
    timestampSeconds > nowSeconds + maxFuture
  ) {
    return {
      ok: false,
      failure: "stale_timestamp",
      status: 400,
      message: "Upload timestamp is outside the allowed time window",
    };
  }

  const assetFolder = rawParams.asset_folder;
  if (assetFolder !== undefined) {
    const expectedFolder =
      purpose === "verification"
        ? buildTreeVerificationAssetFolder(
            input.treeId,
            options?.verificationFolderBase ?? TREE_VERIFICATION_FOLDER_BASE,
          )
        : buildTreeEvidenceAssetFolder(
            input.treeId,
            options?.folderBase ?? TREE_EVIDENCE_FOLDER_BASE,
          );
    if (typeof assetFolder !== "string" || assetFolder !== expectedFolder) {
      return {
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
        message: "Invalid upload parameters",
      };
    }
  }

  const params: CloudinarySignParams =
    assetFolder !== undefined
      ? {
          timestamp: String(timestampSeconds),
          source: "uw",
          upload_preset: expectedPreset,
          asset_folder: assetFolder,
        }
      : {
          timestamp: String(timestampSeconds),
          source: "uw",
          upload_preset: expectedPreset,
        };

  return { ok: true, params };
}
