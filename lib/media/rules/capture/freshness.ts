import { verificationV2Config } from "@/config/rules";
import { calculateDistance } from "@/lib/utils";

import type {
  CaptureValidationInput,
  CaptureValidationResult,
  CaptureWarningCode,
  ExifStatus,
} from "../../types";
import {
  parseCloudinaryExifGps,
  parseCloudinaryExifTimestamp,
} from "./exif";
import {
  EXIF_DATE_KEYS,
  EXIF_LATITUDE_KEYS,
  EXIF_LONGITUDE_KEYS,
  collectExifScopes,
  findField,
  isPresent,
} from "./shared";

const PHASH_PATTERN = /^[0-9a-fA-F]{16}$/;
const NIBBLE_POPCOUNT = [
  0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4,
] as const;

function assertPhash(value: string, label: string): string {
  if (typeof value !== "string" || !PHASH_PATTERN.test(value)) {
    throw new RangeError(
      `Invalid ${label} pHash: expected 16 hexadecimal characters`,
    );
  }
  return value;
}

export function computePhashHammingDistance(a: string, b: string): number {
  const left = assertPhash(a, "left");
  const right = assertPhash(b, "right");
  let distance = 0;

  for (let index = 0; index < 16; index += 1) {
    const leftNibble = Number.parseInt(left.charAt(index), 16);
    const rightNibble = Number.parseInt(right.charAt(index), 16);
    distance += NIBBLE_POPCOUNT[leftNibble ^ rightNibble] ?? 0;
  }

  return distance;
}

export function isDuplicatePhash(
  candidate: string,
  existingPhashes: readonly string[],
  maxDistance: number = verificationV2Config.phashDuplicateMaxDistance,
): boolean {
  return existingPhashes.some(
    (existing) => computePhashHammingDistance(candidate, existing) <= maxDistance,
  );
}

export function isDistinctFromPlanterPhashes(
  verifierPhash: string,
  planterPhashes: readonly string[],
  minDistance: number = verificationV2Config.phashVerifierMinDistance,
): boolean {
  return planterPhashes.every(
    (planterPhash) =>
      computePhashHammingDistance(verifierPhash, planterPhash) > minDistance,
  );
}

function parseCapturedAt(value: Date | string): Date | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? new Date(value.getTime()) : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function validateCaptureIntegrity(
  input: CaptureValidationInput,
): CaptureValidationResult {
  const now = input.now ?? new Date();

  const capturedAt = parseCapturedAt(input.capturedAt);
  const maxSkewMs = verificationV2Config.maxCaptureSkewMinutes * 60 * 1000;
  if (
    !capturedAt ||
    Math.abs(now.getTime() - capturedAt.getTime()) > maxSkewMs
  ) {
    return {
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Capture timestamp is outside the allowed window",
    };
  }

  const scopes = collectExifScopes(input.imageMetadata);
  const rawDate = findField(scopes, EXIF_DATE_KEYS);
  const rawGpsDateTime = findField(scopes, ["GPSDateTime"]);
  const rawGpsDate = findField(scopes, ["GPSDateStamp"]);
  const rawGpsTime = findField(scopes, ["GPSTimeStamp"]);
  const rawLat = findField(scopes, EXIF_LATITUDE_KEYS);
  const rawLng = findField(scopes, EXIF_LONGITUDE_KEYS);
  const hasDate =
    isPresent(rawDate) ||
    isPresent(rawGpsDateTime) ||
    (isPresent(rawGpsDate) && isPresent(rawGpsTime));
  const hasGps = isPresent(rawLat) || isPresent(rawLng);

  const parsedTimestamp = parseCloudinaryExifTimestamp(input.imageMetadata);
  const exifTakenAt = parsedTimestamp?.date ?? null;
  const exifGps = parseCloudinaryExifGps(input.imageMetadata);

  let exifStatus: ExifStatus;
  if (!hasDate && !hasGps) {
    exifStatus = "STRIPPED";
  } else if ((hasDate && exifTakenAt === null) || (hasGps && exifGps === null)) {
    exifStatus = "INVALID";
  } else {
    exifStatus = "VERIFIED";
  }

  if (parsedTimestamp) {
    const isNaiveLocal = parsedTimestamp.precision === "naive_local";
    const maxAgeMs = isNaiveLocal
      ? (verificationV2Config.maxExifAgeHours + 12) * 3600 * 1000
      : verificationV2Config.maxExifAgeHours * 3600 * 1000;
    if (now.getTime() - parsedTimestamp.date.getTime() > maxAgeMs) {
      return {
        ok: false,
        failure: "stale_photo",
        status: 400,
        message: "Photo EXIF timestamp is older than 24 hours",
      };
    }
    const maxFutureMs = isNaiveLocal
      ? (14 * 3600 + verificationV2Config.maxCaptureSkewMinutes * 60) * 1000
      : verificationV2Config.maxCaptureSkewMinutes * 60 * 1000;
    if (parsedTimestamp.date.getTime() - now.getTime() > maxFutureMs) {
      return {
        ok: false,
        failure: "capture_timestamp_invalid",
        status: 400,
        message: "Photo EXIF timestamp is in the future",
      };
    }
  }

  if (exifGps) {
    const distanceMeters =
      calculateDistance(
        input.treeLatitude,
        input.treeLongitude,
        exifGps.lat,
        exifGps.lng,
      ) * 1000;
    if (distanceMeters > verificationV2Config.maxExifDistanceMeters) {
      return {
        ok: false,
        failure: "exif_location_mismatch",
        status: 400,
        message: "Photo EXIF location does not match the tree location",
      };
    }
  }

  const phash = input.phash;
  if (phash !== null) {
    assertPhash(phash, "candidate");
  }

  if (
    input.purpose === "verification" &&
    phash !== null &&
    input.planterPhashes &&
    input.planterPhashes.length > 0
  ) {
    if (!isDistinctFromPlanterPhashes(phash, input.planterPhashes)) {
      return {
        ok: false,
        failure: "verifier_photo_not_distinct",
        status: 409,
        message: "Verification photo must be distinct from planter evidence",
      };
    }
  }

  if (
    phash !== null &&
    input.existingPhashes &&
    input.existingPhashes.length > 0
  ) {
    if (isDuplicatePhash(phash, input.existingPhashes)) {
      return {
        ok: false,
        failure: "duplicate_evidence",
        status: 409,
        message: "Photo matches existing evidence",
      };
    }
  }

  const captureWarnings: CaptureWarningCode[] = [];
  if (phash === null) {
    captureWarnings.push("PHASH_MISSING");
  }
  if (exifStatus === "STRIPPED") {
    captureWarnings.push("EXIF_STRIPPED");
  }

  return {
    ok: true,
    phash,
    exifStatus,
    exifTakenAt,
    exifLat: exifGps?.lat ?? null,
    exifLng: exifGps?.lng ?? null,
    exifTimestampPrecision: parsedTimestamp?.precision ?? "none",
    captureWarnings,
  };
}
