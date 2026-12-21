
import { describe, expect, it, vi } from "vitest";

import { createTestMediaHarness } from "@/lib/media/testing";
import { createTreeLifecycle, createTreePolicing } from "@/lib/trees/core";
import {
  createInMemoryTreeStores,
  createRecordingTreeEvents,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import type { TreeDeps } from "@/lib/trees/types";

import { ADMIN, NOW, PLANTER, makeUser } from "./fixtures";

describe("error handling", () => {
  it("invokes onEventError and still returns ok when post-commit event emission fails", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
    });
    const error = new Error("event stream down");
    harness.events.failNext(error);

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result.ok).toBe(true);
    expect(harness.eventErrors).toEqual([
      { error, eventName: "tree/tree.planted" },
    ]);
    expect(harness.stores.trees.size).toBe(1);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("invokes onEventError and still returns ok when revalidateApp fails", async () => {
    const onEventError = vi.fn();
    const revalidateError = new Error("revalidate failed");
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
      onEventError,
      revalidateApp: async () => {
        throw revalidateError;
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result.ok).toBe(true);
    expect(onEventError).toHaveBeenCalledWith(
      revalidateError,
      "tree/tree.planted",
    );
    expect(harness.eventErrors).toEqual([
      { error: revalidateError, eventName: "tree/tree.planted" },
    ]);
    expect(harness.stores.trees.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("maps thrown store failures to provider_unavailable 503 retryable", async () => {
    const stores = createInMemoryTreeStores();
    const events = createRecordingTreeEvents();
    const config = { appUrl: "https://app.example.test", siteName: "MitiMara" };
    const failingDeps: TreeDeps = {
      stores: {
        ...stores.ports,
        lifecycle: {
          ...stores.ports.lifecycle,
          createTree: async () => {
            throw new Error("database down");
          },
        },
        policing: {
          ...stores.ports.policing,
          resolveReport: async () => {
            throw new Error("database down");
          },
        },
      },
      events,
      config,
      media: createTestMediaHarness({ config: { cloudinaryCloudName: "demo" } })
        .storage,
      now: () => NOW,
    };

    const lifecycle = createTreeLifecycle(failingDeps);
    const policing = createTreePolicing(failingDeps);

    expect(
      await lifecycle.createTree(PLANTER, { latitude: 1, longitude: 2 }),
    ).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
    expect(
      await policing.resolveReport(ADMIN, {
        reportId: "report-1",
        resolution: "DECLINED",
        notes: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
  });
});
