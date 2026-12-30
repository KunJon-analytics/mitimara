import { calculateDistance } from "@/lib/utils";

export type LocationDemand = "passive" | "balanced" | "precise";

export type LocationSample = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
};

export const BALANCED_LOCATION_CACHE_MS = 120_000;
export const PRECISE_LOCATION_CACHE_MS = 30_000;
export const PRECISE_TARGET_ACCURACY_METERS = 20;
export const PRECISE_SETTLE_TIMEOUT_MS = 12_000;
export const WALKING_WATCH_MAX_DURATION_MS = 180_000;
export const WALKING_AUTO_STOP_METERS = 120;
export const LOCATION_UPDATE_DEADBAND_METERS = 5;
export const WALKING_UPDATE_DEADBAND_METERS = 10;
export const LOCATION_MIN_UPDATE_INTERVAL_MS = 1_500;
export const WALKING_MIN_UPDATE_INTERVAL_MS = 5_000;

export const BALANCED_POSITION_OPTIONS: Readonly<PositionOptions> =
  Object.freeze({
    enableHighAccuracy: false,
    timeout: 10_000,
    maximumAge: BALANCED_LOCATION_CACHE_MS,
  });

export const PRECISE_POSITION_OPTIONS: Readonly<PositionOptions> = Object.freeze({
  enableHighAccuracy: true,
  timeout: 12_000,
  maximumAge: 10_000,
});

export const BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS: Readonly<PositionOptions> =
  Object.freeze({
    enableHighAccuracy: true,
    timeout: 10_000,
    maximumAge: 30_000,
  });

export function isLocationFresh(
  timestamp: number | null,
  nowMs: number,
  maxAgeMs: number,
): boolean {
  if (
    timestamp === null ||
    !Number.isFinite(timestamp) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(maxAgeMs)
  ) {
    return false;
  }

  const ageMs = nowMs - timestamp;
  return ageMs >= 0 && ageMs <= maxAgeMs;
}

export function hasAchievedPrecision(
  sample: Pick<LocationSample, "accuracy" | "timestamp">,
  nowMs: number,
): boolean {
  return (
    typeof sample.accuracy === "number" &&
    Number.isFinite(sample.accuracy) &&
    sample.accuracy <= PRECISE_TARGET_ACCURACY_METERS &&
    isLocationFresh(sample.timestamp, nowMs, PRECISE_LOCATION_CACHE_MS)
  );
}

export function resolveHighestDemand(
  demands: Iterable<LocationDemand>,
): LocationDemand {
  let highest: LocationDemand = "passive";

  for (const demand of demands) {
    if (demand === "precise") {
      return "precise";
    }
    if (demand === "balanced") {
      highest = "balanced";
    }
  }

  return highest;
}

export function shouldAcceptLocationUpdate(
  prev: LocationSample | null,
  next: LocationSample,
  options?: { deadbandMeters?: number; minIntervalMs?: number },
): boolean {
  if (!prev) {
    return true;
  }

  const deadbandMeters =
    options?.deadbandMeters ?? LOCATION_UPDATE_DEADBAND_METERS;
  const minIntervalMs =
    options?.minIntervalMs ?? LOCATION_MIN_UPDATE_INTERVAL_MS;

  const accuracyImproved =
    (prev.accuracy === null && next.accuracy !== null) ||
    (prev.accuracy !== null &&
      next.accuracy !== null &&
      Number.isFinite(prev.accuracy) &&
      Number.isFinite(next.accuracy) &&
      (next.accuracy <= prev.accuracy * 0.8 ||
        prev.accuracy - next.accuracy >= 5));

  if (accuracyImproved) {
    return true;
  }

  if (next.timestamp - prev.timestamp < minIntervalMs) {
    return false;
  }

  const movedMeters =
    calculateDistance(
      prev.latitude,
      prev.longitude,
      next.latitude,
      next.longitude,
    ) * 1000;

  return movedMeters >= deadbandMeters;
}

export function pickBetterLocationSample(
  currentBest: LocationSample | null,
  candidate: LocationSample,
): LocationSample {
  if (!currentBest) {
    return candidate;
  }

  const currentAccuracy = currentBest.accuracy;
  const candidateAccuracy = candidate.accuracy;
  const currentFinite =
    currentAccuracy !== null && Number.isFinite(currentAccuracy);
  const candidateFinite =
    candidateAccuracy !== null && Number.isFinite(candidateAccuracy);

  if (
    currentFinite &&
    candidateFinite &&
    currentAccuracy !== null &&
    candidateAccuracy !== null
  ) {
    if (candidateAccuracy < currentAccuracy) {
      return candidate;
    }
    if (candidateAccuracy > currentAccuracy) {
      return currentBest;
    }
    return candidate;
  }

  if (candidateFinite && !currentFinite) {
    return candidate;
  }

  if (currentFinite && !candidateFinite) {
    return currentBest;
  }

  return candidate;
}

export function hasMovedBeyondThreshold(
  a: { latitude: number; longitude: number } | null,
  b: { latitude: number; longitude: number },
  thresholdMeters: number,
): boolean {
  if (!a) {
    return true;
  }

  return (
    calculateDistance(a.latitude, a.longitude, b.latitude, b.longitude) *
      1000 >=
    thresholdMeters
  );
}
