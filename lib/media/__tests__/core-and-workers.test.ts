import { describe, expect, it } from "vitest";

import {
  TREE_EVIDENCE_FOLDER_BASE,
  TREE_EVIDENCE_UPLOAD_PRESET,
} from "@/lib/media/rules";
import {
  createFakeUploadSigner,
  createSimulatedMediaStepPort,
  createTestMediaHarness,
  DEFAULT_TEST_MEDIA_CONFIG,
  type TestMediaHarnessOverrides,
} from "@/lib/media/testing";
import {
  MediaPortError,
  type MediaPortErrorReason,
  type MediaPortName,
} from "@/lib/media/types";
import { createMediaWorkers, mediaStepId } from "@/lib/media/workers";

const NOW_SEC = 1_800_000_000;
const NOW = new Date(NOW_SEC * 1000);
const TREE_ID = "tree-123";
const CLOUD_NAME = "demo-cloud";
const HANDLE = "tree-evidence/photo";
const IMAGE_URL =
  "https://res.cloudinary.com/demo-cloud/image/upload/v1234/tree-evidence/photo";

function createHarness(overrides: TestMediaHarnessOverrides = {}) {
  return createTestMediaHarness({
    ...overrides,
    config: { cloudinaryCloudName: CLOUD_NAME, ...overrides.config },
    now: overrides.now ?? NOW,
  });
}

function validSignInput(
  overrides: Record<string, unknown> = {},
): Readonly<{ treeId: string; paramsToSign: Record<string, unknown> }> {
  return {
    treeId: TREE_ID,
    paramsToSign: {
      timestamp: String(NOW_SEC),
      source: "uw",
      upload_preset: TREE_EVIDENCE_UPLOAD_PRESET,
      ...overrides,
    },
  };
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected promise to reject");
}

function expectMediaPortError(
  error: unknown,
  port: MediaPortName,
  reason: MediaPortErrorReason,
  message?: string,
): void {
  expect(error).toBeInstanceOf(MediaPortError);
  const portError = error as MediaPortError;
  expect(portError.port).toBe(port);
  expect(portError.reason).toBe(reason);
  expect(portError.retryable).toBe(true);
  if (message !== undefined) {
    expect(portError.message).toBe(message);
  }
}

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

describe("mediaWorkers.deleteFile", () => {
  it("exposes fresh provider-specific step ids", () => {
    expect(mediaStepId.deleteFile("cloudinary")).toBe(
      "media.delete-file:cloudinary",
    );
    expect(mediaStepId.deleteFile("uploadthing")).toBe(
      "media.delete-file:uploadthing",
    );
  });

  it("skips blank, whitespace, and non-string legacy handles with zero step, DB, or SDK calls", async () => {
    for (const provider of ["cloudinary", "uploadthing"] as const) {
      for (const handle of [
        "",
        "   ",
        "\t\n",
        undefined as unknown as string,
        null as unknown as string,
      ]) {
        const harness = createHarness();
        const steps = createSimulatedMediaStepPort();

        const result = await harness.workers.deleteFile(
          { provider, handle },
          steps,
        );

        expect(result).toEqual({ outcome: "skipped_blank_handle", provider });
        expect(steps.stepIds).toEqual([]);
        expect(steps.runAttempts).toEqual({});
        expect(steps.runCounts).toEqual({});
        expect(harness.references.calls).toEqual([]);
        expect(harness.cloudinaryDeleter.calls).toEqual([]);
        expect(harness.uploadThingDeleter.calls).toEqual([]);
      }
    }
  });

  it("rejects an unsupported runtime provider instead of falling through to UploadThing", async () => {
    const harness = createHarness();
    const steps = createSimulatedMediaStepPort();

    await expect(
      harness.workers.deleteFile(
        {
          provider: "filestack" as "cloudinary",
          handle: HANDLE,
        },
        steps,
      ),
    ).rejects.toThrow("Unsupported media provider: filestack");
    expect(steps.stepIds).toEqual([]);
    expect(harness.references.calls).toEqual([]);
    expect(harness.cloudinaryDeleter.calls).toEqual([]);
    expect(harness.uploadThingDeleter.calls).toEqual([]);
  });

  it("blocks referenced handles for both providers before any provider call", async () => {
    for (const provider of ["cloudinary", "uploadthing"] as const) {
      const harness = createHarness();
      const steps = createSimulatedMediaStepPort();
      harness.references.add(HANDLE);

      const result = await harness.workers.deleteFile(
        { provider, handle: HANDLE },
        steps,
      );

      expect(result).toEqual({
        outcome: "skipped_referenced",
        provider,
        references: 1,
      });
      expect(harness.references.calls).toEqual([HANDLE]);
      expect(harness.cloudinaryDeleter.calls).toEqual([]);
      expect(harness.uploadThingDeleter.calls).toEqual([]);
      expect(steps.stepIds).toEqual([mediaStepId.deleteFile(provider)]);
    }
  });

  it("re-checks trimmed handles and treats legacy handle-only jobs as image resources", async () => {
    const harness = createHarness();
    const steps = createSimulatedMediaStepPort();
    harness.references.add(HANDLE);

    const blocked = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: `  ${HANDLE}  ` },
      steps,
    );
    expect(blocked).toEqual({
      outcome: "skipped_referenced",
      provider: "cloudinary",
      references: 1,
    });
    expect(harness.references.calls).toEqual([HANDLE]);

    harness.references.remove(HANDLE);
    const deleted = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: ` ${HANDLE} ` },
      createSimulatedMediaStepPort(),
    );
    expect(deleted).toEqual({ outcome: "deleted", provider: "cloudinary" });
    expect(harness.cloudinaryDeleter.calls).toEqual([
      { handle: HANDLE, options: { resourceType: "image" } },
    ]);
  });

  it("throws retryable references unavailable when countByHandle throws or returns invalid counts", async () => {
    const throwingHarness = createHarness();
    throwingHarness.references.failNext(new Error("database timeout"));
    const throwingSteps = createSimulatedMediaStepPort();

    const thrownError = await captureError(
      throwingHarness.workers.deleteFile(
        { provider: "cloudinary", handle: HANDLE },
        throwingSteps,
      ),
    );
    expectMediaPortError(
      thrownError,
      "references",
      "unavailable",
      "Failed to verify media references",
    );
    expect(throwingHarness.cloudinaryDeleter.calls).toEqual([]);

    for (const invalidCount of [-1, 1.5, Number.NaN]) {
      const harness = createHarness();
      const workers = createMediaWorkers({
        ...harness.deps,
        references: { countByHandle: async () => invalidCount },
      });
      const steps = createSimulatedMediaStepPort();

      const error = await captureError(
        workers.deleteFile({ provider: "cloudinary", handle: HANDLE }, steps),
      );
      expectMediaPortError(
        error,
        "references",
        "unavailable",
        "Failed to verify media references",
      );
      expect(harness.cloudinaryDeleter.calls).toEqual([]);
    }
  });

  it("maps Cloudinary ok and not found results to normalized outcomes", async () => {
    const okHarness = createHarness();
    const okSteps = createSimulatedMediaStepPort();

    const deleted = await okHarness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      okSteps,
    );
    expect(deleted).toEqual({ outcome: "deleted", provider: "cloudinary" });
    expect(okHarness.cloudinaryDeleter.calls).toEqual([
      { handle: HANDLE, options: { resourceType: "image" } },
    ]);
    expect(okHarness.references.calls).toEqual([HANDLE]);
    expect(okSteps.stepIds).toEqual(["media.delete-file:cloudinary"]);

    const absentHarness = createHarness();
    absentHarness.cloudinaryDeleter.queueResult({ result: "not found" });
    const absent = await absentHarness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      createSimulatedMediaStepPort(),
    );
    expect(absent).toEqual({
      outcome: "already_absent",
      provider: "cloudinary",
    });
  });

  it("throws retryable cloudinary rejected for unexpected or missing Cloudinary results", async () => {
    for (const result of [{ result: "error" }, {}, undefined]) {
      const harness = createHarness();
      harness.cloudinaryDeleter.queueResult(result);

      const error = await captureError(
        harness.workers.deleteFile(
          { provider: "cloudinary", handle: HANDLE },
          createSimulatedMediaStepPort(),
        ),
      );

      expectMediaPortError(
        error,
        "cloudinary",
        "rejected",
        "Cloudinary deletion rejected",
      );
    }
  });

  it("throws retryable cloudinary unavailable when the Cloudinary SDK throws", async () => {
    const harness = createHarness();
    const secret = "cloudinary-raw-secret";
    harness.cloudinaryDeleter.failNext(new Error(`boom ${secret}`));

    const error = await captureError(
      harness.workers.deleteFile(
        { provider: "cloudinary", handle: HANDLE },
        createSimulatedMediaStepPort(),
      ),
    );

    expectMediaPortError(
      error,
      "cloudinary",
      "unavailable",
      "Cloudinary deletion failed",
    );
    expect((error as Error).message).not.toContain(secret);
  });

  it("rethrows existing MediaPortError instances from provider adapters", async () => {
    const harness = createHarness();
    const original = new MediaPortError(
      "cloudinary",
      "rejected",
      "adapter rejected",
    );
    const workers = createMediaWorkers({
      ...harness.deps,
      cloudinaryDeleter: {
        destroy: async () => {
          throw original;
        },
      },
    });

    const error = await captureError(
      workers.deleteFile(
        { provider: "cloudinary", handle: HANDLE },
        createSimulatedMediaStepPort(),
      ),
    );

    expect(error).toBe(original);
  });

  it("forwards explicit Cloudinary resource types", async () => {
    const harness = createHarness();

    const result = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE, resourceType: "video" },
      createSimulatedMediaStepPort(),
    );

    expect(result).toEqual({ outcome: "deleted", provider: "cloudinary" });
    expect(harness.cloudinaryDeleter.calls).toEqual([
      { handle: HANDLE, options: { resourceType: "video" } },
    ]);
  });

  it("maps UploadThing success and non-success results", async () => {
    const successHarness = createHarness();
    const successSteps = createSimulatedMediaStepPort();

    const deleted = await successHarness.workers.deleteFile(
      { provider: "uploadthing", handle: "ut-file-key" },
      successSteps,
    );
    expect(deleted).toEqual({ outcome: "deleted", provider: "uploadthing" });
    expect(successHarness.uploadThingDeleter.calls).toEqual(["ut-file-key"]);
    expect(successHarness.cloudinaryDeleter.calls).toEqual([]);
    expect(successSteps.stepIds).toEqual(["media.delete-file:uploadthing"]);

    const rejectedHarness = createHarness();
    rejectedHarness.uploadThingDeleter.queueResult({ success: false });
    const rejectedError = await captureError(
      rejectedHarness.workers.deleteFile(
        { provider: "uploadthing", handle: "ut-file-key" },
        createSimulatedMediaStepPort(),
      ),
    );
    expectMediaPortError(
      rejectedError,
      "uploadthing",
      "rejected",
      "UploadThing deletion rejected",
    );
  });

  it("throws retryable uploadthing unavailable when the UploadThing SDK throws", async () => {
    const harness = createHarness();
    const secret = "uploadthing-raw-secret";
    harness.uploadThingDeleter.failNext(new Error(`boom ${secret}`));

    const error = await captureError(
      harness.workers.deleteFile(
        { provider: "uploadthing", handle: "ut-file-key" },
        createSimulatedMediaStepPort(),
      ),
    );

    expectMediaPortError(
      error,
      "uploadthing",
      "unavailable",
      "UploadThing deletion failed",
    );
    expect((error as Error).message).not.toContain(secret);
  });

  it("memoizes successful step outcomes across replays with one execution", async () => {
    const harness = createHarness();
    const steps = createSimulatedMediaStepPort();

    const first = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      steps,
    );
    const replay = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      steps,
    );

    expect(first).toEqual({ outcome: "deleted", provider: "cloudinary" });
    expect(replay).toEqual(first);
    expect(steps.runAttempts["media.delete-file:cloudinary"]).toBe(2);
    expect(steps.runCounts["media.delete-file:cloudinary"]).toBe(1);
    expect(harness.references.calls).toEqual([HANDLE]);
    expect(harness.cloudinaryDeleter.calls).toHaveLength(1);
  });

  it("does not memoize failures and re-runs reference checks fresh before retrying provider deletion", async () => {
    const harness = createHarness();
    const steps = createSimulatedMediaStepPort();
    harness.references.failNext(new Error("transient database outage"));

    const firstError = await captureError(
      harness.workers.deleteFile(
        { provider: "cloudinary", handle: HANDLE },
        steps,
      ),
    );
    expectMediaPortError(
      firstError,
      "references",
      "unavailable",
      "Failed to verify media references",
    );

    harness.references.add(HANDLE);
    const retry = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      steps,
    );

    expect(retry).toEqual({
      outcome: "skipped_referenced",
      provider: "cloudinary",
      references: 1,
    });
    expect(steps.runAttempts["media.delete-file:cloudinary"]).toBe(2);
    expect(steps.runCounts["media.delete-file:cloudinary"]).toBe(2);
    expect(harness.references.calls).toEqual([HANDLE, HANDLE]);
    expect(harness.cloudinaryDeleter.calls).toEqual([]);
  });

  it("re-runs provider deletion on retry after a failed remote deletion", async () => {
    const harness = createHarness();
    const steps = createSimulatedMediaStepPort();
    harness.cloudinaryDeleter.failNext(new Error("temporary outage"));

    const firstError = await captureError(
      harness.workers.deleteFile(
        { provider: "cloudinary", handle: HANDLE },
        steps,
      ),
    );
    expectMediaPortError(
      firstError,
      "cloudinary",
      "unavailable",
      "Cloudinary deletion failed",
    );

    const retry = await harness.workers.deleteFile(
      { provider: "cloudinary", handle: HANDLE },
      steps,
    );

    expect(retry).toEqual({ outcome: "deleted", provider: "cloudinary" });
    expect(steps.runAttempts["media.delete-file:cloudinary"]).toBe(2);
    expect(steps.runCounts["media.delete-file:cloudinary"]).toBe(2);
    expect(harness.references.calls).toEqual([HANDLE, HANDLE]);
    expect(harness.cloudinaryDeleter.calls).toHaveLength(2);
  });
});

describe("createSimulatedMediaStepPort", () => {
  it("memoizes resolved values only and never caches thrown errors", async () => {
    const steps = createSimulatedMediaStepPort();
    let calls = 0;

    const first = await steps.run("step-a", async () => {
      calls += 1;
      return "resolved";
    });
    const second = await steps.run("step-a", async () => {
      calls += 1;
      return "resolved-again";
    });
    expect(first).toBe("resolved");
    expect(second).toBe("resolved");
    expect(calls).toBe(1);

    let failingCalls = 0;
    const error = await captureError(
      steps.run("step-b", async () => {
        failingCalls += 1;
        throw new Error("transient");
      }),
    );
    expect(error).toBeInstanceOf(Error);
    const recovered = await steps.run("step-b", async () => {
      failingCalls += 1;
      return "recovered";
    });

    expect(recovered).toBe("recovered");
    expect(failingCalls).toBe(2);
    expect(steps.runAttempts["step-a"]).toBe(2);
    expect(steps.runCounts["step-a"]).toBe(1);
    expect(steps.runAttempts["step-b"]).toBe(2);
    expect(steps.runCounts["step-b"]).toBe(2);
    expect(steps.stepIds).toEqual(["step-a", "step-a", "step-b", "step-b"]);
  });
});
