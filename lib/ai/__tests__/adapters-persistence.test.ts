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

function prismaUniqueError(): Error & { code: string } {
  return Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
}

function prismaWriteConflictError(): Error & { code: string } {
  return Object.assign(new Error("Write conflict"), { code: "P2034" });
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
    count?: TreeStoreTx["treeRecommendation"]["count"];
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
      count: overrides.count ?? vi.fn(async () => 0),
    },
  };
}

function createStorePrisma(
  tx: TreeStoreTx,
  findUnique?: TreeStorePrisma["treeRecommendation"]["findUnique"],
  findMany?: TreeStorePrisma["treeRecommendation"]["findMany"],
) {
  const transactionCalls = vi.fn();
  async function transaction<T>(
    fn: (client: TreeStoreTx) => Promise<T>,
    options?: { isolationLevel?: "Serializable" },
  ): Promise<T> {
    transactionCalls(options);
    return fn(tx);
  }
  const prisma: TreeStorePrisma = {
    $transaction: transaction,
    treeRecommendation: {
      findUnique: findUnique ?? vi.fn(async () => null),
      findMany: findMany ?? vi.fn(async () => []),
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
    expect($transaction).toHaveBeenCalledWith({ isolationLevel: "Serializable" });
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
        debitKind: "POINTS",
        pointsDebited: 2,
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
    expect($transaction).toHaveBeenCalledWith({ isolationLevel: "Serializable" });
    expect(updateMany).toHaveBeenCalledWith({
      where: { requestId: "req-1", status: "PENDING" },
      data: { status: "FAILED", error: "safe message" },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: { userId: true, debitKind: true, pointsDebited: true },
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

  it("persists FREE_CREDIT and zero pointsDebited for an active supporter free rec", async () => {
    const now = new Date("2026-12-21T12:00:00.000Z");
    const userUpdateMany = vi.fn(async () => ({ count: 1 }));
    const update = vi.fn(async () => ({ id: "user-1" }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ userUpdateMany, update, create });
    const { prisma, $transaction } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma, {
      now: () => now,
    });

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
    expect(update).not.toHaveBeenCalled();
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
    expect($transaction).toHaveBeenCalledWith({
      isolationLevel: "Serializable",
    });
  });

  it("retries P2034 via withSerializableRetry and uses Serializable isolation", async () => {
    const tx = createTx();
    let attempts = 0;
    const transaction = vi.fn(
      async <T>(
        fn: (client: TreeStoreTx) => Promise<T>,
      ): Promise<T> => {
        attempts += 1;
        if (attempts === 1) throw prismaWriteConflictError();
        return fn(tx);
      },
    );
    const prisma = {
      $transaction: transaction,
      treeRecommendation: {
        findUnique: vi.fn(async () => null),
        findMany: vi.fn(async () => []),
      },
    } as unknown as TreeStorePrisma;
    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-retry",
      latitude: 0,
      longitude: 0,
      cost: 2,
    });

    expect(result).toEqual({
      outcome: "created",
      requestId: "req-retry",
      debitKind: "points",
    });
    expect(attempts).toBe(2);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
  });

  it.each([
    [
      "owned PENDING",
      { requestId: "req-1", userId: "user-1", status: "PENDING", debitKind: "FREE_CREDIT" },
      { outcome: "existing", requestId: "req-1", status: "PENDING", debitKind: "free_rec" },
    ],
    [
      "owned COMPLETED",
      { requestId: "req-1", userId: "user-1", status: "COMPLETED", debitKind: "POINTS" },
      { outcome: "existing", requestId: "req-1", status: "COMPLETED", debitKind: "points" },
    ],
    [
      "owned COMPLETED with legacy null debitKind",
      { requestId: "req-1", userId: "user-1", status: "COMPLETED", debitKind: null },
      { outcome: "existing", requestId: "req-1", status: "COMPLETED", debitKind: null },
    ],
    [
      "owned FAILED",
      { requestId: "req-1", userId: "user-1", status: "FAILED", debitKind: "POINTS" },
      { outcome: "existing_failed", requestId: "req-1" },
    ],
    [
      "foreign owner",
      { requestId: "req-1", userId: "user-2", status: "PENDING", debitKind: "POINTS" },
      { outcome: "conflict" },
    ],
  ])(
    "classifies an existing %s request without debiting or creating",
    async (_label, existing, expected) => {
      const findUnique = vi.fn(async () => existing);
      const tx = createTx({ findUnique });
      const { prisma } = createStorePrisma(tx);

      const store = createPrismaTreeRecommendationStore(prisma);
      const result = await store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      });

      expect(result).toEqual(expected);
      expect(findUnique).toHaveBeenCalledWith({
        where: { requestId: "req-1" },
        select: {
          requestId: true,
          userId: true,
          status: true,
          debitKind: true,
        },
      });
      expect(tx.treeRecommendation.count).not.toHaveBeenCalled();
      expect(tx.user.updateMany).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.treeRecommendation.create).not.toHaveBeenCalled();
    },
  );

  it("rejects with too_many_pending at the default cap of 3 before debiting or creating", async () => {
    const count = vi.fn(async () => 3);
    const tx = createTx({ count });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 1.5,
      longitude: 2.5,
      cost: 2,
    });

    expect(result).toEqual({ outcome: "too_many_pending" });
    expect(count).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "PENDING" },
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.treeRecommendation.create).not.toHaveBeenCalled();
  });

  it("honors a per-call maxPending override", async () => {
    const count = vi.fn(async () => 1);
    const tx = createTx({ count });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 1.5,
      longitude: 2.5,
      cost: 2,
      maxPending: 1,
    });

    expect(result).toEqual({ outcome: "too_many_pending" });
    expect(count).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "PENDING" },
    });
  });

  it("handles a P2002 race by re-reading and classifying the existing row", async () => {
    const create = vi.fn(async () => {
      throw prismaUniqueError();
    });
    const tx = createTx({ create });
    const rootFindUnique = vi.fn(async () => ({
      requestId: "req-1",
      userId: "user-1",
      status: "COMPLETED",
      debitKind: "POINTS",
    }));
    const { prisma } = createStorePrisma(tx, rootFindUnique);
    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 1.5,
      longitude: 2.5,
      cost: 2,
    });

    expect(result).toEqual({
      outcome: "existing",
      requestId: "req-1",
      status: "COMPLETED",
      debitKind: "points",
    });
    expect(rootFindUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: {
        requestId: true,
        userId: true,
        status: true,
        debitKind: true,
      },
    });
  });

  it("classifies a P2002 race as conflict when the winning row belongs to another user", async () => {
    const create = vi.fn(async () => {
      throw prismaUniqueError();
    });
    const tx = createTx({ create });
    const rootFindUnique = vi.fn(async () => ({
      requestId: "req-1",
      userId: "user-2",
      status: "PENDING",
      debitKind: "POINTS",
    }));
    const { prisma } = createStorePrisma(tx, rootFindUnique);
    const store = createPrismaTreeRecommendationStore(prisma);

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      }),
    ).resolves.toEqual({ outcome: "conflict" });
  });

  it("classifies a P2002 race as existing_failed when the winning row already failed", async () => {
    const create = vi.fn(async () => {
      throw prismaUniqueError();
    });
    const tx = createTx({ create });
    const rootFindUnique = vi.fn(async () => ({
      requestId: "req-1",
      userId: "user-1",
      status: "FAILED",
      debitKind: "POINTS",
    }));
    const { prisma } = createStorePrisma(tx, rootFindUnique);
    const store = createPrismaTreeRecommendationStore(prisma);

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      }),
    ).resolves.toEqual({ outcome: "existing_failed", requestId: "req-1" });
  });

  it("rethrows the original P2002 error when the re-read finds no usable row", async () => {
    const create = vi.fn(async () => {
      throw prismaUniqueError();
    });
    const tx = createTx({ create });
    const rootFindUnique = vi.fn(async () => null);
    const { prisma } = createStorePrisma(tx, rootFindUnique);
    const store = createPrismaTreeRecommendationStore(prisma);

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 1.5,
        longitude: 2.5,
        cost: 2,
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("refunds points persisted on the row even when refundKind says free_rec", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: "POINTS",
      pointsDebited: 2,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({ updateMany, findUnique, update: userUpdate });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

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

  it("refunds a free credit persisted on the row even when refundKind says points", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: "FREE_CREDIT",
      pointsDebited: 0,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({ updateMany, findUnique, update: userUpdate });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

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

  it("refunds zero points without updating the user when persisted pointsDebited is zero", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: "POINTS",
      pointsDebited: 0,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({ updateMany, findUnique, update: userUpdate });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
      refundKind: "points",
    });

    expect(result).toEqual({ outcome: "failed", refunded: 0 });
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it("falls back to input refundKind and refund for legacy rows with null debit fields", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({
      userId: "user-1",
      debitKind: null,
      pointsDebited: null,
    }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({ updateMany, findUnique, update: userUpdate });
    const { prisma } = createStorePrisma(tx);
    const store = createPrismaTreeRecommendationStore(prisma);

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

  it("lists stale PENDING request ids using the ascending recommendedAt query", async () => {
    const olderThan = new Date("2026-12-29T00:00:00.000Z");
    const findMany = vi.fn(async () => [
      { requestId: "req-oldest" },
      { requestId: "req-older" },
      { requestId: "   " },
      { requestId: 42 },
    ]);
    const { prisma } = createStorePrisma(createTx(), undefined, findMany);
    const store = createPrismaTreeRecommendationStore(prisma);

    const ids = await store.listStalePendingRequestIds(olderThan, 2);

    expect(ids).toEqual(["req-oldest", "req-older"]);
    expect(findMany).toHaveBeenCalledWith({
      where: { status: "PENDING", recommendedAt: { lt: olderThan } },
      orderBy: { recommendedAt: "asc" },
      take: 2,
      select: { requestId: true },
    });
  });

  it("defaults listStalePendingRequestIds limit to 50", async () => {
    const olderThan = new Date("2026-12-29T00:00:00.000Z");
    const findMany = vi.fn(async () => []);
    const { prisma } = createStorePrisma(createTx(), undefined, findMany);
    const store = createPrismaTreeRecommendationStore(prisma);

    await store.listStalePendingRequestIds(olderThan);

    expect(findMany).toHaveBeenCalledWith({
      where: { status: "PENDING", recommendedAt: { lt: olderThan } },
      orderBy: { recommendedAt: "asc" },
      take: 50,
      select: { requestId: true },
    });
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
