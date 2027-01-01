import { describe, expect, it } from "vitest";

import {
  localVerificationSubmissionSchema,
  milestoneEvidenceSubmissionSchema,
} from "@/lib/validations/tree";

const milestoneBase = {
  accessToken: "token",
  milestoneId: "milestone-1",
  url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
  handle: "handle-1",
  capturedLat: -1.2921,
  capturedLng: 36.8219,
  capturedAt: "2027-01-01T12:00:00.000Z",
};

const localVerificationBase = {
  accessToken: "token",
  milestoneId: "milestone-1",
  latitude: -1.2921,
  longitude: 36.8219,
  isAuthentic: true,
  mediaUrl:
    "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
  mediaHandle: "handle-1",
  capturedLat: -1.2921,
  capturedLng: 36.8219,
  capturedAt: "2027-01-01T12:00:00.000Z",
};

const invalidTelemetryCases = [
  ["NaN accuracy", { gpsAccuracyMeters: Number.NaN }],
  ["infinite accuracy", { gpsAccuracyMeters: Number.POSITIVE_INFINITY }],
  ["negative accuracy", { gpsAccuracyMeters: -1 }],
  ["NaN altitude", { gpsAltitudeMeters: Number.NaN }],
  ["infinite altitude", { gpsAltitudeMeters: Number.NEGATIVE_INFINITY }],
  ["NaN speed", { gpsSpeedMps: Number.NaN }],
  ["infinite speed", { gpsSpeedMps: Number.POSITIVE_INFINITY }],
  ["negative speed", { gpsSpeedMps: -0.5 }],
] as const;

describe("milestoneEvidenceSubmissionSchema GPS telemetry", () => {
  it("accepts omitted telemetry fields", () => {
    expect(milestoneEvidenceSubmissionSchema.safeParse(milestoneBase).success).toBe(
      true,
    );
  });

  it("accepts explicit null telemetry fields", () => {
    const result = milestoneEvidenceSubmissionSchema.safeParse({
      ...milestoneBase,
      gpsAccuracyMeters: null,
      gpsAltitudeMeters: null,
      gpsSpeedMps: null,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        gpsAccuracyMeters: null,
        gpsAltitudeMeters: null,
        gpsSpeedMps: null,
      });
    }
  });

  it("accepts finite telemetry numbers including zero accuracy and negative altitude", () => {
    expect(
      milestoneEvidenceSubmissionSchema.safeParse({
        ...milestoneBase,
        gpsAccuracyMeters: 18.5,
        gpsAltitudeMeters: -12.4,
        gpsSpeedMps: 1.4,
      }).success,
    ).toBe(true);
    expect(
      milestoneEvidenceSubmissionSchema.safeParse({
        ...milestoneBase,
        gpsAccuracyMeters: 0,
      }).success,
    ).toBe(true);
  });

  it.each(invalidTelemetryCases)("rejects %s", (_label, telemetry) => {
    expect(
      milestoneEvidenceSubmissionSchema.safeParse({
        ...milestoneBase,
        ...telemetry,
      }).success,
    ).toBe(false);
  });
});

describe("localVerificationSubmissionSchema GPS telemetry", () => {
  it("accepts omitted telemetry fields", () => {
    expect(
      localVerificationSubmissionSchema.safeParse(localVerificationBase).success,
    ).toBe(true);
  });

  it("accepts explicit null telemetry fields", () => {
    const result = localVerificationSubmissionSchema.safeParse({
      ...localVerificationBase,
      gpsAccuracyMeters: null,
      gpsAltitudeMeters: null,
      gpsSpeedMps: null,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        gpsAccuracyMeters: null,
        gpsAltitudeMeters: null,
        gpsSpeedMps: null,
      });
    }
  });

  it("accepts finite telemetry numbers including zero accuracy and negative altitude", () => {
    expect(
      localVerificationSubmissionSchema.safeParse({
        ...localVerificationBase,
        gpsAccuracyMeters: 18.5,
        gpsAltitudeMeters: -12.4,
        gpsSpeedMps: 1.4,
      }).success,
    ).toBe(true);
    expect(
      localVerificationSubmissionSchema.safeParse({
        ...localVerificationBase,
        gpsAccuracyMeters: 0,
      }).success,
    ).toBe(true);
  });

  it.each(invalidTelemetryCases)("rejects %s", (_label, telemetry) => {
    expect(
      localVerificationSubmissionSchema.safeParse({
        ...localVerificationBase,
        ...telemetry,
      }).success,
    ).toBe(false);
  });
});
