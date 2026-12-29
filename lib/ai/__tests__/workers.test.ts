import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { climateZoneFallback, SAFE_RECOMMENDATION_FAILURE_MESSAGE } from "@/lib/ai/rules";
import {
  aiStepId,
  createTreeRecommendationRecovery,
  createTreeRecommendationWorkers,
} from "@/lib/ai/workers";
import {
  createInMemoryTreeRecommendationStore,
  createMockFailingModel,
  createMockStructuredOutputModel,
  createSimulatedAiStepPort,
  createTestAiHarness,
  DEFAULT_TEST_RECOMMENDATION,
} from "@/lib/ai/testing";
import type { TreeRecommendationFields } from "@/lib/ai/types";

const capturedGenerateText = vi.hoisted(() => ({
  options: [] as Array<Record<string, unknown>>,
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    generateText: (async (
      options: Parameters<typeof actual.generateText>[0],
    ) => {
      capturedGenerateText.options.push(
        options as unknown as Record<string, unknown>,
      );
      return actual.generateText(options);
    }) as typeof actual.generateText,
  };
});

const PROCESS_STEP_IDS = [
  "ai.recommend:load",
  "ai.recommend:climate",
  "ai.recommend:generate",
  "ai.recommend:image",
  "ai.recommend:complete",
];

function makeFields(
  overrides: Partial<TreeRecommendationFields> = {},
): TreeRecommendationFields {
  return { ...DEFAULT_TEST_RECOMMENDATION, ...overrides };
}

describe("createTreeRecommendationWorkers.process", () => {
  it("uses the exact ai.recommend:* step ids and authoritative DB coordinates", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({
      recommendationModel: model,
      cost: 2,
    });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 12.34,
      longitude: -56.78,
    });
    harness.climate.setResult("Tropical");
    harness.images.setResult("https://images.unsplash.com/photo-123?w=800");

    const result = await harness.workers.process("req-1", harness.stepPort);

    const row = harness.store.rows.get("req-1");
    expect(row).toBeDefined();
    expect(result).toEqual({
      outcome: "completed",
      id: row?.id,
      imageUrl: "https://images.unsplash.com/photo-123?w=800",
    });
    expect(harness.stepPort.stepIds).toEqual(PROCESS_STEP_IDS);
    expect(harness.stepPort.stepIds).toEqual([
      aiStepId.load,
      aiStepId.climate,
      aiStepId.generate,
      aiStepId.image,
      aiStepId.complete,
    ]);
    expect(harness.climate.calls).toEqual([
      { latitude: 12.34, longitude: -56.78 },
    ]);
    expect(model.doGenerateCalls).toHaveLength(1);
    const promptText = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(promptText).toContain("12.34");
    expect(promptText).toContain("-56.78");
    expect(promptText).toContain("Tropical");
    expect(harness.images.calls).toEqual([
      DEFAULT_TEST_RECOMMENDATION.commonName,
    ]);
    expect(harness.store.completeCount).toBe(1);
    expect(row).toMatchObject({
      status: "COMPLETED",
      imageUrl: "https://images.unsplash.com/photo-123?w=800",
    });
    expect(row?.fields).toEqual(DEFAULT_TEST_RECOMMENDATION);
  });

  it("persists schema-validated fields parsed through generateText + Output.object", async () => {
    const fields = makeFields({
      commonName: "Baobab",
      scientificName: "Adansonia digitata",
      nativeToRegion: false,
    });
    const model = createMockStructuredOutputModel(fields);
    const harness = createTestAiHarness({ recommendationModel: model });
    harness.store.seedPending({
      requestId: "req-2",
      userId: "user-1",
      latitude: -1.29,
      longitude: 36.82,
    });
    harness.climate.setResult("Tropical");

    const result = await harness.workers.process("req-2", harness.stepPort);

    expect(result.outcome).toBe("completed");
    expect(harness.store.rows.get("req-2")?.fields).toEqual(fields);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("short-circuits missing and already-terminal rows before climate, LLM, or image calls", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({ recommendationModel: model });

    const missingSteps = createSimulatedAiStepPort();
    const missing = await harness.workers.process("missing", missingSteps);
    expect(missing).toEqual({ outcome: "skipped", reason: "not_found" });
    expect(missingSteps.stepIds).toEqual(["ai.recommend:load"]);

    for (const status of ["COMPLETED", "FAILED"] as const) {
      const requestId = `req-${status.toLowerCase()}`;
      harness.store.seedRow({
        requestId,
        userId: "user-1",
        status,
        latitude: 1,
        longitude: 2,
      });
      const steps = createSimulatedAiStepPort();
      const result = await harness.workers.process(requestId, steps);
      expect(result).toEqual({ outcome: "skipped", reason: "terminal" });
      expect(steps.stepIds).toEqual(["ai.recommend:load"]);
    }

    expect(harness.climate.calls).toHaveLength(0);
    expect(harness.images.calls).toHaveLength(0);
    expect(model.doGenerateCalls).toHaveLength(0);
    expect(harness.store.completeCount).toBe(0);
  });

  it("falls back to the latitude climate zone when the resolver throws or returns null", async () => {
    const throwingModel = createMockStructuredOutputModel(
      DEFAULT_TEST_RECOMMENDATION,
    );
    const throwingHarness = createTestAiHarness({
      recommendationModel: throwingModel,
    });
    throwingHarness.store.seedPending({
      requestId: "req-throw",
      userId: "user-1",
      latitude: 70,
      longitude: 10,
    });
    throwingHarness.climate.failNext(new Error("climate down"));

    const throwingResult = await throwingHarness.workers.process(
      "req-throw",
      createSimulatedAiStepPort(),
    );
    expect(throwingResult.outcome).toBe("completed");
    expect(
      JSON.stringify(throwingModel.doGenerateCalls[0].prompt),
    ).toContain(climateZoneFallback(70));

    const nullModel = createMockStructuredOutputModel(
      DEFAULT_TEST_RECOMMENDATION,
    );
    const nullHarness = createTestAiHarness({ recommendationModel: nullModel });
    nullHarness.store.seedPending({
      requestId: "req-null",
      userId: "user-1",
      latitude: -60,
      longitude: 10,
    });
    nullHarness.climate.setResult(null);

    const nullResult = await nullHarness.workers.process(
      "req-null",
      createSimulatedAiStepPort(),
    );
    expect(nullResult.outcome).toBe("completed");
    expect(
      JSON.stringify(nullModel.doGenerateCalls[0].prompt),
    ).toContain(climateZoneFallback(-60));
  });

  it("propagates LLM errors unchanged without premature FAILED or refund", async () => {
    const model = createMockFailingModel(new Error("llm boom"));
    const harness = createTestAiHarness({ recommendationModel: model, cost: 2 });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.store.setBalance("user-1", 8);

    const steps = createSimulatedAiStepPort();
    await expect(
      harness.workers.process("req-1", steps),
    ).rejects.toThrow("llm boom");

    expect(steps.stepIds).toEqual([
      "ai.recommend:load",
      "ai.recommend:climate",
      "ai.recommend:generate",
    ]);
    expect(steps.runCounts[aiStepId.generate]).toBe(1);
    expect(harness.store.rows.get("req-1")?.status).toBe("PENDING");
    expect(harness.store.rows.get("req-1")?.error).toBeNull();
    expect(harness.store.failRefundCount).toBe(0);
    expect(harness.store.refundedTotal).toBe(0);
    expect(harness.store.getBalance("user-1")).toBe(8);
    expect(harness.images.calls).toHaveLength(0);
  });

  it("runs the Unsplash image lookup before the single complete write", async () => {
    const harness = createTestAiHarness();
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.climate.setResult("Tropical");
    harness.images.setResult("https://images.unsplash.com/photo-123");

    const result = await harness.workers.process("req-1", harness.stepPort);

    expect(result).toEqual({
      outcome: "completed",
      id: harness.store.rows.get("req-1")?.id,
      imageUrl: "https://images.unsplash.com/photo-123",
    });
    const imageIndex = harness.timeline.indexOf("images:find");
    const completeIndex = harness.timeline.indexOf("store:complete");
    expect(imageIndex).toBeGreaterThanOrEqual(0);
    expect(completeIndex).toBeGreaterThan(imageIndex);
    expect(
      harness.timeline.filter((event) => event === "store:complete"),
    ).toHaveLength(1);
    expect(harness.store.completeCount).toBe(1);
  });

  it("completes with imageUrl null when the image is non-https or the lookup throws", async () => {
    const insecureHarness = createTestAiHarness();
    insecureHarness.store.seedPending({
      requestId: "req-insecure",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    insecureHarness.climate.setResult("Tropical");
    insecureHarness.images.setResult(
      "http://images.unsplash.com/photo-insecure",
    );

    const insecureResult = await insecureHarness.workers.process(
      "req-insecure",
      createSimulatedAiStepPort(),
    );

    expect(insecureResult.outcome).toBe("completed");
    if (insecureResult.outcome !== "completed") return;
    expect(insecureResult.imageUrl).toBeNull();
    expect(insecureHarness.store.rows.get("req-insecure")).toMatchObject({
      status: "COMPLETED",
      imageUrl: null,
    });
    expect(insecureHarness.store.completeCount).toBe(1);

    const throwingHarness = createTestAiHarness();
    throwingHarness.store.seedPending({
      requestId: "req-image-throw",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    throwingHarness.climate.setResult("Tropical");
    throwingHarness.images.failNext(new Error("unsplash down"));

    const throwingResult = await throwingHarness.workers.process(
      "req-image-throw",
      createSimulatedAiStepPort(),
    );

    expect(throwingResult.outcome).toBe("completed");
    if (throwingResult.outcome !== "completed") return;
    expect(throwingResult.imageUrl).toBeNull();
    expect(throwingHarness.store.rows.get("req-image-throw")).toMatchObject({
      status: "COMPLETED",
      imageUrl: null,
    });
    expect(throwingHarness.store.completeCount).toBe(1);
  });

  it("propagates load, complete, and fail-refund errors unchanged", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({ recommendationModel: model, cost: 2 });

    harness.store.failNext("getByRequestId", new Error("db load failed"));
    await expect(
      harness.workers.process("req-load", createSimulatedAiStepPort()),
    ).rejects.toThrow("db load failed");

    harness.store.seedPending({
      requestId: "req-complete",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.store.setBalance("user-1", 8);
    harness.store.failNext("complete", new Error("db complete failed"));
    const completeSteps = createSimulatedAiStepPort();
    await expect(
      harness.workers.process("req-complete", completeSteps),
    ).rejects.toThrow("db complete failed");

    expect(completeSteps.stepIds).toEqual(PROCESS_STEP_IDS);
    expect(harness.store.rows.get("req-complete")?.status).toBe("PENDING");
    expect(harness.store.failRefundCount).toBe(0);

    harness.store.failNext("failAndRefund", new Error("refund failed"));
    await expect(
      harness.workers.fail("req-complete", createSimulatedAiStepPort()),
    ).rejects.toThrow("refund failed");
    expect(harness.store.getBalance("user-1")).toBe(8);
  });
});

describe("createTreeRecommendationWorkers.fail", () => {
  it("refunds once under concurrent and repeated calls", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.store.setBalance("user-1", 8);

    const stepsA = createSimulatedAiStepPort();
    const stepsB = createSimulatedAiStepPort();
    const results = await Promise.all([
      harness.workers.fail("req-1", stepsA),
      harness.workers.fail("req-1", stepsB),
    ]);

    const outcomes = results.map((result) => result.outcome).sort();
    expect(outcomes).toEqual(["failed", "not_pending"]);
    expect(results.find((result) => result.outcome === "failed")).toEqual({
      outcome: "failed",
      refunded: 2,
    });
    expect(stepsA.stepIds).toEqual(["ai.recommend:fail-refund"]);
    expect(stepsA.stepIds).toEqual([aiStepId.failRefund]);
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.failRefundCount).toBe(1);
    expect(harness.store.refundedTotal).toBe(2);
    expect(harness.store.rows.get("req-1")).toMatchObject({
      status: "FAILED",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });

    const repeated = await harness.workers.fail(
      "req-1",
      createSimulatedAiStepPort(),
    );
    expect(repeated).toEqual({ outcome: "not_pending" });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.failRefundCount).toBe(1);
  });

  it("refunds a free supporter rec when called with free_rec refundKind", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.seedPending({
      requestId: "req-free",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.store.setBalance("user-1", 10);
    harness.store.setFreeAiRecs("user-1", 0);

    const result = await harness.workers.fail(
      "req-free",
      createSimulatedAiStepPort(),
      "free_rec",
    );

    expect(result).toEqual({ outcome: "failed", refunded: 0 });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.getFreeAiRecs("user-1")).toBe(1);
    expect(harness.store.freeRefundCount).toBe(1);
    expect(harness.store.refundedTotal).toBe(0);
    expect(harness.store.rows.get("req-free")).toMatchObject({
      status: "FAILED",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });
  });

  it("never refunds or overwrites a COMPLETED row", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.seedRow({
      requestId: "req-done",
      userId: "user-1",
      status: "COMPLETED",
      latitude: 1,
      longitude: 2,
      fields: DEFAULT_TEST_RECOMMENDATION,
      imageUrl: "https://images.unsplash.com/photo-1",
    });
    harness.store.setBalance("user-1", 8);

    const result = await harness.workers.fail(
      "req-done",
      createSimulatedAiStepPort(),
    );

    expect(result).toEqual({ outcome: "not_pending" });
    expect(harness.store.getBalance("user-1")).toBe(8);
    expect(harness.store.failRefundCount).toBe(0);
    expect(harness.store.refundedTotal).toBe(0);
    expect(harness.store.rows.get("req-done")).toMatchObject({
      status: "COMPLETED",
      error: null,
      imageUrl: "https://images.unsplash.com/photo-1",
    });
  });
});

describe("generateText hardening options", () => {
  beforeEach(() => {
    capturedGenerateText.options.length = 0;
  });

  it("enforces a 35s timeout, 2000 output tokens, and zero SDK retries by default", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({ recommendationModel: model });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.climate.setResult("Tropical");

    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    let result;
    try {
      result = await harness.workers.process("req-1", harness.stepPort);
      expect(timeoutSpy).toHaveBeenCalledWith(35_000);
    } finally {
      timeoutSpy.mockRestore();
    }

    expect(result.outcome).toBe("completed");
    const options = capturedGenerateText.options.at(-1);
    expect(options?.maxOutputTokens).toBe(2_000);
    expect(options?.maxRetries).toBe(0);
    expect(options?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doGenerateCalls[0]?.maxOutputTokens).toBe(2_000);
    expect(model.doGenerateCalls[0]?.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it("honors dependency overrides for maxOutputTokens, maxRetries, and generationTimeoutMs", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({ recommendationModel: model });
    harness.store.seedPending({
      requestId: "req-override",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.climate.setResult("Tropical");
    const workers = createTreeRecommendationWorkers({
      store: harness.store,
      model,
      climate: harness.climate,
      images: harness.images,
      cost: 2,
      maxOutputTokens: 777,
      maxRetries: 2,
      generationTimeoutMs: 1_500,
    });

    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    let result;
    try {
      result = await workers.process(
        "req-override",
        createSimulatedAiStepPort(),
      );
      expect(timeoutSpy).toHaveBeenCalledWith(1_500);
    } finally {
      timeoutSpy.mockRestore();
    }

    expect(result.outcome).toBe("completed");
    const options = capturedGenerateText.options.at(-1);
    expect(options?.maxOutputTokens).toBe(777);
    expect(options?.maxRetries).toBe(2);
    expect(options?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(model.doGenerateCalls[0]?.maxOutputTokens).toBe(777);
  });
});

describe("createTreeRecommendationRecovery", () => {
  const NOW = new Date("2026-12-29T12:00:00.000Z");
  const minutesAgo = (minutes: number) =>
    new Date(NOW.getTime() - minutes * 60_000);

  it("refunds persisted POINTS without relying on or passing refundKind", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    store.seedPending({
      requestId: "req-points",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 5,
    });
    store.setBalance("user-1", 8);
    const failSpy = vi.spyOn(store, "failAndRefund");
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });
    const steps = createSimulatedAiStepPort();

    const result = await recovery.fail("req-points", steps);

    expect(result).toEqual({ outcome: "failed", refunded: 5 });
    expect(store.getBalance("user-1")).toBe(13);
    expect(steps.stepIds).toEqual([aiStepId.failRefund]);
    expect(failSpy).toHaveBeenCalledWith({
      requestId: "req-points",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
      refund: 2,
    });
    const [payload] = failSpy.mock.calls[0] ?? [];
    expect(payload).not.toHaveProperty("refundKind");
  });

  it("refunds persisted FREE_CREDIT without relying on or passing refundKind", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    store.seedPending({
      requestId: "req-free",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "free_rec",
      pointsDebited: 0,
    });
    store.setBalance("user-1", 8);
    store.setFreeAiRecs("user-1", 0);
    const failSpy = vi.spyOn(store, "failAndRefund");
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });

    const result = await recovery.fail(
      "req-free",
      createSimulatedAiStepPort(),
    );

    expect(result).toEqual({ outcome: "failed", refunded: 0 });
    expect(store.getFreeAiRecs("user-1")).toBe(1);
    expect(store.getBalance("user-1")).toBe(8);
    expect(failSpy).toHaveBeenCalledWith({
      requestId: "req-free",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
      refund: 2,
    });
    const [payload] = failSpy.mock.calls[0] ?? [];
    expect(payload).not.toHaveProperty("refundKind");
  });

  it("expires stale PENDING rows using persisted refund state while leaving fresh and COMPLETED rows alone", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    store.seedPending({
      requestId: "stale-free",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "free_rec",
      pointsDebited: 0,
      recommendedAt: minutesAgo(20),
    });
    store.seedPending({
      requestId: "stale-points",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 4,
      recommendedAt: minutesAgo(25),
    });
    store.seedPending({
      requestId: "fresh",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 2,
      recommendedAt: minutesAgo(5),
    });
    store.seedRow({
      requestId: "done",
      userId: "user-2",
      status: "COMPLETED",
      latitude: 1,
      longitude: 2,
      fields: DEFAULT_TEST_RECOMMENDATION,
      imageUrl: "https://images.unsplash.com/photo-1",
      debitKind: "points",
      pointsDebited: 2,
      recommendedAt: minutesAgo(60),
    });
    store.setBalance("user-1", 10);
    store.setBalance("user-2", 10);
    store.setFreeAiRecs("user-1", 0);
    const failSpy = vi.spyOn(store, "failAndRefund");
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });
    const steps = createSimulatedAiStepPort();

    const result = await recovery.expireStalePending(steps, {
      now: NOW,
      staleAfterMinutes: 15,
    });

    expect(result).toEqual({
      scanned: 2,
      expired: 2,
      skipped: 0,
      failed: 0,
      refundedPoints: 4,
    });
    expect(store.getBalance("user-1")).toBe(14);
    expect(store.getFreeAiRecs("user-1")).toBe(1);
    expect(store.rows.get("stale-free")).toMatchObject({
      status: "FAILED",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });
    expect(store.rows.get("stale-points")).toMatchObject({
      status: "FAILED",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });
    expect(store.rows.get("fresh")?.status).toBe("PENDING");
    expect(store.rows.get("done")).toMatchObject({
      status: "COMPLETED",
      error: null,
      imageUrl: "https://images.unsplash.com/photo-1",
    });
    expect(store.getBalance("user-2")).toBe(10);
    expect(store.failRefundCount).toBe(2);
    expect(failSpy).toHaveBeenCalledTimes(2);
    for (const [payload] of failSpy.mock.calls) {
      expect(payload).not.toHaveProperty("refundKind");
      expect(payload).toMatchObject({
        error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
        refund: 2,
      });
    }
    expect(steps.stepIds).toEqual([
      aiStepId.expireStaleList,
      `${aiStepId.expireStaleFail}:stale-points`,
      `${aiStepId.expireStaleFail}:stale-free`,
    ]);
  });

  it("counts rows that are no longer PENDING as skipped without overwriting them", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    store.seedRow({
      requestId: "done",
      userId: "user-1",
      status: "COMPLETED",
      latitude: 1,
      longitude: 2,
      fields: DEFAULT_TEST_RECOMMENDATION,
      imageUrl: "https://images.unsplash.com/photo-1",
      debitKind: "points",
      pointsDebited: 2,
      recommendedAt: minutesAgo(30),
    });
    store.setBalance("user-1", 8);
    vi.spyOn(store, "listStalePendingRequestIds").mockResolvedValue(["done"]);
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });

    const result = await recovery.expireStalePending(
      createSimulatedAiStepPort(),
    );

    expect(result).toEqual({
      scanned: 1,
      expired: 0,
      skipped: 1,
      failed: 0,
      refundedPoints: 0,
    });
    expect(store.rows.get("done")).toMatchObject({
      status: "COMPLETED",
      error: null,
      imageUrl: "https://images.unsplash.com/photo-1",
    });
    expect(store.getBalance("user-1")).toBe(8);
    expect(store.failRefundCount).toBe(0);
  });

  it("isolates per-row errors so one poison row never wedges subsequent stale rows", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    store.seedPending({
      requestId: "poison-row",
      userId: "user-secret-1",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 2,
      recommendedAt: minutesAgo(30),
    });
    store.seedPending({
      requestId: "healthy-row",
      userId: "user-2",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 3,
      recommendedAt: minutesAgo(20),
    });
    store.setBalance("user-secret-1", 10);
    store.setBalance("user-2", 10);
    store.failNext("failAndRefund", new Error("poison db row"));
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const steps = createSimulatedAiStepPort();
      const result = await recovery.expireStalePending(steps, { now: NOW });

      expect(result).toEqual({
        scanned: 2,
        expired: 1,
        skipped: 0,
        failed: 1,
        refundedPoints: 3,
      });
      expect(store.rows.get("poison-row")?.status).toBe("PENDING");
      expect(store.rows.get("healthy-row")?.status).toBe("FAILED");
      expect(store.getBalance("user-secret-1")).toBe(10);
      expect(store.getBalance("user-2")).toBe(13);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = errorSpy.mock.calls.flat().map(String).join(" ");
      expect(logged).toContain("poison-row");
      expect(logged).toContain("poison db row");
      expect(logged).not.toContain("user-secret-1");
      expect(steps.stepIds).toEqual([
        aiStepId.expireStaleList,
        `${aiStepId.expireStaleFail}:poison-row`,
        `${aiStepId.expireStaleFail}:healthy-row`,
      ]);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("sanitizes invalid limit and staleAfterMinutes values and defaults to 50 rows and 15 minutes", async () => {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    const listSpy = vi
      .spyOn(store, "listStalePendingRequestIds")
      .mockResolvedValue([]);
    const recovery = createTreeRecommendationRecovery({
      store,
      cost: 2,
      now: () => NOW,
    });

    const cases = [
      {
        limit: Number.NaN,
        staleAfterMinutes: Number.NaN,
        expectedLimit: 50,
        expectedMinutes: 15,
      },
      {
        limit: 0,
        staleAfterMinutes: 0,
        expectedLimit: 50,
        expectedMinutes: 15,
      },
      {
        limit: -5,
        staleAfterMinutes: -1,
        expectedLimit: 50,
        expectedMinutes: 15,
      },
      {
        limit: Number.POSITIVE_INFINITY,
        staleAfterMinutes: Number.POSITIVE_INFINITY,
        expectedLimit: 50,
        expectedMinutes: 15,
      },
      {
        limit: 0.5,
        staleAfterMinutes: 0.5,
        expectedLimit: 50,
        expectedMinutes: 0.5,
      },
      {
        limit: 12.9,
        staleAfterMinutes: 2.5,
        expectedLimit: 12,
        expectedMinutes: 2.5,
      },
    ] as const;

    for (const testCase of cases) {
      await recovery.expireStalePending(createSimulatedAiStepPort(), {
        now: NOW,
        limit: testCase.limit,
        staleAfterMinutes: testCase.staleAfterMinutes,
      });
      const [cutoff, limit] = listSpy.mock.calls.at(-1) ?? [];
      expect(limit, `limit ${testCase.limit}`).toBe(testCase.expectedLimit);
      expect(cutoff).toBeInstanceOf(Date);
      expect(cutoff?.getTime()).toBe(
        NOW.getTime() - testCase.expectedMinutes * 60_000,
      );
    }

    await recovery.expireStalePending(createSimulatedAiStepPort());
    const [defaultCutoff, defaultLimit] = listSpy.mock.calls.at(-1) ?? [];
    expect(defaultLimit).toBe(50);
    expect(defaultCutoff?.getTime()).toBe(NOW.getTime() - 15 * 60_000);
  });

  it("delegates expireStalePending through createTreeRecommendationWorkers", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.seedPending({
      requestId: "req-stale",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
      debitKind: "points",
      pointsDebited: 2,
      recommendedAt: new Date(Date.now() - 20 * 60_000),
    });
    harness.store.setBalance("user-1", 10);

    const result = await harness.workers.expireStalePending(
      createSimulatedAiStepPort(),
      { staleAfterMinutes: 15 },
    );

    expect(result).toEqual({
      scanned: 1,
      expired: 1,
      skipped: 0,
      failed: 0,
      refundedPoints: 2,
    });
    expect(harness.store.getBalance("user-1")).toBe(12);
  });
});

describe("AiStepPort replay memoization", () => {
  it("memoizes successful steps on replay without re-running external calls", async () => {
    const model = createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
    const harness = createTestAiHarness({ recommendationModel: model });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.climate.setResult("Tropical");
    harness.images.setResult("https://images.unsplash.com/photo-1");

    const steps = createSimulatedAiStepPort();
    const first = await harness.workers.process("req-1", steps);
    const second = await harness.workers.process("req-1", steps);

    expect(second).toEqual(first);
    expect(steps.runCounts).toEqual({
      [aiStepId.load]: 1,
      [aiStepId.climate]: 1,
      [aiStepId.generate]: 1,
      [aiStepId.image]: 1,
      [aiStepId.complete]: 1,
    });
    for (const id of PROCESS_STEP_IDS) {
      expect(steps.runAttempts[id]).toBe(2);
    }
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(harness.climate.calls).toHaveLength(1);
    expect(harness.images.calls).toHaveLength(1);
    expect(harness.store.completeCount).toBe(1);
  });

  it("does not memoize throwing steps so a replay retries generation", async () => {
    let attempts = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("transient model failure");
        }
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(DEFAULT_TEST_RECOMMENDATION),
            },
          ],
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: {
              total: 10,
              noCache: 10,
              cacheRead: undefined,
              cacheWrite: undefined,
            },
            outputTokens: {
              total: 20,
              text: 20,
              reasoning: undefined,
            },
          },
          warnings: [],
        };
      },
    });
    const harness = createTestAiHarness({ recommendationModel: model });
    harness.store.seedPending({
      requestId: "req-1",
      userId: "user-1",
      latitude: 1,
      longitude: 2,
    });
    harness.climate.setResult("Tropical");
    harness.images.setResult(null);

    const steps = createSimulatedAiStepPort();
    await expect(
      harness.workers.process("req-1", steps),
    ).rejects.toThrow("transient model failure");

    expect(steps.runAttempts[aiStepId.generate]).toBe(1);
    expect(steps.runCounts[aiStepId.generate]).toBe(1);
    expect(harness.store.failRefundCount).toBe(0);

    const second = await harness.workers.process("req-1", steps);

    expect(second.outcome).toBe("completed");
    expect(steps.runAttempts[aiStepId.load]).toBe(2);
    expect(steps.runCounts[aiStepId.load]).toBe(1);
    expect(steps.runAttempts[aiStepId.climate]).toBe(2);
    expect(steps.runCounts[aiStepId.climate]).toBe(1);
    expect(steps.runAttempts[aiStepId.generate]).toBe(2);
    expect(steps.runCounts[aiStepId.generate]).toBe(2);
    expect(harness.climate.calls).toHaveLength(1);
    expect(harness.store.completeCount).toBe(1);
  });
});
