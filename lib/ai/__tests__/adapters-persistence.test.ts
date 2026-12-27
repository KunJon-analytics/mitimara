import { describe, expect, it, vi } from "vitest";

import {
  createInngestAiStepPort,
  createInngestTreeRecommendationEvents,
  createPrismaTreeRecommendationStore,
} from "@/lib/ai/adapters";
import { DEFAULT_TEST_RECOMMENDATION } from "@/lib/ai/testing";
import {
  AiPortError,
  type TreeRecommendationEvent,
  type TreeRecommendationFields,
} from "@/lib/ai/types";

function prismaNotFoundError(): Error & { code: string } {
  return Object.assign(new Error("Record not found"), { code: "P2025" });
}

type TreeStorePrisma = Parameters<
  typeof createPrismaTreeRecommendationStore
>[0];
type TreeStoreTx = Parameters<
  Parameters<TreeStorePrisma["$transaction"]>[0]
>[0];

function createTx(
  overrides: Readonly<{
    update?: TreeStoreTx["user"]["update"];
    userUpdateMany?: TreeStoreTx["user"]["updateMany"];
    create?: TreeStoreTx["treeRecommendation"]["create"];
    updateMany?: TreeStoreTx["treeRecommendation"]["updateMany"];
    findUnique?: TreeStoreTx["treeRecommendation"]["findUnique"];
  }> = {},
): TreeStoreTx {
  return {
    user: {
      update: overrides.update ?? vi.fn(async () => ({ id: "user-1" })),
      updateMany:
        overrides.userUpdateMany ?? vi.fn(async () => ({ count: 0 })),
    },
    treeRecommendation: {
      create: overrides.create ?? vi.fn(async () => ({ id: "row-1" })),
      updateMany: overrides.updateMany ?? vi.fn(async () => ({ count: 0 })),
      findUnique: overrides.findUnique ?? vi.fn(async () => null),
    },
  };
}

function createStorePrisma(
  tx: TreeStoreTx,
  findUnique?: TreeStorePrisma["treeRecommendation"]["findUnique"],
) {
  const transactionCalls = vi.fn();
  async function transaction<T>(
    fn: (client: TreeStoreTx) => Promise<T>,
  ): Promise<T> {
    transactionCalls();
    return fn(tx);
  }
  const prisma: TreeStorePrisma = {
    $transaction: transaction,
    treeRecommendation: {
      findUnique: findUnique ?? vi.fn(async () => null),
    },
  };
  return { prisma, $transaction: transactionCalls };
}

describe("createPrismaTreeRecommendationStore", () => {
  it("debits conditionally and creates a PENDING row inside one transaction", async () => {
    const update = vi.fn(async () => ({ id: "user-1" }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ update, create });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 6.5,
      longitude: 3.4,
      cost: 2,
    });

    expect(result).toEqual({
      outcome: "created",
      requestId: "req-1",
      debitKind: "points",
    });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1", points: { gte: 2 } },
      data: { points: { decrement: 2 } },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        requestId: "req-1",
        status: "PENDING",
        latitude: 6.5,
        longitude: 3.4,
      },
    });
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("maps P2025 from the conditional debit to insufficient_points without creating a row", async () => {
    const update = vi.fn(async () => {
      throw prismaNotFoundError();
    });
    const userUpdateMany = vi.fn(async () => ({ count: 0 }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ update, create, userUpdateMany });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 0,
      longitude: 0,
      cost: 2,
    });

    expect(result).toEqual({ outcome: "insufficient_points" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it("rethrows non-P2025 debit errors", async () => {
    const update = vi.fn(async () => {
      throw new Error("connection lost");
    });
    const tx = createTx({ update });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 0,
        longitude: 0,
        cost: 2,
      }),
    ).rejects.toThrow("connection lost");
  });

  it("reads rows by requestId with the authoritative row projection", async () => {
    const findUnique = vi.fn(async () => ({
      requestId: "req-1",
      status: "PENDING",
      latitude: 6.5,
      longitude: 3.4,
      error: null,
    }));
    const { prisma } = createStorePrisma(createTx(), findUnique);

    const store = createPrismaTreeRecommendationStore(prisma);
    const row = await store.getByRequestId("req-1");

    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: {
        requestId: true,
        status: true,
        latitude: true,
        longitude: true,
        error: true,
      },
    });
    expect(row).toEqual({
      requestId: "req-1",
      status: "PENDING",
      latitude: 6.5,
      longitude: 3.4,
      error: null,
    });
  });

  it("completes a PENDING row inside one transaction and returns its id", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ updateMany, findUnique });
    const { prisma, $transaction } = createStorePrisma(tx);
    const fields: TreeRecommendationFields = {
      ...DEFAULT_TEST_RECOMMENDATION,
      commonName: "Oak",
    };

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.complete({
      requestId: "req-1",
      fields,
      imageUrl: "https://images.unsplash.com/oak",
    });

    expect(result).toEqual({ outcome: "completed", id: "row-1" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { requestId: "req-1", status: "PENDING" },
      data: {
        status: "COMPLETED",
        ...fields,
        imageUrl: "https://images.unsplash.com/oak",
      },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: { id: true },
    });
  });

  it("returns not_pending from complete when updateMany matches zero rows", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const findUnique = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ updateMany, findUnique });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.complete({
      requestId: "req-1",
      fields: DEFAULT_TEST_RECOMMENDATION,
      imageUrl: null,
    });

    expect(result).toEqual({ outcome: "not_pending" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("marks FAILED and refunds only when updateMany matches exactly one PENDING row", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({
      updateMany,
      findUnique,
      update: userUpdate,
    });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
    });

    expect(result).toEqual({ outcome: "failed", refunded: 2 });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { requestId: "req-1", status: "PENDING" },
      data: { status: "FAILED", error: "safe message" },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: { userId: true },
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 2 } },
    });
  });

  it("does not increment points when failAndRefund matches zero PENDING rows", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const findUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({
      updateMany,
      findUnique,
      update: userUpdate,
    });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
    });

    expect(result).toEqual({ outcome: "not_pending" });
    expect(findUnique).not.toHaveBeenCalled();
    expect(userUpdate).not.toHaveBeenCalled();
  });

  const invalidRequestIds: ReadonlyArray<readonly [string, string | undefined]> =
    [
      ["empty", ""],
      ["whitespace", "   "],
      ["undefined", undefined],
    ];

  async function expectRejectedRequestId(
    promise: Promise<unknown>,
  ): Promise<void> {
    const error = await promise.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiPortError);
    expect(error).toMatchObject({
      port: "store",
      reason: "rejected",
      message: "requestId must be a non-empty string",
    });
  }

  it.each(invalidRequestIds)(
    "rejects %s requestId in all four methods before touching Prisma",
    async (_label, invalidRequestId) => {
      const update = vi.fn(async () => ({ id: "user-1" }));
      const create = vi.fn(async () => ({ id: "row-1" }));
      const updateMany = vi.fn(async () => ({ count: 1 }));
      const txFindUnique = vi.fn(async () => ({ id: "row-1" }));
      const tx = createTx({
        update,
        create,
        updateMany,
        findUnique: txFindUnique,
      });
      const rootFindUnique = vi.fn(async () => null);
      const { prisma, $transaction } = createStorePrisma(tx, rootFindUnique);
      const store = createPrismaTreeRecommendationStore(prisma);
      const requestId = invalidRequestId as string;

      await expectRejectedRequestId(store.getByRequestId(requestId));
      await expectRejectedRequestId(
        store.createPendingWithDebit({
          userId: "user-1",
          requestId,
          latitude: 6.5,
          longitude: 3.4,
          cost: 2,
        }),
      );
      await expectRejectedRequestId(
        store.complete({
          requestId,
          fields: DEFAULT_TEST_RECOMMENDATION,
          imageUrl: null,
        }),
      );
      await expectRejectedRequestId(
        store.failAndRefund({
          requestId,
          error: "safe message",
          refund: 2,
        }),
      );

      expect($transaction).not.toHaveBeenCalled();
      expect(rootFindUnique).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
      expect(txFindUnique).not.toHaveBeenCalled();
    },
  );
});

describe("createInngestTreeRecommendationEvents", () => {
  it("forwards only id, name, and data to send", async () => {
    const send = vi.fn(async () => ({ ids: ["event-1"] }));
    const events = createInngestTreeRecommendationEvents(send);
    const event: TreeRecommendationEvent = {
      id: "ai:tree-recommendation:req-1",
      name: "tree.recommendation.requested",
      data: { requestId: "req-1", latitude: 6.5, longitude: 3.4 },
    };

    await events.send({ ...event, extra: "ignored" } as TreeRecommendationEvent);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      id: "ai:tree-recommendation:req-1",
      name: "tree.recommendation.requested",
      data: { requestId: "req-1", latitude: 6.5, longitude: 3.4 },
    });
  });
});

describe("createInngestAiStepPort", () => {
  it("delegates run(id, fn) to the Inngest step", async () => {
    const recorded = vi.fn();
    const step = {
      async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
        recorded(id, fn);
        return fn();
      },
    };
    const port = createInngestAiStepPort(step);

    const result = await port.run("ai.recommend:load", async () => ({
      outcome: "loaded" as const,
    }));

    expect(result).toEqual({ outcome: "loaded" });
    expect(recorded).toHaveBeenCalledTimes(1);
    const [id, fn] = recorded.mock.calls[0] as [string, () => Promise<unknown>];
    expect(id).toBe("ai.recommend:load");
    expect(typeof fn).toBe("function");
  });
});
