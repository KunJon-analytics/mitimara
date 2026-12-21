import type {
  CloudinarySignParams,
  EvidenceDeletionPlan,
  EvidenceMediaValidationResult,
  MediaProvider,
  MediaResourceType,
  TreeEvidenceMediaInput,
} from "./types";

export const TREE_EVIDENCE_UPLOAD_PRESET = "mitimara";
export const TREE_EVIDENCE_FOLDER_BASE = "mitimara/tree-evidence";
export const DEFAULT_SIGN_MAX_PAST_SECONDS = 300;
export const DEFAULT_SIGN_MAX_FUTURE_SECONDS = 60;
export const ALLOWED_CLOUDINARY_SIGN_KEYS = [
  "timestamp",
  "source",
  "upload_preset",
  "asset_folder",
] as const;

const TREE_ID_SEGMENT_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const FORBIDDEN_HANDLE_CHARACTERS_PATTERN = /[\\?#\u0000-\u001f\u007f]/;
const FORBIDDEN_SEGMENT_CHARACTERS_PATTERN = /[\/\\?#\u0000-\u001f\u007f]/;
const DISALLOWED_RAW_URL_CHARS_PATTERN = /[?#\u0000-\u001f\u007f]/;

function hasDisallowedRawUrlChars(url: string): boolean {
  return url !== url.trim() || DISALLOWED_RAW_URL_CHARS_PATTERN.test(url);
}
const SEGMENT_EXTENSION_PATTERN = /\.([A-Za-z0-9]{1,10})$/;
const VERSION_SEGMENT_PATTERN = /^v\d+$/;
const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_SIGN_KEYS = new Set<string>(ALLOWED_CLOUDINARY_SIGN_KEYS);
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
]);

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

export function isSafeMediaHandle(handle: string): boolean {
  if (handle.length === 0) {
    return false;
  }
  if (handle !== handle.trim()) {
    return false;
  }
  if (handle.startsWith("/") || handle.endsWith("/")) {
    return false;
  }
  if (FORBIDDEN_HANDLE_CHARACTERS_PATTERN.test(handle)) {
    return false;
  }
  const segments = handle.split("/");
  return segments.every(
    (segment) => segment !== "" && segment !== "." && segment !== "..",
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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
  }>,
  options?: Readonly<{
    now?: Date;
    uploadPreset?: string;
    folderBase?: string;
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
    const expectedFolder = buildTreeEvidenceAssetFolder(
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

export function detectMediaProvider(url: string): MediaProvider | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") {
    return null;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return null;
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    return null;
  }

  if (parsed.hostname === "res.cloudinary.com") {
    return "cloudinary";
  }
  if (
    parsed.hostname === "ufs.sh" ||
    /^[a-z0-9-]+\.ufs\.sh$/i.test(parsed.hostname) ||
    parsed.hostname === "utfs.io"
  ) {
    return "uploadthing";
  }
  return null;
}

export function matchesCloudinaryUrlAndHandle(
  url: string,
  handle: string,
  cloudName: string,
  resourceType: MediaResourceType = "image",
): boolean {
  if (!isSafeMediaHandle(handle)) {
    return false;
  }
  const normalizedCloudName = cloudName.trim();
  if (normalizedCloudName.length === 0) {
    return false;
  }
  if (hasDisallowedRawUrlChars(url)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (detectMediaProvider(url) !== "cloudinary") {
    return false;
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    return false;
  }

  const rawSegments = parsed.pathname.split("/");
  if (rawSegments[0] === "") {
    rawSegments.shift();
  }
  if (rawSegments.length < 4) {
    return false;
  }
  if (
    rawSegments[0] !== normalizedCloudName ||
    rawSegments[1] !== resourceType ||
    rawSegments[2] !== "upload"
  ) {
    return false;
  }

  const decodedSegments: string[] = [];
  for (const rawSegment of rawSegments.slice(3)) {
    let segment: string;
    try {
      segment = decodeURIComponent(rawSegment);
    } catch {
      return false;
    }
    if (
      segment === "" ||
      segment === "." ||
      segment === ".." ||
      FORBIDDEN_SEGMENT_CHARACTERS_PATTERN.test(segment)
    ) {
      return false;
    }
    decodedSegments.push(segment);
  }

  let remaining = decodedSegments;
  if (
    remaining.length >= 2 &&
    VERSION_SEGMENT_PATTERN.test(remaining[0] ?? "")
  ) {
    remaining = remaining.slice(1);
  }

  const rawId = remaining.join("/");
  if (rawId === handle) {
    return true;
  }

  const lastIndex = remaining.length - 1;
  const lastSegment = remaining[lastIndex];
  if (lastSegment === undefined) {
    return false;
  }
  if (!SEGMENT_EXTENSION_PATTERN.test(lastSegment)) {
    return false;
  }

  const strippedLastSegment = lastSegment.replace(
    SEGMENT_EXTENSION_PATTERN,
    "",
  );
  const idWithoutExtension = [
    ...remaining.slice(0, lastIndex),
    strippedLastSegment,
  ].join("/");
  return idWithoutExtension === handle;
}

export function extractUploadThingFileKey(url: string): string | null {
  if (hasDisallowedRawUrlChars(url)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (detectMediaProvider(url) !== "uploadthing") {
    return null;
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    return null;
  }

  const parts = parsed.pathname.split("/");
  if (parts.length !== 3 || parts[0] !== "" || parts[1] !== "f") {
    return null;
  }

  const rawKey = parts[2] ?? "";
  let decodedKey: string;
  try {
    decodedKey = decodeURIComponent(rawKey);
  } catch {
    return null;
  }

  if (
    decodedKey.length === 0 ||
    decodedKey.includes("/") ||
    !isSafeMediaHandle(decodedKey)
  ) {
    return null;
  }
  return decodedKey;
}

export function validateYouTubeEvidenceUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }

  const segments = parsed.pathname.split("/");
  if (segments[0] === "") {
    segments.shift();
  }

  if (parsed.hostname === "youtu.be") {
    return (
      segments.length === 1 &&
      segments[0] !== undefined &&
      YOUTUBE_ID_PATTERN.test(segments[0])
    );
  }

  if (!YOUTUBE_HOSTS.has(parsed.hostname)) {
    return false;
  }

  if (segments.length === 1 && segments[0] === "watch") {
    const videoId = parsed.searchParams.get("v");
    return videoId !== null && YOUTUBE_ID_PATTERN.test(videoId);
  }

  if (
    segments.length === 2 &&
    (segments[0] === "embed" ||
      segments[0] === "shorts" ||
      segments[0] === "v")
  ) {
    return segments[1] !== undefined && YOUTUBE_ID_PATTERN.test(segments[1]);
  }

  return false;
}

export function validateTreeEvidenceMedia(
  input: TreeEvidenceMediaInput,
  cloudName: string,
): EvidenceMediaValidationResult {
  if (input.type === "VIDEO") {
    return validateYouTubeEvidenceUrl(input.url)
      ? { ok: true }
      : { ok: false, message: "Invalid YouTube URL" };
  }

  if (input.type !== "IMAGE") {
    return {
      ok: false,
      message: "Invalid image evidence URL or handle",
    };
  }

  const handle = typeof input.handle === "string" ? input.handle : "";
  if (
    handle.length === 0 ||
    !isSafeMediaHandle(handle) ||
    !matchesCloudinaryUrlAndHandle(input.url, handle, cloudName, "image")
  ) {
    return {
      ok: false,
      message: "Invalid image evidence URL or handle",
    };
  }
  return { ok: true };
}

export function buildMediaDeleteEventId(
  provider: MediaProvider,
  handle: string,
  dedupeKey?: string,
): string {
  const normalizedKey = dedupeKey?.trim();
  return normalizedKey
    ? `media/file.delete:${provider}:${handle}:${normalizedKey}`
    : `media/file.delete:${provider}:${handle}`;
}

export function planTreeEvidenceDeletion(
  input: TreeEvidenceMediaInput,
  cloudName: string,
): EvidenceDeletionPlan {
  if (input.type !== "IMAGE") {
    return { action: "ignore", reason: "not_image" };
  }

  const handle = typeof input.handle === "string" ? input.handle : "";
  if (handle.length === 0 || !isSafeMediaHandle(handle)) {
    return { action: "ignore", reason: "missing_handle" };
  }

  try {
    new URL(input.url);
  } catch {
    return { action: "ignore", reason: "invalid_url" };
  }

  const provider = detectMediaProvider(input.url);
  if (provider === null) {
    return { action: "ignore", reason: "unmanaged_url" };
  }

  if (provider === "cloudinary") {
    if (
      !matchesCloudinaryUrlAndHandle(input.url, handle, cloudName, "image")
    ) {
      return { action: "ignore", reason: "handle_mismatch" };
    }
  } else if (extractUploadThingFileKey(input.url) !== handle) {
    return { action: "ignore", reason: "handle_mismatch" };
  }

  return {
    action: "delete",
    event: {
      id: buildMediaDeleteEventId(provider, handle, input.dedupeKey),
      name: "media/file.delete",
      data: {
        provider,
        handle,
        resourceType: "image",
      },
    },
  };
}
