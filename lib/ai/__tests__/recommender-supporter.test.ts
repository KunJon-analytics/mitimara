import { describe, expect, it, vi } from "vitest";

import { createPrismaTreeRecommendationStore } from "@/lib/ai/adapters";
import { createTreeRecommender } from "@/lib/ai/recommender";
import {
  createInMemoryTreeRecommendationStore,
  createRecordingTreeRecommendationEvents,
} from "@/lib/ai/testing";
import { AiPortError } from "@/lib/ai/types";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

type Tx = {
  user: {
    update: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  treeRecommendation: {
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
  };
};

function createFakeStorePrisma(tx: Tx) {
  const prisma = {
    $transaction: vi.fn(
      async <T>(fn: (client: Tx) => Promise<T>): Promise<T> => fn(tx),
    ),
    treeRecommendation: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
  };
  return prisma as never;
}

function createFakeTx(
  overrides: Readonly<{
    updateMany?: ReturnType<typeof vi.fn>;
    update?: ReturnType<typeof vi.fn>;
    create?: ReturnType<typeof vi.fn>;
    txUpdateMany?: ReturnType<typeof vi.fn>;
    txFindUnique?: ReturnType<typeof vi.fn>;
    count?: ReturnType<typeof vi.fn>;
  }> = {},
): Tx {
  return {
    user: {
      update: overrides.update ?? vi.fn(async () => ({ id: "user-1" })),
      updateMany:
        overrides.updateMany ?? vi.fn(async () => ({ count: 0 })),
    },
    treeRecommendation: {
      create: overrides.create ?? vi.fn(async () => ({ id: "row-1" })),
      updateMany: overrides.txUpdateMany ?? vi.fn(async () => ({ count: 0 })),
      findUnique: overrides.txFindUnique ?? vi.fn(async () => null),
      count: overrides.count ?? vi.fn(async () => 0),
    },
  };
}

describe("supporter free AI recommendations — Prisma persistence adapter", () => {
  it("consumes one freeAiRecsRemaining with zero point debit for active supporters", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const pointsDebit = vi.fn(async () => ({ id: "user-1" }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createFakeTx({ updateMany, update: pointsDebit, create });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-free",
      latitude: 1.5,
      longitude: 2.5,
      cost: 2,
    });

    expect(result).toEqual({
      outcome: "created",
      requestId: "req-free",
      debitKind: "free_rec",
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: "user-1",
        supporterUntil: { gt: NOW },
        freeAiRecsRemaining: { gt: 0 },
      },
      data: { freeAiRecsRemaining: { decrement: 1 } },
    });
    expect(pointsDebit).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        requestId: "req-free",
        status: "PENDING",
        latitude: 1.5,
        longitude: 2.5,
        debitKind: "FREE_CREDIT",
        pointsDebited: 0,
      },
    });
  });

  it("falls back to a 2-point debit once free recs are exhausted or the supporter expired", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const pointsDebit = vi.fn(async () => ({ id: "user-1" }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createFakeTx({ updateMany, update: pointsDebit, create });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-paid",
      latitude: 1.5,
      longitude: 2.5,
      cost: 2,
    });

    expect(result).toEqual({
      outcome: "created",
      requestId: "req-paid",
      debitKind: "points",
    });
    expect(pointsDebit).toHaveBeenCalledWith({
      where: { id: "user-1", points: { gte: 2 } },
      data: { points: { decrement: 2 } },
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        requestId: "req-paid",
        status: "PENDING",
        latitude: 1.5,
        longitude: 2.5,
        debitKind: "POINTS",
        pointsDebited: 2,
      },
    });
  });

  it("returns insufficient_points when both free recs and points are unavailable", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const pointsDebit = vi.fn(async () => {
      throw Object.assign(new Error("Record not found"), { code: "P2025" });
    });
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createFakeTx({ updateMany, update: pointsDebit, create });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-none",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      }),
    ).resolves.toEqual({ outcome: "insufficient_points" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refunds a free rec instead of points when failAndRefund uses refundKind free_rec", async () => {
    const txUpdateMany = vi.fn(async () => ({ count: 1 }));
    const txFindUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createFakeTx({
      txUpdateMany,
      txFindUnique,
      update: userUpdate,
    });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
      refundKind: "free_rec",
    });

    expect(result).toEqual({ outcome: "failed", refunded: 0 });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { freeAiRecsRemaining: { increment: 1 } },
    });
  });

  it("defaults failAndRefund to a points refund when refundKind is omitted", async () => {
    const txUpdateMany = vi.fn(async () => ({ count: 1 }));
    const txFindUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createFakeTx({
      txUpdateMany,
      txFindUnique,
      update: userUpdate,
    });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
    });

    expect(result).toEqual({ outcome: "failed", refunded: 2 });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 2 } },
    });
  });

  it("uses persisted POINTS and pointsDebited over a mismatched refundKind free_rec", async () => {
    const txUpdateMany = vi.fn(async () => ({ count: 1 }));
    const txFindUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: "POINTS",
      pointsDebited: 2,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createFakeTx({
      txUpdateMany,
      txFindUnique,
      update: userUpdate,
    });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 99,
      refundKind: "free_rec",
    });

    expect(result).toEqual({ outcome: "failed", refunded: 2 });
    expect(userUpdate).toHaveBeenCalledTimes(1);
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 2 } },
    });
  });

  it("uses persisted FREE_CREDIT over a mismatched refundKind points", async () => {
    const txUpdateMany = vi.fn(async () => ({ count: 1 }));
    const txFindUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: "FREE_CREDIT",
      pointsDebited: 0,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createFakeTx({
      txUpdateMany,
      txFindUnique,
      update: userUpdate,
    });
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
      refundKind: "points",
    });

    expect(result).toEqual({ outcome: "failed", refunded: 0 });
    expect(userUpdate).toHaveBeenCalledTimes(1);
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { freeAiRecsRemaining: { increment: 1 } },
    });
  });

  it("rejects empty request ids before touching the user update", async () => {
    const tx = createFakeTx();
    const store = createPrismaTreeRecommendationStore(
      createFakeStorePrisma(tx),
      { now: () => NOW },
    );

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "  ",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      }),
    ).rejects.toBeInstanceOf(AiPortError);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});

describe("treeRecommender.request supporter free recs", () => {
  function setup() {
    const store = createInMemoryTreeRecommendationStore({ now: () => NOW });
    const events = createRecordingTreeRecommendationEvents();
    let seq = 0;
    const recommender = createTreeRecommender({
      store,
      events,
      cost: 2,
      newRequestId: () => {
        seq += 1;
        return `req-${seq}`;
      },
    });
    return { store, events, recommender };
  }

  it("consumes one free rec with zero point debit for active supporters", async () => {
    const { store, events, recommender } = setup();
    store.setSupporter("user-1", new Date(NOW.getTime() + DAY_MS));
    store.setFreeAiRecs("user-1", 1);
    store.setBalance("user-1", 0);

    const result = await recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "req-1",
    });
    expect(store.getFreeAiRecs("user-1")).toBe(0);
    expect(store.getBalance("user-1")).toBe(0);
    expect(store.freeDebitCount).toBe(1);
    expect(store.debitCount).toBe(0);
    expect(events.events).toHaveLength(1);
    expect(events.events[0]?.data).toMatchObject({
      requestId: "req-1",
      debitKind: "free_rec",
    });
  });

  it("falls back to 2 points after free recs are exhausted", async () => {
    const { store, events, recommender } = setup();
    store.setSupporter("user-1", new Date(NOW.getTime() + DAY_MS));
    store.setFreeAiRecs("user-1", 0);
    store.setBalance("user-1", 10);

    await expect(
      recommender.request({
        userId: "user-1",
        latitude: 1.5,
        longitude: 2.5,
      }),
    ).resolves.toMatchObject({ success: true, requestId: "req-1" });

    expect(store.getBalance("user-1")).toBe(8);
    expect(store.debitCount).toBe(1);
    expect(store.freeDebitCount).toBe(0);
    expect(events.events[0]?.data).toMatchObject({ debitKind: "points" });
  });

  it("falls back to points when the supporter subscription expired", async () => {
    const { store, recommender } = setup();
    store.setSupporter("user-1", new Date(NOW.getTime() - 1));
    store.setFreeAiRecs("user-1", 3);
    store.setBalance("user-1", 10);

    await expect(
      recommender.request({
        userId: "user-1",
        latitude: 1.5,
        longitude: 2.5,
      }),
    ).resolves.toMatchObject({ success: true });

    expect(store.getFreeAiRecs("user-1")).toBe(3);
    expect(store.getBalance("user-1")).toBe(8);
  });

  it("refunds the free rec (not points) when event emit fails", async () => {
    const { store, events, recommender } = setup();
    store.setSupporter("user-1", new Date(NOW.getTime() + DAY_MS));
    store.setFreeAiRecs("user-1", 1);
    store.setBalance("user-1", 10);
    events.failNext(new Error("inngest unavailable"));

    const result = await recommender.request({
      userId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
    });

    expect(result).toEqual({
      success: false,
      error: "Failed to request tree recommendation",
    });
    expect(store.getFreeAiRecs("user-1")).toBe(1);
    expect(store.getBalance("user-1")).toBe(10);
    expect(store.rows.get("req-1")).toMatchObject({
      status: "FAILED",
    });
    expect(store.freeRefundCount).toBe(1);
  });
});
