import { describe, expect, it, vi } from "vitest";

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

  it("uses the trimmed client requestId instead of generating a new one", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "generated-should-not-be-used",
    });
    harness.store.setBalance("user-1", 10);

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "  client-req-1  ",
    });

    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "client-req-1",
    });
    expect(harness.store.rows.has("client-req-1")).toBe(true);
    expect(harness.store.rows.has("generated-should-not-be-used")).toBe(false);
    expect(harness.store.debitCount).toBe(1);
  });

  it("falls back to a generated request id when the client requestId is blank", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-generated",
    });
    harness.store.setBalance("user-1", 10);

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "   ",
    });

    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "req-generated",
    });
  });

  it("reuses an owned PENDING requestId without double-debiting or re-emitting", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-generated",
    });
    harness.store.setBalance("user-1", 10);

    const first = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-client",
    });
    const second = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-client",
    });

    expect(first).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "req-client",
    });
    expect(second).toEqual(first);
    expect(harness.store.getBalance("user-1")).toBe(8);
    expect(harness.store.debitCount).toBe(1);
    expect(harness.events.events).toHaveLength(1);
  });

  it("returns ready without re-debiting or emitting when a requestId is already COMPLETED", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.setBalance("user-1", 10);
    harness.store.seedRow({
      requestId: "req-done",
      userId: "user-1",
      status: "COMPLETED",
      latitude: 1.5,
      longitude: 2.5,
      debitKind: "points",
      pointsDebited: 2,
    });

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-done",
    });

    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is ready",
      requestId: "req-done",
    });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.debitCount).toBe(0);
    expect(harness.events.events).toHaveLength(0);
  });

  it("returns an explicit error when a requestId already FAILED", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.setBalance("user-1", 10);
    harness.store.seedRow({
      requestId: "req-failed",
      userId: "user-1",
      status: "FAILED",
      latitude: 1.5,
      longitude: 2.5,
      error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
    });

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-failed",
    });

    expect(result).toEqual({
      success: false,
      error: "This request already failed and was refunded. Please try again.",
    });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.debitCount).toBe(0);
    expect(harness.events.events).toHaveLength(0);
  });

  it("rejects another user's requestId as an invalid request ID", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.setBalance("user-1", 10);
    harness.store.seedRow({
      requestId: "req-owned",
      userId: "user-2",
      status: "PENDING",
      latitude: 1.5,
      longitude: 2.5,
    });

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-owned",
    });

    expect(result).toEqual({
      success: false,
      error: "Invalid request ID. Please try again.",
    });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.debitCount).toBe(0);
    expect(harness.events.events).toHaveLength(0);
  });

  it("rejects with a wait message before debiting when the pending cap is reached", async () => {
    const harness = createTestAiHarness({ cost: 2 });
    harness.store.setBalance("user-1", 10);
    for (const requestId of ["req-1", "req-2", "req-3"]) {
      harness.store.seedPending({
        requestId,
        userId: "user-1",
        latitude: 1.5,
        longitude: 2.5,
      });
    }

    const result = await harness.recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      requestId: "req-4",
    });

    expect(result).toEqual({
      success: false,
      error:
        "You already have too many recommendations generating. Please wait for one to finish.",
    });
    expect(harness.store.getBalance("user-1")).toBe(10);
    expect(harness.store.debitCount).toBe(0);
    expect(harness.events.events).toHaveLength(0);
  });

  it("honors a custom maxPending override on recommender deps", async () => {
    const store = createInMemoryTreeRecommendationStore();
    const events = createRecordingTreeRecommendationEvents();
    store.setBalance("user-1", 10);
    store.seedPending({
      requestId: "req-existing",
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });
    const recommender = createTreeRecommender({
      store,
      events,
      cost: 2,
      maxPending: 1,
    });

    const result = await recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: false,
      error:
        "You already have too many recommendations generating. Please wait for one to finish.",
    });
    expect(store.getBalance("user-1")).toBe(10);
    expect(store.debitCount).toBe(0);
    expect(events.events).toHaveLength(0);
  });

  it("logs dispatch and compensation failures with the persisted request id and error summary but no user id", async () => {
    const harness = createTestAiHarness({
      cost: 2,
      newRequestId: () => "req-comp-fail",
    });
    harness.store.setBalance("user-1", 10);
    harness.events.failNext(new Error("inngest unavailable"));
    harness.store.failNext("failAndRefund", new Error("db refund failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await harness.recommender.request({
        userId: "user-1",
        latitude: 1.5,
        longitude: 2.5,
      });

      expect(result).toEqual({
        success: false,
        error: "Failed to request tree recommendation",
      });
      expect(harness.store.rows.get("req-comp-fail")?.status).toBe("PENDING");
      expect(errorSpy).toHaveBeenCalledTimes(2);
      expect(errorSpy).toHaveBeenNthCalledWith(
        1,
        "Failed to dispatch tree recommendation event",
        "req-comp-fail",
        "Error: inngest unavailable",
      );
      expect(errorSpy).toHaveBeenNthCalledWith(
        2,
        "Failed to compensate tree recommendation request",
        "req-comp-fail",
        "Error: db refund failed",
      );
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(logged).not.toContain("user-1");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
