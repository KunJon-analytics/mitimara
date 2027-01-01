import { verificationV2Config } from "@/config/rules";
import type { CaptureWarningCode } from "@/lib/media/types";
import { calculateDistance } from "@/lib/utils";

const HOUR_MS = 60 * 60 * 1000;
const MIN_IMPOSSIBLE_TRAVEL_DISTANCE_KM = 5;

export const SPOOF_WARNING_CODES: ReadonlySet<CaptureWarningCode> =
  new Set<CaptureWarningCode>([
    "EXACT_INTEGER_COORDS",
    "ZERO_GPS_ACCURACY",
    "IMPOSSIBLE_TRAVEL",
    "IP_COUNTRY_MISMATCH",
  ]);

export type GpsPriorSubmission = Readonly<{
  latitude: number;
  longitude: number;
  capturedAt: Date | string;
}>;

export type GpsSpoofCheckInput = Readonly<{
  latitude: number;
  longitude: number;
  gpsAccuracyMeters?: number | null;
  gpsAltitudeMeters?: number | null;
  gpsSpeedMps?: number | null;
  capturedAt?: Date | string | null;
  ipCountryCode?: string | null;
  treeCountryCode?: string | null;
  previousSubmission?: GpsPriorSubmission | null;
}>;

export function resolveMaxPhysicalVerifyMeters(
  gpsAccuracyMeters?: number | null,
): number {
  if (
    typeof gpsAccuracyMeters === "number" &&
    Number.isFinite(gpsAccuracyMeters) &&
    gpsAccuracyMeters > verificationV2Config.adaptiveGpsAccuracyThresholdMeters
  ) {
    return verificationV2Config.adaptiveMaxPhysicalVerifyMeters;
  }
  return verificationV2Config.maxPhysicalVerifyMeters;
}

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "string" && value.length > 0) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }
  return null;
}

function normalizeCountryCode(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

export function evaluateGpsSpoofFlags(
  input: GpsSpoofCheckInput,
): readonly CaptureWarningCode[] {
  const flags: CaptureWarningCode[] = [];

  if (
    Number.isInteger(input.latitude) &&
    Number.isInteger(input.longitude)
  ) {
    flags.push("EXACT_INTEGER_COORDS");
  }

  if (
    typeof input.gpsAccuracyMeters === "number" &&
    Number.isFinite(input.gpsAccuracyMeters) &&
    input.gpsAccuracyMeters <= 0
  ) {
    flags.push("ZERO_GPS_ACCURACY");
  }

  const previous = input.previousSubmission;
  if (previous) {
    const currentAt = toTimestamp(input.capturedAt);
    const previousAt = toTimestamp(previous.capturedAt);
    if (currentAt !== null && previousAt !== null) {
      const distanceKm =
        calculateDistance(
          input.latitude,
          input.longitude,
          previous.latitude,
          previous.longitude,
        );
      if (distanceKm > MIN_IMPOSSIBLE_TRAVEL_DISTANCE_KM) {
        const elapsedHours = Math.abs(currentAt - previousAt) / HOUR_MS;
        const impliedSpeedKmh =
          elapsedHours === 0
            ? Number.POSITIVE_INFINITY
            : distanceKm / elapsedHours;
        if (impliedSpeedKmh > verificationV2Config.maxTravelSpeedKmh) {
          flags.push("IMPOSSIBLE_TRAVEL");
        }
      }
    }
  }

  const ipCountry = normalizeCountryCode(input.ipCountryCode);
  const treeCountry = normalizeCountryCode(input.treeCountryCode);
  if (ipCountry !== null && treeCountry !== null && ipCountry !== treeCountry) {
    flags.push("IP_COUNTRY_MISMATCH");
  }

  return flags;
}
