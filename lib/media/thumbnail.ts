const DEFAULT_THUMBNAIL_WIDTH = 640;
const DEFAULT_THUMBNAIL_HEIGHT = 400;

const TRANSFORMATION_SEGMENT_PATTERN =
  /(?:^|,)(?:w_|h_|c_|q_|f_|g_|t_|ar_|dpr_)/;

function clampDimension(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.trunc(value));
}

export function toCloudinaryThumbnailUrl(
  url: string | null | undefined,
  options: { width?: number; height?: number } = {},
): string | null {
  if (typeof url !== "string") {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") {
    return null;
  }

  if (parsed.hostname !== "res.cloudinary.com") {
    return trimmed;
  }

  const uploadMarker = "/image/upload/";
  const markerIndex = parsed.pathname.indexOf(uploadMarker);
  if (markerIndex === -1) {
    return trimmed;
  }

  const afterUpload = parsed.pathname.slice(markerIndex + uploadMarker.length);
  const nextSegment = afterUpload.split("/")[0] ?? "";
  const isVersioned = /^v\d+/.test(nextSegment);
  const isTransformed =
    !isVersioned && TRANSFORMATION_SEGMENT_PATTERN.test(nextSegment);

  if (!isVersioned && isTransformed) {
    return trimmed;
  }

  const width = clampDimension(options.width, DEFAULT_THUMBNAIL_WIDTH);
  const height = clampDimension(options.height, DEFAULT_THUMBNAIL_HEIGHT);
  const transformation = `c_fill,w_${width},h_${height},q_auto,f_auto/`;

  parsed.pathname =
    parsed.pathname.slice(0, markerIndex + uploadMarker.length) +
    transformation +
    afterUpload;

  return parsed.toString();
}
