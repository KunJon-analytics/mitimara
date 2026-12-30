import { describe, expect, it } from "vitest";

import {
  BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
  BALANCED_LOCATION_CACHE_MS,
  BALANCED_POSITION_OPTIONS,
  hasAchievedPrecision,
  hasMovedBeyondThreshold,
  isLocationFresh,
  LOCATION_MIN_UPDATE_INTERVAL_MS,
  LOCATION_UPDATE_DEADBAND_METERS,
  pickBetterLocationSample,
  PRECISE_LOCATION_CACHE_MS,
  PRECISE_POSITION_OPTIONS,
  PRECISE_SETTLE_TIMEOUT_MS,
  PRECISE_TARGET_ACCURACY_METERS,
  resolveHighestDemand,
  shouldAcceptLocationUpdate,
  WALKING_AUTO_STOP_METERS,
  WALKING_MIN_UPDATE_INTERVAL_MS,
  WALKING_UPDATE_DEADBAND_METERS,
  WALKING_WATCH_MAX_DURATION_MS,
  type LocationSample,
} from "@/lib/location/policy";

const NOW = 1_700_000_000_000;

function makeSample(overrides: Partial<LocationSample> = {}): LocationSample {
  return {
    latitude: 6.5244,
    longitude: 3.3792,
    accuracy: 25,
    altitude: 10,
    altitudeAccuracy: 5,
    heading: 90,
    speed: 1.2,
    timestamp: NOW,
    ...overrides,
  };
}

describe("location policy constants", () => {
  it("locks the cache, accuracy, timeout, walking, deadband, and throttle values", () => {
    expect(BALANCED_LOCATION_CACHE_MS).toBe(120_000);
    expect(PRECISE_LOCATION_CACHE_MS).toBe(30_000);
    expect(PRECISE_TARGET_ACCURACY_METERS).toBe(20);
    expect(PRECISE_SETTLE_TIMEOUT_MS).toBe(12_000);
    expect(WALKING_WATCH_MAX_DURATION_MS).toBe(180_000);
    expect(WALKING_AUTO_STOP_METERS).toBe(120);
    expect(LOCATION_UPDATE_DEADBAND_METERS).toBe(5);
    expect(WALKING_UPDATE_DEADBAND_METERS).toBe(10);
    expect(LOCATION_MIN_UPDATE_INTERVAL_MS).toBe(1_500);
    expect(WALKING_MIN_UPDATE_INTERVAL_MS).toBe(5_000);
  });

  it("exports frozen position option presets", () => {
    expect(Object.isFrozen(BALANCED_POSITION_OPTIONS)).toBe(true);
    expect(BALANCED_POSITION_OPTIONS).toEqual({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 120_000,
    });

    expect(Object.isFrozen(PRECISE_POSITION_OPTIONS)).toBe(true);
    expect(PRECISE_POSITION_OPTIONS).toEqual({
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 10_000,
    });

    expect(Object.isFrozen(BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS)).toBe(
      true,
    );
    expect(BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS).toEqual({
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 30_000,
    });
  });
});

describe("isLocationFresh", () => {
  it("accepts timestamps inside the inclusive freshness window", () => {
    expect(isLocationFresh(NOW, NOW, 120_000)).toBe(true);
    expect(isLocationFresh(NOW - 120_000, NOW, 120_000)).toBe(true);
    expect(isLocationFresh(NOW - 1, NOW, 0)).toBe(false);
    expect(isLocationFresh(NOW, NOW, 0)).toBe(true);
  });

  it("rejects stale, future, missing, and non-finite timestamps", () => {
    expect(isLocationFresh(NOW - 120_001, NOW, 120_000)).toBe(false);
    expect(isLocationFresh(NOW + 1, NOW, 120_000)).toBe(false);
    expect(isLocationFresh(null, NOW, 120_000)).toBe(false);
    expect(isLocationFresh(Number.NaN, NOW, 120_000)).toBe(false);
    expect(isLocationFresh(NOW, Number.NaN, 120_000)).toBe(false);
    expect(isLocationFresh(NOW, NOW, Number.NaN)).toBe(false);
  });
});

describe("hasAchievedPrecision", () => {
  it("requires finite accuracy at or below the 20m target and a fresh fix", () => {
    expect(
      hasAchievedPrecision({ accuracy: 20, timestamp: NOW }, NOW),
    ).toBe(true);
    expect(
      hasAchievedPrecision({ accuracy: 20.01, timestamp: NOW }, NOW),
    ).toBe(false);
    expect(
      hasAchievedPrecision({ accuracy: 12, timestamp: NOW - 30_000 }, NOW),
    ).toBe(true);
    expect(
      hasAchievedPrecision({ accuracy: 12, timestamp: NOW - 30_001 }, NOW),
    ).toBe(false);
  });

  it("rejects missing, non-finite, and future-dated precision fixes", () => {
    expect(hasAchievedPrecision({ accuracy: null, timestamp: NOW }, NOW)).toBe(
      false,
    );
    expect(
      hasAchievedPrecision({ accuracy: Number.NaN, timestamp: NOW }, NOW),
    ).toBe(false);
    expect(
      hasAchievedPrecision({ accuracy: Number.POSITIVE_INFINITY, timestamp: NOW }, NOW),
    ).toBe(false);
    expect(
      hasAchievedPrecision({ accuracy: 12, timestamp: NOW + 1 }, NOW),
    ).toBe(false);
  });
});

describe("resolveHighestDemand", () => {
  it("returns passive for an empty demand set", () => {
    expect(resolveHighestDemand([])).toBe("passive");
    expect(resolveHighestDemand(new Set())).toBe("passive");
  });

  it("ranks precise above balanced above passive regardless of order", () => {
    expect(resolveHighestDemand(["passive"])).toBe("passive");
    expect(resolveHighestDemand(["passive", "balanced"])).toBe("balanced");
    expect(resolveHighestDemand(["balanced", "passive"])).toBe("balanced");
    expect(resolveHighestDemand(["balanced", "precise", "passive"])).toBe(
      "precise",
    );
    expect(resolveHighestDemand(["precise", "balanced"])).toBe("precise");
    expect(resolveHighestDemand(new Set(["passive", "balanced"]))).toBe(
      "balanced",
    );
  });
});

describe("shouldAcceptLocationUpdate", () => {
  const base = makeSample();

  it("always accepts the first sample", () => {
    expect(shouldAcceptLocationUpdate(null, base)).toBe(true);
  });

  it("rejects duplicate samples and sub-deadband movement", () => {
    expect(shouldAcceptLocationUpdate(base, { ...base })).toBe(false);

    const shortMove = makeSample({
      latitude: base.latitude + 0.00004,
      timestamp: base.timestamp + LOCATION_MIN_UPDATE_INTERVAL_MS,
    });
    expect(shouldAcceptLocationUpdate(base, shortMove)).toBe(false);
  });

  it("accepts movement at or beyond the deadband once the throttle interval has elapsed", () => {
    const moved = makeSample({
      latitude: base.latitude + 0.00005,
      timestamp: base.timestamp + LOCATION_MIN_UPDATE_INTERVAL_MS,
    });
    expect(shouldAcceptLocationUpdate(base, moved)).toBe(true);

    const tooSoon = makeSample({
      latitude: base.latitude + 0.00005,
      timestamp: base.timestamp + LOCATION_MIN_UPDATE_INTERVAL_MS - 1,
    });
    expect(shouldAcceptLocationUpdate(base, tooSoon)).toBe(false);
  });

  it("accepts meaningful accuracy improvements even without movement or interval", () => {
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: null }),
        makeSample({ accuracy: 40 }),
      ),
    ).toBe(true);

    // 20%+ relative improvement: 50 -> 40
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: 50 }),
        makeSample({ accuracy: 40 }),
      ),
    ).toBe(true);

    // 5m absolute improvement: 50 -> 45
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: 50 }),
        makeSample({ accuracy: 45 }),
      ),
    ).toBe(true);

    // Only 4m improvement and below the 20% cutoff: 50 -> 46
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: 50 }),
        makeSample({ accuracy: 46 }),
      ),
    ).toBe(false);

    // Losing accuracy or reintroducing a null accuracy is not an improvement.
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: 10 }),
        makeSample({ accuracy: 30 }),
      ),
    ).toBe(false);
    expect(
      shouldAcceptLocationUpdate(
        makeSample({ accuracy: 10 }),
        makeSample({ accuracy: null }),
      ),
    ).toBe(false);
  });

  it("supports custom walking deadband and throttle options", () => {
    const moved = makeSample({
      latitude: base.latitude + 0.00009, // ~10m
      timestamp: base.timestamp + 5_000,
    });
    expect(
      shouldAcceptLocationUpdate(base, moved, {
        deadbandMeters: WALKING_UPDATE_DEADBAND_METERS,
        minIntervalMs: WALKING_MIN_UPDATE_INTERVAL_MS,
      }),
    ).toBe(true);

    expect(
      shouldAcceptLocationUpdate(base, moved, {
        deadbandMeters: 20,
        minIntervalMs: 5_000,
      }),
    ).toBe(false);
    expect(
      shouldAcceptLocationUpdate(base, moved, {
        deadbandMeters: 10,
        minIntervalMs: 5_001,
      }),
    ).toBe(false);
  });
});

describe("pickBetterLocationSample", () => {
  const current = makeSample({ accuracy: 30, timestamp: NOW });

  it("selects the first available sample", () => {
    const candidate = makeSample({ accuracy: 50 });
    expect(pickBetterLocationSample(null, candidate)).toBe(candidate);
  });

  it("prefers lower finite accuracy and keeps the better current sample", () => {
    const betterCandidate = makeSample({
      accuracy: 15,
      timestamp: NOW + 1,
    });
    const worseCandidate = makeSample({
      accuracy: 45,
      timestamp: NOW + 1,
    });

    expect(
      pickBetterLocationSample(current, betterCandidate),
    ).toBe(betterCandidate);
    expect(pickBetterLocationSample(current, worseCandidate)).toBe(current);
  });

  it("prefers a finite candidate over null accuracy, and equal accuracy to the newer candidate", () => {
    const unknownAccuracy = makeSample({ accuracy: null, timestamp: NOW });
    const finite = makeSample({ accuracy: 25, timestamp: NOW + 1 });
    const equalAccuracy = makeSample({ accuracy: 30, timestamp: NOW + 2 });

    expect(pickBetterLocationSample(unknownAccuracy, finite)).toBe(finite);
    expect(pickBetterLocationSample(finite, unknownAccuracy)).toBe(finite);
    expect(pickBetterLocationSample(current, equalAccuracy)).toBe(
      equalAccuracy,
    );
    expect(
      pickBetterLocationSample(
        makeSample({ accuracy: null }),
        makeSample({ accuracy: null, timestamp: NOW + 1 }),
      ),
    ).toMatchObject({ accuracy: null });
  });
});

describe("hasMovedBeyondThreshold", () => {
  const origin = { latitude: 6.5244, longitude: 3.3792 };

  it("returns true when there is no previous point", () => {
    expect(hasMovedBeyondThreshold(null, origin, 5)).toBe(true);
  });

  it("detects movement at or above the threshold in meters", () => {
    const moved5m = {
      latitude: origin.latitude + 0.00005,
      longitude: origin.longitude,
    };
    const moved4m = {
      latitude: origin.latitude + 0.00004,
      longitude: origin.longitude,
    };

    expect(hasMovedBeyondThreshold(origin, origin, 5)).toBe(false);
    expect(hasMovedBeyondThreshold(origin, moved5m, 5)).toBe(true);
    expect(hasMovedBeyondThreshold(origin, moved4m, 5)).toBe(false);
    expect(hasMovedBeyondThreshold(origin, moved4m, 4)).toBe(true);
  });
});
