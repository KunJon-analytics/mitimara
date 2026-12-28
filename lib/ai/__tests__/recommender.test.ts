import { describe, expect, it } from "vitest";

import { createTreeRecommender } from "@/lib/ai/recommender";
import {
  buildTreeRecommendationEventId,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
} from "@/lib/ai/rules";
import {
  createInMemoryTreeRecommendationStore,
  createRecordingTreeRecommendationEvents,
  createTestAiHarness,
} from "@/lib/ai/testing";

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
          debitKind: "points",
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
