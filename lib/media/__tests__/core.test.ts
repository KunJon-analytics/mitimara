import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { createCloudinaryAssetInspector } from "@/lib/media/adapters";
import {
  buildTreeVerificationAssetFolder,
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
} from "@/lib/media/rules";
import {
  createFakeCloudinaryInspector,
  createFakeUploadSigner,
  createTestMediaHarness,
  DEFAULT_TEST_MEDIA_CONFIG,
} from "@/lib/media/testing";
import { MediaPortError } from "@/lib/media/types";
import {
  CLOUD_NAME,
  HANDLE,
  IMAGE_URL,
  NOW,
  NOW_SEC,
  TREE_ID,
  captureError,
  createHarness,
  expectMediaPortError,
  validSignInput,
} from "./fixtures";

describe("createMediaStorage.signTreeEvidenceUpload", () => {
  it("forwards fresh canonical params to the signer without mutating input", async () => {
    const harness = createHarness();
    const params = {
      timestamp: String(NOW_SEC),
      source: "uw",
      upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
      asset_folder: `${TREE_EVIDENCE_FOLDER_BASE}/${TREE_ID}`,
    };
    const snapshot = { ...params };

    const result = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      paramsToSign: params,
    });

    expect(result).toEqual({ ok: true, signature: "test-signature" });
    expect(harness.signer.recordedParams).toEqual([
      {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: `${TREE_EVIDENCE_FOLDER_BASE}/${TREE_ID}`,
      },
    ]);
    expect(
      Object.keys(harness.signer.recordedParams[0] ?? {}).sort(),
    ).toEqual(
      ["asset_folder", "source", "timestamp", "upload_preset"].sort(),
    );
    expect(params).toEqual(snapshot);
  });

  it("uses a configured custom signature from the fake signer", async () => {
    const harness = createTestMediaHarness({
      config: { cloudinaryCloudName: CLOUD_NAME },
      signer: createFakeUploadSigner({ signature: "custom-signature" }),
      now: NOW,
    });

    const result = await harness.storage.signTreeEvidenceUpload(
      validSignInput(),
    );

    expect(result).toEqual({ ok: true, signature: "custom-signature" });
  });

  it("rejects invalid params without calling the signer", async () => {
    const harness = createHarness();

    for (const paramsToSign of [
      {
        ...validSignInput().paramsToSign,
        public_id: "evil",
      },
      {
        ...validSignInput().paramsToSign,
        upload_preset: "wrong-preset",
      },
    ]) {
      const result = await harness.storage.signTreeEvidenceUpload({
        treeId: TREE_ID,
        paramsToSign,
      });
      expect(result).toEqual({
        ok: false,
        failure: "invalid_upload_params",
        status: 400,
        message: "Invalid upload parameters",
      });
    }
    expect(harness.signer.recordedParams).toEqual([]);
  });

  it("returns 503 signing_unavailable without leaking raw error text or secrets", async () => {
    const harness = createHarness();
    const secret = "cloudinary-api-secret-super-private";
    harness.signer.failNext(
      new Error(`Upstream failure api_key=${secret} password=${secret}`),
    );

    const result = await harness.storage.signTreeEvidenceUpload(
      validSignInput(),
    );

    expect(result).toEqual({
      ok: false,
      failure: "signing_unavailable",
      status: 503,
      message: "Upload signing service unavailable",
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain("api_key");
    expect(serialized).not.toContain("Upstream failure");
  });

  it("honors injected now, config overrides, and asymmetric skew windows", async () => {
    const harness = createTestMediaHarness({
      config: {
        cloudinaryCloudName: CLOUD_NAME,
        uploadPreset: "custom-preset",
        folderBase: "custom/evidence",
        maxPastSkewSeconds: 10,
        maxFutureSkewSeconds: 5,
      },
      now: NOW,
    });

    const accepted = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      paramsToSign: {
        timestamp: String(NOW_SEC + 5),
        source: "uw",
        upload_preset: "custom-preset",
        asset_folder: `custom/evidence/${TREE_ID}`,
      },
    });
    expect(accepted).toEqual({ ok: true, signature: "test-signature" });
    expect(harness.signer.recordedParams).toEqual([
      {
        timestamp: String(NOW_SEC + 5),
        source: "uw",
        upload_preset: "custom-preset",
        asset_folder: `custom/evidence/${TREE_ID}`,
      },
    ]);

    const tooFarFuture = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      paramsToSign: {
        timestamp: String(NOW_SEC + 6),
        source: "uw",
        upload_preset: "custom-preset",
      },
    });
    expect(tooFarFuture).toEqual({
      ok: false,
      failure: "stale_timestamp",
      status: 400,
      message: "Upload timestamp is outside the allowed time window",
    });

    const tooFarPast = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      paramsToSign: {
        timestamp: String(NOW_SEC - 11),
        source: "uw",
        upload_preset: "custom-preset",
      },
    });
    expect(tooFarPast).toEqual({
      ok: false,
      failure: "stale_timestamp",
      status: 400,
      message: "Upload timestamp is outside the allowed time window",
    });

    harness.setNow(new Date((NOW_SEC + 100) * 1000));
    const staleAfterClockMove = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      paramsToSign: {
        timestamp: String(NOW_SEC + 5),
        source: "uw",
        upload_preset: "custom-preset",
      },
    });
    expect(staleAfterClockMove).toEqual({
      ok: false,
      failure: "stale_timestamp",
      status: 400,
      message: "Upload timestamp is outside the allowed time window",
    });
  });
});

describe("createMediaStorage validation and deletion planning", () => {
  it("delegates validateTreeEvidence using the configured cloud name", () => {
    const harness = createHarness();

    expect(
      harness.storage.validateTreeEvidence({
        type: "IMAGE",
        url: IMAGE_URL,
        handle: HANDLE,
      }),
    ).toEqual({ ok: true });
    expect(
      harness.storage.validateTreeEvidence({
        type: "IMAGE",
        url: "https://res.cloudinary.com/other-cloud/image/upload/v1234/tree-evidence/photo",
        handle: HANDLE,
      }),
    ).toEqual({
      ok: false,
      message: "Invalid image evidence URL or handle",
    });
    expect(
      harness.storage.validateTreeEvidence({
        type: "VIDEO",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      }),
    ).toEqual({ ok: true });
  });

  it("delegates planEvidenceDeletion synchronously with the configured cloud name", () => {
    const harness = createHarness();

    const plan = harness.storage.planEvidenceDeletion({
      type: "IMAGE",
      url: IMAGE_URL,
      handle: HANDLE,
    });
    expect(plan).not.toBeInstanceOf(Promise);
    expect(plan).toEqual({
      action: "delete",
      event: {
        id: `media/file.delete:cloudinary:${HANDLE}`,
        name: "media/file.delete",
        data: {
          provider: "cloudinary",
          handle: HANDLE,
          resourceType: "image",
        },
      },
    });

    expect(
      harness.storage.planEvidenceDeletion({
        type: "IMAGE",
        url: "https://res.cloudinary.com/other-cloud/image/upload/v1234/tree-evidence/photo",
        handle: HANDLE,
      }),
    ).toEqual({ action: "ignore", reason: "handle_mismatch" });

    expect(
      harness.storage.planEvidenceDeletion({
        type: "VIDEO",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      }),
    ).toEqual({ action: "ignore", reason: "not_image" });
  });

  it("exposes the default test media config", () => {
    expect(DEFAULT_TEST_MEDIA_CONFIG).toEqual({
      cloudinaryCloudName: "demo",
    });
  });
});

describe("createMediaStorage.signTreeEvidenceUpload verification purpose", () => {
  it("signs verification uploads under the tree-verifications folder", async () => {
    const harness = createHarness();

    const result = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      purpose: "verification",
      paramsToSign: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: buildTreeVerificationAssetFolder(TREE_ID),
      },
    });

    expect(result).toEqual({ ok: true, signature: "test-signature" });
    expect(harness.signer.recordedParams).toEqual([
      {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: `mitimara/tree-verifications/${TREE_ID}`,
      },
    ]);
  });

  it("rejects evidence folders for verification uploads without calling the signer", async () => {
    const harness = createHarness();

    const result = await harness.storage.signTreeEvidenceUpload({
      treeId: TREE_ID,
      purpose: "verification",
      paramsToSign: {
        timestamp: String(NOW_SEC),
        source: "uw",
        upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
        asset_folder: `${TREE_EVIDENCE_FOLDER_BASE}/${TREE_ID}`,
      },
    });

    expect(result).toEqual({
      ok: false,
      failure: "invalid_upload_params",
      status: 400,
      message: "Invalid upload parameters",
    });
    expect(harness.signer.recordedParams).toEqual([]);
  });
});

describe("createMediaStorage.inspectAndValidateUpload", () => {
  const PHASH_ZERO = "0000000000000000";
  const PHASH_DUPLICATE = "000000000000003f";
  const PHASH_DISTINCT = "000000000000007f";
  const PHASH_VERIFIER_TOO_CLOSE = "00000000000003ff";

  function captureInput(now: Date, overrides: Record<string, unknown> = {}) {
    return {
      handle: HANDLE,
      treeLatitude: 0,
      treeLongitude: 0,
      capturedLat: 0,
      capturedLng: 0,
      capturedAt: now.toISOString(),
      existingPhashes: [] as string[],
      ...overrides,
    };
  }

  it("maps a missing Cloudinary asset to asset_not_found without validation", async () => {
    const inspector = createFakeCloudinaryInspector(null);
    const harness = createHarness({ cloudinaryInspector: inspector });

    const result = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now()),
    );

    expect(result).toEqual({
      ok: false,
      failure: "asset_not_found",
      status: 404,
      message: "Uploaded asset not found",
    });
    expect(inspector.calls).toEqual([HANDLE]);
  });

  it("passes stripped EXIF through soft-safely and returns the inspected phash", async () => {
    const inspector = createFakeCloudinaryInspector({
      publicId: HANDLE,
      phash: PHASH_DISTINCT,
      imageMetadata: { Format: "JPEG", Width: 1200 },
    });
    const harness = createHarness({ cloudinaryInspector: inspector });

    const result = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now()),
    );

    expect(result).toEqual({
      ok: true,
      phash: PHASH_DISTINCT,
      exifStatus: "STRIPPED",
      exifTakenAt: null,
      exifLat: null,
      exifLng: null,
      exifTimestampPrecision: "none",
      captureWarnings: ["EXIF_STRIPPED"],
      secureUrl: null,
    });
    expect(inspector.calls).toEqual([HANDLE]);
  });

  it("persists PHASH_MISSING captureWarnings when Cloudinary returns no pHash", async () => {
    const inspector = createFakeCloudinaryInspector({
      publicId: HANDLE,
      phash: null,
      imageMetadata: { Format: "JPEG", Width: 1200 },
    });
    const harness = createHarness({ cloudinaryInspector: inspector });

    const result = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now()),
    );

    expect(result).toMatchObject({
      ok: true,
      phash: null,
      exifStatus: "STRIPPED",
      captureWarnings: expect.arrayContaining(["PHASH_MISSING", "EXIF_STRIPPED"]),
      secureUrl: null,
    });
  });

  it("rejects duplicate evidence from existing phashes", async () => {
    const inspector = createFakeCloudinaryInspector({
      publicId: HANDLE,
      phash: PHASH_DUPLICATE,
      imageMetadata: {},
    });
    const harness = createHarness({ cloudinaryInspector: inspector });

    const result = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now(), { existingPhashes: [PHASH_ZERO] }),
    );

    expect(result).toEqual({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
      message: "Photo matches existing evidence",
    });
  });

  it("rejects verifier photos not distinct from planter phashes", async () => {
    const inspector = createFakeCloudinaryInspector({
      publicId: HANDLE,
      phash: PHASH_VERIFIER_TOO_CLOSE,
      imageMetadata: {},
    });
    const harness = createHarness({ cloudinaryInspector: inspector });

    const result = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now(), {
        purpose: "verification",
        planterPhashes: [PHASH_ZERO],
      }),
    );

    expect(result).toEqual({
      ok: false,
      failure: "verifier_photo_not_distinct",
      status: 409,
      message: "Verification photo must be distinct from planter evidence",
    });
  });

  it("enforces expectedFolder and canonical submittedUrl against the inspected asset", async () => {
    const secureUrl =
      "https://res.cloudinary.com/demo-cloud/image/upload/v1/mitimara/tree-evidence/tree-123/canonical.jpg";
    const inspection = {
      publicId: HANDLE,
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl,
      assetFolder: "mitimara/tree-evidence/tree-123",
    };
    const harness = createHarness({
      cloudinaryInspector: createFakeCloudinaryInspector(inspection),
    });

    expect(
      await harness.storage.inspectAndValidateUpload(
        captureInput(harness.now(), {
          expectedFolder: "mitimara/tree-evidence/other-tree",
          submittedUrl: secureUrl,
        }),
      ),
    ).toEqual({
      ok: false,
      failure: "invalid_media_folder",
      status: 400,
      message: "Photo was uploaded to an unexpected folder",
    });

    expect(
      await harness.storage.inspectAndValidateUpload(
        captureInput(harness.now(), {
          submittedUrl: "http://res.cloudinary.com/demo-cloud/image/upload/x.jpg",
        }),
      ),
    ).toEqual({
      ok: false,
      failure: "invalid_media_url",
      status: 400,
      message: "Media URL must use HTTPS",
    });

    expect(
      await harness.storage.inspectAndValidateUpload(
        captureInput(harness.now(), {
          submittedUrl:
            "https://res.cloudinary.com/demo-cloud/image/upload/v1/mitimara/tree-evidence/tree-123/different.jpg",
        }),
      ),
    ).toEqual({
      ok: false,
      failure: "media_url_mismatch",
      status: 400,
      message: "Media URL does not match the uploaded asset",
    });

    const ok = await harness.storage.inspectAndValidateUpload(
      captureInput(harness.now(), {
        expectedFolder: "mitimara/tree-evidence/tree-123",
        submittedUrl: secureUrl,
      }),
    );
    expect(ok).toMatchObject({ ok: true, secureUrl });
  });

  it("propagates Cloudinary inspector MediaPortError failures", async () => {
    const inspector = createFakeCloudinaryInspector(null);
    const failure = new MediaPortError(
      "cloudinary",
      "unavailable",
      "Cloudinary asset inspection unavailable",
    );
    inspector.failNext(failure);
    const harness = createHarness({ cloudinaryInspector: inspector });

    const error = await captureError(
      harness.storage.inspectAndValidateUpload(captureInput(harness.now())),
    );

    expect(error).toBe(failure);
    expectMediaPortError(
      error,
      "cloudinary",
      "unavailable",
      "Cloudinary asset inspection unavailable",
    );
  });
});

describe("createCloudinaryAssetInspector", () => {
  it("requests image metadata and phash and maps the response", async () => {
    const resource = vi.fn(
      async (
        publicId: string,
        options?: Readonly<Record<string, unknown>>,
      ) => {
        void options;
        return {
          public_id: publicId,
          phash: "000000000000007f",
          image_metadata: { Format: "JPEG", DateTimeOriginal: "2026:12:21 10:00:00" },
        };
      },
    );
    const inspector = createCloudinaryAssetInspector({ resource });

    const result = await inspector.inspectImage(HANDLE);

    expect(result).toEqual({
      publicId: HANDLE,
      phash: "000000000000007f",
      imageMetadata: {
        Format: "JPEG",
        DateTimeOriginal: "2026:12:21 10:00:00",
      },
      secureUrl: null,
      assetFolder: null,
    });
    expect(resource).toHaveBeenCalledTimes(1);
    expect(resource).toHaveBeenCalledWith(HANDLE, {
      image_metadata: true,
      phash: true,
    });
  });

  it("defaults missing phash and image_metadata fields cleanly", async () => {
    const inspector = createCloudinaryAssetInspector({
      resource: async () => ({ public_id: HANDLE }),
    });

    await expect(inspector.inspectImage(HANDLE)).resolves.toEqual({
      publicId: HANDLE,
      phash: null,
      imageMetadata: {},
      secureUrl: null,
      assetFolder: null,
    });
  });

  it("extracts https secure_url and asset_folder/folder metadata", async () => {
    const secureUrl =
      "https://res.cloudinary.com/demo/image/upload/v1/mitimara/tree-evidence/tree-1/photo.jpg";
    const withAssetFolder = createCloudinaryAssetInspector({
      resource: async () => ({
        public_id: HANDLE,
        secure_url: secureUrl,
        asset_folder: "mitimara/tree-evidence/tree-1",
      }),
    });
    await expect(withAssetFolder.inspectImage(HANDLE)).resolves.toMatchObject({
      secureUrl,
      assetFolder: "mitimara/tree-evidence/tree-1",
    });

    const withFolder = createCloudinaryAssetInspector({
      resource: async () => ({
        public_id: HANDLE,
        secure_url: "http://insecure.example/photo.jpg",
        folder: "mitimara/tree-evidence/tree-2",
      }),
    });
    await expect(withFolder.inspectImage(HANDLE)).resolves.toMatchObject({
      secureUrl: null,
      assetFolder: "mitimara/tree-evidence/tree-2",
    });
  });

  it("maps missing 404 assets to null", async () => {
    for (const error of [
      { error: { http_code: 404 } },
      { http_code: 404 },
      { error: { code: "not_found" } },
      new Error("Resource not found - mitimara/tree-evidence/missing"),
      { error: { message: "Resource not found" } },
    ]) {
      const inspector = createCloudinaryAssetInspector({
        resource: async () => {
          throw error;
        },
      });

      await expect(inspector.inspectImage("missing")).resolves.toBeNull();
    }
  });

  it("wraps transient Cloudinary failures in MediaPortError", async () => {
    for (const failure of [
      { error: { http_code: 500, message: "Internal secret detail" } },
      new Error("socket hang up api_secret=super-secret"),
    ]) {
      const inspector = createCloudinaryAssetInspector({
        resource: async () => {
          throw failure;
        },
      });

      const error = await captureError(inspector.inspectImage(HANDLE));
      expectMediaPortError(
        error,
        "cloudinary",
        "unavailable",
        "Cloudinary asset inspection unavailable",
      );
      expect(JSON.stringify(error)).not.toContain("super-secret");
      expect(String(error)).not.toContain("super-secret");
    }
  });

  it("returns null when the resource response is absent", async () => {
    const inspector = createCloudinaryAssetInspector({
      resource: async () => undefined,
    });

    await expect(inspector.inspectImage(HANDLE)).resolves.toBeNull();
  });
});

describe("zero-env isolation for all non-composition lib/media files", () => {
  const mediaRoot = join(process.cwd(), "lib", "media");

  function collectSourceFiles(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "__tests__") {
          continue;
        }
        files.push(...collectSourceFiles(full));
      } else if (entry.name.endsWith(".ts")) {
        files.push(full);
      }
    }
    return files;
  }

  function importSpecifiers(source: string): string[] {
    const specifiers: string[] = [];
    const importRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = importRe.exec(source)) !== null) {
      specifiers.push(match[1]);
    }
    return specifiers;
  }

  it("only lib/media/index.ts imports env, prisma, cloudinary, uploadthing, or next", () => {
    const files = collectSourceFiles(mediaRoot).filter(
      (file) => file !== join(mediaRoot, "index.ts"),
    );
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const specifiers = importSpecifiers(readFileSync(file, "utf8"));
      const forbidden = specifiers.filter((item) =>
        /^@\/env\.mjs$|^@\/lib\/prisma$|^@\/inngest\/client$|^cloudinary(?:\/|$)|^uploadthing(?:\/|$)|^next(?:\/|$)/.test(
          item,
        ),
      );
      expect(forbidden, file).toEqual([]);
    }
  });

  it("keeps the composition root as the lazy dependency wiring point", () => {
    const source = readFileSync(join(mediaRoot, "index.ts"), "utf8");
    const specifiers = importSpecifiers(source);
    expect(specifiers).toContain("cloudinary");
    expect(specifiers).toContain("@/env.mjs");
    expect(specifiers).toContain("@/lib/prisma");
    expect(source).toMatch(
      /createCloudinaryAssetInspector\s*\(\s*cloudinary\.api\s*\)/,
    );
  });
});
