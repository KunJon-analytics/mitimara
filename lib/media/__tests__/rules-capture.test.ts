import { describe, expect, it } from "vitest";

import {
  buildTreeVerificationAssetFolder,
  computePhashHammingDistance,
  HIGH_RISK_JURY_WARNINGS,
  isDistinctFromPlanterPhashes,
  isDuplicatePhash,
  parseCloudinaryExifDate,
  parseCloudinaryExifGps,
  parseCloudinaryExifTimestamp,
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
  TREE_VERIFICATION_FOLDER_BASE,
  validateCaptureIntegrity,
  validateUploadSignParams,
} from "@/lib/media/rules";
import type { CaptureValidationInput } from "@/lib/media/types";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const NOW_SEC = Math.floor(NOW.getTime() / 1000);
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const TREE_ID = "tree-123";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function exifTimestamp(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}:${pad2(date.getUTCMonth() + 1)}:${pad2(
    date.getUTCDate(),
  )} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(
    date.getUTCSeconds(),
  )}`;
}

function latOffsetForMeters(meters: number): number {
  // At the equator, calculateDistance(0, 0, lat, 0) * 1000 === meters.
  return (meters / 1000 / 6371) * (180 / Math.PI);
}

function baseCaptureInput(
  overrides: Partial<CaptureValidationInput> = {},
): CaptureValidationInput {
  return {
    treeLatitude: 0,
    treeLongitude: 0,
    capturedLat: 0,
    capturedLng: 0,
    capturedAt: NOW.toISOString(),
    imageMetadata: {},
    phash: null,
    now: NOW,
    ...overrides,
  };
}

describe("computePhashHammingDistance", () => {
  it("computes 64-bit hex popcount distance at the duplicate boundary", () => {
    expect(
      computePhashHammingDistance("0000000000000000", "000000000000003f"),
    ).toBe(6);
    expect(
      computePhashHammingDistance("0000000000000000", "000000000000007f"),
    ).toBe(7);
    expect(
      computePhashHammingDistance("0000000000000000", "0000000000000000"),
    ).toBe(0);
    expect(
      computePhashHammingDistance("0000000000000000", "ffffffffffffffff"),
    ).toBe(64);
  });

  it("accepts uppercase hex digits", () => {
    expect(
      computePhashHammingDistance("AAAAAAAAAAAAAAAA", "5555555555555555"),
    ).toBe(64);
  });

  it("throws RangeError on malformed hashes", () => {
    for (const malformed of [
      "",
      "0".repeat(15),
      "0".repeat(17),
      "zzzzzzzzzzzzzzzz",
      "00000000000000 0",
      "000000000000000g",
    ]) {
      expect(
        () => computePhashHammingDistance(malformed, "0000000000000000"),
        malformed,
      ).toThrow(RangeError);
      expect(
        () => computePhashHammingDistance("0000000000000000", malformed),
        malformed,
      ).toThrow(RangeError);
    }
  });
});

describe("isDuplicatePhash and isDistinctFromPlanterPhashes", () => {
  it("treats Hamming distance <= 6 as duplicate and 7 as allowed", () => {
    expect(
      isDuplicatePhash("000000000000003f", ["0000000000000000"]),
    ).toBe(true);
    expect(
      isDuplicatePhash("000000000000007f", ["0000000000000000"]),
    ).toBe(false);
    expect(isDuplicatePhash("0000000000000000", [])).toBe(false);
  });

  it("requires verifier hashes to stay strictly above the min distance", () => {
    // distance 10 -> rejected (not distinct)
    expect(
      isDistinctFromPlanterPhashes("00000000000003ff", [
        "0000000000000000",
      ]),
    ).toBe(false);
    // distance 11 -> allowed
    expect(
      isDistinctFromPlanterPhashes("00000000000007ff", [
        "0000000000000000",
      ]),
    ).toBe(true);
    expect(isDistinctFromPlanterPhashes("0000000000000000", [])).toBe(true);
  });
});

describe("Cloudinary EXIF parsing", () => {
  it("parses nested EXIF DateTimeOriginal and GPS coordinates", () => {
    const metadata = {
      Format: "JPEG",
      EXIF: {
        DateTimeOriginal: "2026:12:21 10:30:00",
        GPSLatitude: 6.5244,
        GPSLongitude: 3.3792,
      },
    };

    expect(parseCloudinaryExifDate(metadata)).toEqual(
      new Date("2026-12-21T10:30:00.000Z"),
    );
    expect(parseCloudinaryExifGps(metadata)).toEqual({
      lat: 6.5244,
      lng: 3.3792,
    });
  });

  it("parses top-level GPS values and DMS arrays with hemisphere refs", () => {
    expect(
      parseCloudinaryExifGps({ GPSLatitude: "6.5", GPSLongitude: "3.25" }),
    ).toEqual({ lat: 6.5, lng: 3.25 });

    expect(
      parseCloudinaryExifGps({
        GPSLatitude: [6, 30, 0],
        GPSLatitudeRef: "S",
        GPSLongitude: [3, 15, 0],
        GPSLongitudeRef: "W",
      }),
    ).toEqual({ lat: -6.5, lng: -3.25 });
  });

  it("returns null for missing or malformed EXIF values", () => {
    expect(parseCloudinaryExifDate({})).toBeNull();
    expect(parseCloudinaryExifDate({ DateTimeOriginal: "not-a-date" })).toBeNull();
    expect(parseCloudinaryExifGps({})).toBeNull();
    expect(
      parseCloudinaryExifGps({ GPSLatitude: "999", GPSLongitude: "3" }),
    ).toBeNull();
  });
});

describe("parseCloudinaryExifTimestamp", () => {
  const UTC_NOON = new Date("2026-12-21T12:00:00.000Z");

  it("treats explicit inline ISO offsets, Z, Date objects, and epochs as absolute UTC", () => {
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "2026-12-21T13:00:00+01:00",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "2026-12-21T12:00:00.500Z",
      }),
    ).toEqual({
      date: new Date("2026-12-21T12:00:00.500Z"),
      precision: "offset_verified",
    });
    expect(
      parseCloudinaryExifTimestamp({ DateTimeOriginal: UTC_NOON }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: Math.floor(UTC_NOON.getTime() / 1000),
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
  });

  it("uses paired OffsetTime tags in date-tag priority order and fallback list", () => {
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeDigitized: "2026:12:21 13:00:00",
        OffsetTimeDigitized: "+01:00",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
    expect(
      parseCloudinaryExifTimestamp({
        DateTime: "2026:12:21 13:00:00",
        OffsetTime: "+01:00",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
    expect(
      parseCloudinaryExifTimestamp({
        datetimeoriginal: "2026:12:21 13:00:00",
        offsettime: "+01:00",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
  });

  it("ignores blank and out-of-range offset placeholders and falls back to naive_local", () => {
    for (const offset of [
      "   :  ",
      "+  :  ",
      "-  :  ",
      "+25:00",
      "-13:00",
      "+01:60",
    ]) {
      expect(
        parseCloudinaryExifTimestamp({
          DateTimeOriginal: "2026:12:21 13:00:00",
          OffsetTimeOriginal: offset,
        }),
        offset,
      ).toEqual({
        date: new Date("2026-12-21T13:00:00.000Z"),
        precision: "naive_local",
      });
    }

    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "2026:12:21 13:00:00",
        OffsetTimeOriginal: "+14:00",
      }),
    ).toEqual({
      date: new Date("2026-12-20T23:00:00.000Z"),
      precision: "offset_verified",
    });
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "2026:12:21 13:00:00",
        OffsetTimeOriginal: "-12:00",
      }),
    ).toEqual({
      date: new Date("2026-12-22T01:00:00.000Z"),
      precision: "offset_verified",
    });
  });

  it("parses naive wall-clock strings without the server local timezone", () => {
    expect(
      parseCloudinaryExifTimestamp({ DateTimeOriginal: "2026-12-21 13:00:00" }),
    ).toEqual({
      date: new Date("2026-12-21T13:00:00.000Z"),
      precision: "naive_local",
    });
    expect(
      parseCloudinaryExifTimestamp({ DateTimeOriginal: "not-a-date" }),
    ).toBeNull();
  });

  it("handles RFC strings with explicit GMT/UTC designators", () => {
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "Mon, 21 Dec 2026 12:00:00 GMT",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
  });

  it("prefers GPS UTC timestamps over naive EXIF dates across GPS formats", () => {
    const expected = new Date("2026-12-21T11:55:00.000Z");
    const metadataCases = [
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: "11:55:00",
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: "11:55:00Z",
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: [11, 55, 0],
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: ["11/1", "55/1", "0/1"],
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: "11/1 55/1 0/1",
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: "11, 55, 0",
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateTime: "2026-12-21T11:55:00Z",
      },
      {
        DateTimeOriginal: "2026:12:21 13:00:00",
        GPSDateTime: "2026:12:21 11:55:00",
      },
    ];

    for (const metadata of metadataCases) {
      expect(parseCloudinaryExifTimestamp(metadata)).toEqual({
        date: expected,
        precision: "gps_utc",
      });
    }
  });

  it("does not let GPS override an explicit offset on a date tag", () => {
    expect(
      parseCloudinaryExifTimestamp({
        DateTimeOriginal: "2026:12:21 13:00:00",
        OffsetTimeOriginal: "+01:00",
        GPSDateTime: "2026-12-21T11:55:00Z",
      }),
    ).toEqual({ date: UTC_NOON, precision: "offset_verified" });
  });
});

describe("validateCaptureIntegrity", () => {
  it("passes soft-safely with STRIPPED when mobile EXIF is stripped and records PHASH_MISSING / EXIF_STRIPPED warnings", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({ imageMetadata: { Format: "JPEG", Width: 1200 } }),
    );

    expect(result).toEqual({
      ok: true,
      phash: null,
      exifStatus: "STRIPPED",
      exifTakenAt: null,
      exifLat: null,
      exifLng: null,
      exifTimestampPrecision: "none",
      captureWarnings: ["PHASH_MISSING", "EXIF_STRIPPED"],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.captureWarnings).toEqual(
        expect.arrayContaining(["PHASH_MISSING", "EXIF_STRIPPED"]),
      );
    }
  });

  it("records PHASH_MISSING for null pHash and EXIF_STRIPPED separately without escalating EXIF_STRIPPED alone", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        phash: "000000000000007f",
        imageMetadata: { Format: "JPEG", Width: 1200 },
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      phash: "000000000000007f",
      exifStatus: "STRIPPED",
    });
    if (result.ok) {
      expect(result.captureWarnings).toContain("EXIF_STRIPPED");
      expect(result.captureWarnings).not.toContain("PHASH_MISSING");
    }
    expect(HIGH_RISK_JURY_WARNINGS.has("PHASH_MISSING")).toBe(true);
    expect(HIGH_RISK_JURY_WARNINGS.has("AI_CONTINUITY_MISMATCH")).toBe(true);
    expect(HIGH_RISK_JURY_WARNINGS.has("AI_CONTINUITY_UNVERIFIED")).toBe(true);
    expect(HIGH_RISK_JURY_WARNINGS.has("EXIF_STRIPPED")).toBe(false);
  });

  it("rejects EXIF DateTimeOriginal older than 24 hours", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(NOW.getTime() - 25 * 3600 * 1000),
          OffsetTimeOriginal: "+00:00",
        },
      }),
    );

    expect(result).toEqual({
      ok: false,
      failure: "stale_photo",
      status: 400,
      message: "Photo EXIF timestamp is older than 24 hours",
    });
  });

  it("accepts EXIF DateTimeOriginal within 24 hours as VERIFIED", () => {
    const takenAt = new Date(NOW.getTime() - 2 * 3600 * 1000);
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: { DateTimeOriginal: exifTimestamp(takenAt.getTime()) },
      }),
    );

    expect(result).toEqual({
      ok: true,
      phash: null,
      exifStatus: "VERIFIED",
      exifTakenAt: takenAt,
      exifLat: null,
      exifLng: null,
      exifTimestampPrecision: "naive_local",
      captureWarnings: ["PHASH_MISSING"],
    });
  });

  it("rejects future EXIF timestamps beyond +15m with capture_timestamp_invalid", () => {
    const plus15 = new Date(NOW.getTime() + 15 * 60 * 1000);
    const accepted = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(plus15.getTime()),
          OffsetTimeOriginal: "+00:00",
        },
      }),
    );
    expect(accepted).toMatchObject({
      ok: true,
      exifStatus: "VERIFIED",
      exifTakenAt: plus15,
      exifTimestampPrecision: "offset_verified",
    });

    const plus16 = new Date(NOW.getTime() + 16 * 60 * 1000);
    const rejected = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(plus16.getTime()),
          OffsetTimeOriginal: "+00:00",
        },
      }),
    );
    expect(rejected).toEqual({
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Photo EXIF timestamp is in the future",
    });
  });

  it("keeps INVALID EXIF soft-passing without rejecting future-looking malformed values", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: { DateTimeOriginal: "not-a-date" },
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      exifStatus: "INVALID",
      exifTimestampPrecision: "none",
    });
  });

  it("rejects EXIF GPS more than 250 m from the tree coordinates", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(NOW.getTime() - 3600 * 1000),
          GPSLatitude: latOffsetForMeters(300),
          GPSLongitude: 0,
        },
      }),
    );

    expect(result).toEqual({
      ok: false,
      failure: "exif_location_mismatch",
      status: 400,
      message: "Photo EXIF location does not match the tree location",
    });
  });

  it("accepts EXIF GPS within 250 m as VERIFIED", () => {
    const takenAt = new Date(NOW.getTime() - 3600 * 1000);
    const exifLat = latOffsetForMeters(240);
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(takenAt.getTime()),
          GPSLatitude: exifLat,
          GPSLongitude: 0,
        },
      }),
    );

    expect(result).toEqual({
      ok: true,
      phash: null,
      exifStatus: "VERIFIED",
      exifTakenAt: takenAt,
      exifLat,
      exifLng: 0,
      exifTimestampPrecision: "naive_local",
      captureWarnings: ["PHASH_MISSING"],
    });
  });

  it("accepts naive local EXIF timestamps across UTC+14 to UTC-12 with naive_local precision", () => {
    const deltas = [
      ["UTC+1", 1 * HOUR_MS],
      ["UTC+14", 14 * HOUR_MS],
      ["UTC+14:15 boundary", 14 * HOUR_MS + 15 * MINUTE_MS],
      ["UTC-12", -12 * HOUR_MS],
      ["-36h boundary", -36 * HOUR_MS],
    ] as const;

    for (const [label, delta] of deltas) {
      const takenAt = new Date(NOW.getTime() + delta);
      const result = validateCaptureIntegrity(
        baseCaptureInput({
          imageMetadata: {
            DateTimeOriginal: exifTimestamp(takenAt.getTime()),
          },
        }),
      );
      expect(result, label).toEqual({
        ok: true,
        phash: null,
        exifStatus: "VERIFIED",
        exifTakenAt: takenAt,
        exifLat: null,
        exifLng: null,
        exifTimestampPrecision: "naive_local",
        captureWarnings: ["PHASH_MISSING"],
      });
    }
  });

  it("rejects naive local EXIF timestamps beyond +14h15m or older than 36h", () => {
    for (const delta of [
      14 * HOUR_MS + 16 * MINUTE_MS,
      16 * HOUR_MS,
    ]) {
      const future = validateCaptureIntegrity(
        baseCaptureInput({
          imageMetadata: {
            DateTimeOriginal: exifTimestamp(NOW.getTime() + delta),
          },
        }),
      );
      expect(future).toEqual({
        ok: false,
        failure: "capture_timestamp_invalid",
        status: 400,
        message: "Photo EXIF timestamp is in the future",
      });
    }

    const stale = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(NOW.getTime() - 37 * HOUR_MS),
        },
      }),
    );
    expect(stale).toEqual({
      ok: false,
      failure: "stale_photo",
      status: 400,
      message: "Photo EXIF timestamp is older than 24 hours",
    });
  });

  it("treats OffsetTimeOriginal as authoritative and enforces strict 15m/24h gates", () => {
    const lagos = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: "2026:12:21 13:00:00",
          OffsetTimeOriginal: "+01:00",
        },
      }),
    );
    expect(lagos).toEqual({
      ok: true,
      phash: null,
      exifStatus: "VERIFIED",
      exifTakenAt: NOW,
      exifLat: null,
      exifLng: null,
      exifTimestampPrecision: "offset_verified",
      captureWarnings: ["PHASH_MISSING"],
    });

    const future = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: "2026:12:21 13:20:00",
          OffsetTimeOriginal: "+01:00",
        },
      }),
    );
    expect(future).toEqual({
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Photo EXIF timestamp is in the future",
    });

    const stale = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: "2026:12:20 11:00:00",
          OffsetTimeOriginal: "+00:00",
        },
      }),
    );
    expect(stale).toEqual({
      ok: false,
      failure: "stale_photo",
      status: 400,
      message: "Photo EXIF timestamp is older than 24 hours",
    });
  });

  it("accepts inline ISO offsets and Z as offset_verified", () => {
    for (const value of [
      "2026-12-21T13:00:00+01:00",
      "2026-12-21T12:00:00Z",
    ]) {
      const result = validateCaptureIntegrity(
        baseCaptureInput({
          imageMetadata: { DateTimeOriginal: value },
        }),
      );
      expect(result, value).toMatchObject({
        ok: true,
        exifStatus: "VERIFIED",
        exifTakenAt: NOW,
        exifTimestampPrecision: "offset_verified",
      });
    }
  });

  it("ignores unset offset placeholders and out-of-range offsets cleanly", () => {
    for (const offset of ["   :  ", "+  :  ", "+25:00"]) {
      const result = validateCaptureIntegrity(
        baseCaptureInput({
          imageMetadata: {
            DateTimeOriginal: "2026:12:21 13:00:00",
            OffsetTimeOriginal: offset,
          },
        }),
      );
      expect(result, offset).toEqual({
        ok: true,
        phash: null,
        exifStatus: "VERIFIED",
        exifTakenAt: new Date("2026-12-21T13:00:00.000Z"),
        exifLat: null,
        exifLng: null,
        exifTimestampPrecision: "naive_local",
        captureWarnings: ["PHASH_MISSING"],
      });
    }
  });

  it("uses GPS UTC timestamps ahead of naive EXIF and enforces strict gates", () => {
    const accepted = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: "2026:12:21 13:00:00",
          GPSDateStamp: "2026:12:21",
          GPSTimeStamp: "12:10:00",
        },
      }),
    );
    expect(accepted).toEqual({
      ok: true,
      phash: null,
      exifStatus: "VERIFIED",
      exifTakenAt: new Date("2026-12-21T12:10:00.000Z"),
      exifLat: null,
      exifLng: null,
      exifTimestampPrecision: "gps_utc",
      captureWarnings: ["PHASH_MISSING"],
    });

    const future = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          GPSDateStamp: "2026:12:21",
          GPSTimeStamp: [12, 16, 0],
        },
      }),
    );
    expect(future).toEqual({
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Photo EXIF timestamp is in the future",
    });

    const stale = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(NOW.getTime() - 25 * HOUR_MS),
          GPSDateTime: "2026-12-20T11:00:00Z",
        },
      }),
    );
    expect(stale).toEqual({
      ok: false,
      failure: "stale_photo",
      status: 400,
      message: "Photo EXIF timestamp is older than 24 hours",
    });
  });

  it("counts GPS date tags as present EXIF dates and marks invalid GPS timestamps INVALID", () => {
    const validGpsOnly = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          GPSDateStamp: "2026-12-21",
          GPSTimeStamp: "11/1 55/1 0/1",
        },
      }),
    );
    expect(validGpsOnly).toMatchObject({
      ok: true,
      exifStatus: "VERIFIED",
      exifTakenAt: new Date("2026-12-21T11:55:00.000Z"),
      exifTimestampPrecision: "gps_utc",
    });

    const invalidGps = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          GPSDateStamp: "2026-12-21",
          GPSTimeStamp: "not-a-time",
        },
      }),
    );
    expect(invalidGps).toMatchObject({
      ok: true,
      exifStatus: "INVALID",
      exifTakenAt: null,
      exifTimestampPrecision: "none",
    });
  });

  it("rejects client capturedAt skewed more than 15 minutes past or future", () => {
    const past = validateCaptureIntegrity(
      baseCaptureInput({
        capturedAt: new Date(NOW.getTime() - 16 * 60 * 1000).toISOString(),
      }),
    );
    expect(past).toEqual({
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Capture timestamp is outside the allowed window",
    });

    const future = validateCaptureIntegrity(
      baseCaptureInput({
        capturedAt: new Date(NOW.getTime() + 16 * 60 * 1000).toISOString(),
      }),
    );
    expect(future).toEqual({
      ok: false,
      failure: "capture_timestamp_invalid",
      status: 400,
      message: "Capture timestamp is outside the allowed window",
    });

    const within = validateCaptureIntegrity(
      baseCaptureInput({
        capturedAt: new Date(NOW.getTime() + 15 * 60 * 1000).toISOString(),
      }),
    );
    expect(within.ok).toBe(true);
  });

  it("rejects duplicate evidence at Hamming distance <= 6 and allows 7", () => {
    const duplicate = validateCaptureIntegrity(
      baseCaptureInput({
        phash: "000000000000003f",
        existingPhashes: ["0000000000000000"],
      }),
    );
    expect(duplicate).toEqual({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
      message: "Photo matches existing evidence",
    });

    const allowed = validateCaptureIntegrity(
      baseCaptureInput({
        phash: "000000000000007f",
        existingPhashes: ["0000000000000000"],
      }),
    );
    expect(allowed).toMatchObject({
      ok: true,
      phash: "000000000000007f",
      exifStatus: "STRIPPED",
    });
  });

  it("rejects verifier photos within Hamming distance 10 of planter photos and allows 11", () => {
    const notDistinct = validateCaptureIntegrity(
      baseCaptureInput({
        purpose: "verification",
        phash: "00000000000003ff",
        planterPhashes: ["0000000000000000"],
      }),
    );
    expect(notDistinct).toEqual({
      ok: false,
      failure: "verifier_photo_not_distinct",
      status: 409,
      message: "Verification photo must be distinct from planter evidence",
    });

    const distinct = validateCaptureIntegrity(
      baseCaptureInput({
        purpose: "verification",
        phash: "00000000000007ff",
        planterPhashes: ["0000000000000000"],
      }),
    );
    expect(distinct).toMatchObject({
      ok: true,
      phash: "00000000000007ff",
      exifStatus: "STRIPPED",
    });
  });

  it("scans past an earlier naive date tag to prefer a later offset_verified tag", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: "2026:12:21 13:00:00",
          CreateDate: "2026-12-21T13:00:00+01:00",
        },
      }),
    );

    expect(result).toEqual({
      ok: true,
      phash: null,
      exifStatus: "VERIFIED",
      exifTimestampPrecision: "offset_verified",
      exifTakenAt: new Date("2026-12-21T12:00:00.000Z"),
      exifLat: null,
      exifLng: null,
      captureWarnings: ["PHASH_MISSING"],
    });
  });

  it("rejects :60 seconds instead of rolling into the next minute", () => {
    expect(
      parseCloudinaryExifDate({ DateTimeOriginal: "2026:12:21 11:59:60" }),
    ).toBeNull();
    expect(
      parseCloudinaryExifDate({
        GPSDateStamp: "2026:12:21",
        GPSTimeStamp: "11:59:60",
      }),
    ).toBeNull();
  });

  it("throws RangeError for a malformed candidate phash", () => {
    expect(() =>
      validateCaptureIntegrity(
        baseCaptureInput({
          phash: "not-a-phash",
          existingPhashes: ["0000000000000000"],
        }),
      ),
    ).toThrow(RangeError);
  });
});

describe("validateUploadSignParams verification purpose", () => {
  it("throws RangeError for an unsafe tree id", () => {
    expect(() => buildTreeVerificationAssetFolder("../escape")).toThrow(
      RangeError,
    );
  });

  it("accepts verification uploads only under the verification folder", () => {
    expect(TREE_VERIFICATION_FOLDER_BASE).toBe("mitimara/tree-verifications");
    expect(buildTreeVerificationAssetFolder(TREE_ID)).toBe(
      "mitimara/tree-verifications/tree-123",
    );

    const params = {
      timestamp: String(NOW_SEC),
      source: "uw",
      upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
      asset_folder: "mitimara/tree-verifications/tree-123",
    };
    const result = validateUploadSignParams(
      { treeId: TREE_ID, paramsToSign: params, purpose: "verification" },
      { now: NOW },
    );
    expect(result).toEqual({
      ok: true,
      params: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: "mitimara/tree-verifications/tree-123",
      },
    });
  });

  it("rejects mismatched folders for verification and preserves evidence defaults", () => {
    const mismatchedVerification = validateUploadSignParams(
      {
        treeId: TREE_ID,
        purpose: "verification",
        paramsToSign: {
          timestamp: String(NOW_SEC),
          source: "uw",
          upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
          asset_folder: `${TREE_EVIDENCE_FOLDER_BASE}/${TREE_ID}`,
        },
      },
      { now: NOW },
    );
    expect(mismatchedVerification).toEqual({
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    });

    const mismatchedEvidence = validateUploadSignParams(
      {
        treeId: TREE_ID,
        paramsToSign: {
          timestamp: String(NOW_SEC),
          source: "uw",
          upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
          asset_folder: `mitimara/tree-verifications/${TREE_ID}`,
        },
      },
      { now: NOW },
    );
    expect(mismatchedEvidence).toEqual({
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    });

    const legacyDefault = validateUploadSignParams(
      {
        treeId: TREE_ID,
        paramsToSign: {
          timestamp: String(NOW_SEC),
          source: "uw",
          upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
          asset_folder: `${TREE_EVIDENCE_FOLDER_BASE}/${TREE_ID}`,
        },
      },
      { now: NOW },
    );
    expect(legacyDefault.ok).toBe(true);
  });
});
