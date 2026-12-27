import { describe, expect, it } from "vitest";

import {
  buildTreeVerificationAssetFolder,
  computePhashHammingDistance,
  isDistinctFromPlanterPhashes,
  isDuplicatePhash,
  parseCloudinaryExifDate,
  parseCloudinaryExifGps,
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
  TREE_VERIFICATION_FOLDER_BASE,
  validateCaptureIntegrity,
  validateUploadSignParams,
} from "@/lib/media/rules";
import type { CaptureValidationInput } from "@/lib/media/types";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const NOW_SEC = Math.floor(NOW.getTime() / 1000);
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

describe("validateCaptureIntegrity", () => {
  it("passes soft-safely with STRIPPED when mobile EXIF is stripped", () => {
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
    });
  });

  it("rejects EXIF DateTimeOriginal older than 24 hours", () => {
    const result = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: {
          DateTimeOriginal: exifTimestamp(NOW.getTime() - 25 * 3600 * 1000),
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
    });
  });

  it("rejects future EXIF timestamps beyond +15m with capture_timestamp_invalid", () => {
    const plus15 = new Date(NOW.getTime() + 15 * 60 * 1000);
    const accepted = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: { DateTimeOriginal: exifTimestamp(plus15.getTime()) },
      }),
    );
    expect(accepted).toMatchObject({
      ok: true,
      exifStatus: "VERIFIED",
      exifTakenAt: plus15,
    });

    const plus16 = new Date(NOW.getTime() + 16 * 60 * 1000);
    const rejected = validateCaptureIntegrity(
      baseCaptureInput({
        imageMetadata: { DateTimeOriginal: exifTimestamp(plus16.getTime()) },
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
