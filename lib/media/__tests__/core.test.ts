import { describe, expect, it } from "vitest";

import {
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
} from "@/lib/media/rules";
import {
  createFakeUploadSigner,
  createTestMediaHarness,
  DEFAULT_TEST_MEDIA_CONFIG,
} from "@/lib/media/testing";
import {
  CLOUD_NAME,
  HANDLE,
  IMAGE_URL,
  NOW,
  NOW_SEC,
  TREE_ID,
  createHarness,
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
