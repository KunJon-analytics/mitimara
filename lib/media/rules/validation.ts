import type {
  EvidenceDeletionPlan,
  EvidenceMediaValidationResult,
  MediaProvider,
  MediaResourceType,
  TreeEvidenceMediaInput,
} from "../types";

const FORBIDDEN_HANDLE_CHARACTERS_PATTERN = /[\\?#\u0000-\u001f\u007f]/;
const FORBIDDEN_SEGMENT_CHARACTERS_PATTERN = /[\/\\?#\u0000-\u001f\u007f]/;
const DISALLOWED_RAW_URL_CHARS_PATTERN = /[?#\u0000-\u001f\u007f]/;

function hasDisallowedRawUrlChars(url: string): boolean {
  return url !== url.trim() || DISALLOWED_RAW_URL_CHARS_PATTERN.test(url);
}

const SEGMENT_EXTENSION_PATTERN = /\.([A-Za-z0-9]{1,10})$/;
const VERSION_SEGMENT_PATTERN = /^v\d+$/;
const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
]);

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
