import { describe, expect, it } from "vitest";

import {
  evaluateGpsSpoofFlags,
  resolveMaxPhysicalVerifyMeters,
} from "@/lib/trees/rules";

function latOffsetMeters(meters: number): number {
  return (meters / 1000 / 6371) * (180 / Math.PI);
}

describe("evaluateGpsSpoofFlags", () => {
  const base = {
    latitude: -1.2921,
    longitude: 36.8219,
    gpsAccuracyMeters: 18,
    treeCountryCode: "KE",
    ipCountryCode: "KE",
    capturedAt: new Date("2027-01-01T12:00:00.000Z"),
    previousSubmission: null,
  };

  it("returns no flags for realistic rural phone GPS", () => {
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        previousSubmission: {
          latitude: -1.2912,
          longitude: 36.8219,
          capturedAt: new Date("2027-01-01T11:50:00.000Z"),
        },
      }),
    ).toEqual([]);
  });

  it("flags exact integer coordinates", () => {
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        latitude: 1,
        longitude: 36,
      }),
    ).toEqual(["EXACT_INTEGER_COORDS"]);
  });

  it("flags zero GPS accuracy", () => {
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        gpsAccuracyMeters: 0,
      }),
    ).toEqual(["ZERO_GPS_ACCURACY"]);
  });

  it("flags impossible travel above 200 km/h for more than 5 km", () => {
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        latitude: 0.001,
        longitude: 0.001,
        previousSubmission: {
          latitude: 0.001 + latOffsetMeters(11_000),
          longitude: 0.001,
          capturedAt: new Date("2027-01-01T11:57:00.000Z"),
        },
      }),
    ).toEqual(["IMPOSSIBLE_TRAVEL"]);

    // Fast movement over less than 5 km does not trigger the travel flag.
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        latitude: 0.001,
        longitude: 0.001,
        previousSubmission: {
          latitude: 0.001 + latOffsetMeters(2_000),
          longitude: 0.001,
          capturedAt: new Date("2027-01-01T11:59:50.000Z"),
        },
      }),
    ).toEqual([]);

    // Same >5 km distance over a plausible duration is allowed.
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        latitude: 0.001,
        longitude: 0.001,
        previousSubmission: {
          latitude: 0.001 + latOffsetMeters(11_000),
          longitude: 0.001,
          capturedAt: new Date("2027-01-01T10:00:00.000Z"),
        },
      }),
    ).toEqual([]);
  });

  it("flags an IP country mismatch and ignores missing country codes", () => {
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        ipCountryCode: "US",
        treeCountryCode: "KE",
      }),
    ).toEqual(["IP_COUNTRY_MISMATCH"]);
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        ipCountryCode: "ke",
        treeCountryCode: "KE",
      }),
    ).toEqual([]);
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        ipCountryCode: null,
        treeCountryCode: "KE",
      }),
    ).toEqual([]);
    expect(
      evaluateGpsSpoofFlags({
        ...base,
        ipCountryCode: "US",
        treeCountryCode: null,
      }),
    ).toEqual([]);
  });

  it("combines multiple spoof flags", () => {
    const flags = evaluateGpsSpoofFlags({
      latitude: 1,
      longitude: 36,
      gpsAccuracyMeters: 0,
      treeCountryCode: "KE",
      ipCountryCode: "US",
      capturedAt: new Date("2027-01-01T12:00:00.000Z"),
      previousSubmission: {
        latitude: 0,
        longitude: 0,
        capturedAt: new Date("2027-01-01T11:58:00.000Z"),
      },
    });
    expect(flags).toEqual(
      expect.arrayContaining([
        "EXACT_INTEGER_COORDS",
        "ZERO_GPS_ACCURACY",
        "IMPOSSIBLE_TRAVEL",
        "IP_COUNTRY_MISMATCH",
      ]),
    );
  });
});

describe("resolveMaxPhysicalVerifyMeters", () => {
  it("resolves 50 m standard and 100 m adaptive thresholds", () => {
    expect(resolveMaxPhysicalVerifyMeters(null)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(25)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(25.01)).toBe(100);
    expect(resolveMaxPhysicalVerifyMeters(35)).toBe(100);
    expect(resolveMaxPhysicalVerifyMeters(Number.NaN)).toBe(50);
  });
});
