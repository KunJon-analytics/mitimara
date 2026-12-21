import { describe, expect, it } from "vitest";

import { createSimulatedMediaStepPort } from "@/lib/media/testing";
import { MediaPortError } from "@/lib/media/types";
import { createMediaWorkers, mediaStepId } from "@/lib/media/workers";
import {
  HANDLE,
  captureError,
  createHarness,
  expectMediaPortError,
} from "./fixtures";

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
