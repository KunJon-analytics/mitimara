import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { createTreeRecommender } from "@/lib/ai/recommender";
import {
  buildTreeRecommendationEventId,
  climateZoneFallback,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
} from "@/lib/ai/rules";
import { aiStepId } from "@/lib/ai/workers";
import {
  createInMemoryTreeRecommendationStore,
  createMockFailingModel,
  createMockStructuredOutputModel,
  createRecordingTreeRecommendationEvents,
  createSimulatedAiStepPort,
  createTestAiHarness,
  DEFAULT_TEST_RECOMMENDATION,
} from "@/lib/ai/testing";
import type { TreeRecommendationFields } from "@/lib/ai/types";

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

describe("createTreeRecommender", () => {
  it("atomically debits points, creates a PENDING row, and dispatches a deterministic event", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-123",
    });
    harness.store.setBalance("user-1", 10);

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "req-123",
    });
    expect(harness.store.getBalance("user-1")).toBe(8);
    expect(harness.store.debitCount).toBe(1);
    expect(harness.store.rows.get("req-123")).toMatchObject({
      requestId: "req-123",
      userId: "user-1",
      status: "PENDING",
      latitude: 1.5,
      longitude: 2.5,
      error: null,
    });
    expect(harness.events.events).toEqual([
      {
        id: buildTreeRecommendationEventId("req-123"),
        name: "tree.recommendation.requested",
        data: {
          requestId: "req-123",
          latitude: 1.5,
          longitude: 2.5,
        },
      },
    ]);
    expect(JSON.stringify(harness.events.events[0])).not.toContain("user-1");
  });

  it("returns Insufficient points with zero rows and zero events", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-insufficient",
    });
    harness.store.setBalance("user-1", 1);

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: false,
      error: "Insufficient points",
    });
    expect(harness.store.rows.size).toBe(0);
    expect(harness.store.getBalance("user-1")).toBe(1);
    expect(harness.store.debitCount).toBe(0);
    expect(harness.store.insufficientDebitCount).toBe(1);
    expect(harness.events.events).toHaveLength(0);
  });

  it("compensates with FAILED, a sanitized message, and exactly one refund when dispatch throws", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-dispatch-fail",
    });
    harness.store.setBalance("user-1", 10);
    harness.events.failNext(new Error("inngest unavailable"));

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: false,
      error: "Failed to request tree recommendation",
    });
    expect(harness.store.rows.get("req-dispatch-fail")).toMatchObject({
      status: "FAILED",
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.failRefundCount).toBe(1);
    expect(harness.store.refundedTotal).toBe(2);
    expect(harness.events.events).toHaveLength(0);
  });

  it("generates a request id when no newRequestId factory is supplied", async () => {
    const store = createInMemoryTreeRecommendationStore();
    const events = createRecordingTreeRecommendationEvents();
    store.setBalance("user-1", 10);
    const recommender = createTreeRecommender({ store, events, cost: 2 });

    const result = await recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(store.rows.has(result.requestId)).toBe(true);
  });
});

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
