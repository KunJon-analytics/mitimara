import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaAdRewardStore } from "@/lib/ads/store";
import type { GrantRewardedAdInput } from "@/lib/ads/types";

const NOW = new Date("2027-01-02T12:00:00.000Z");
const DAY_START = new Date("2027-01-02T00:00:00.000Z");
const DAY_END = new Date("2027-01-03T00:00:00.000Z");

type UserRow = {
  id: string;
  points: number;
  freeAiRecsRemaining: number;
  policingPoints: number;
  trustScore: number;
  trustTier: "RESTRICTED" | "SEEDLING";
};

type LedgerRow = {
  id: string;
  adId: string;
  userId: string;
  rewardType: "OPERATIONAL_POINTS" | "FREE_AI_REC";
  pointsCredited: number;
  freeAiRecsCredited: number;
  mediatorAckStatus: string;
  mediatorGrantedAt: Date | null;
  verifiedAt: Date;
  createdAt: Date;
};

function createFakePrisma(options?: {
  users?: UserRow[];
  ledger?: LedgerRow[];
  createError?: unknown;
}) {
  const users = new Map<string, UserRow>(
    (options?.users ?? [
      {
        id: "user-1",
        points: 100,
        freeAiRecsRemaining: 0,
        policingPoints: 1,
        trustScore: 40,
        trustTier: "RESTRICTED",
      },
    ]).map((user) => [user.id, { ...user }]),
  );
  const ledger: LedgerRow[] = (options?.ledger ?? []).map((row) => ({
    ...row,
  }));
  const transactionOptions: unknown[] = [];
  const epochShareCreate = vi.fn();

  const ledgerDelegate = {
    findUnique: vi.fn(async ({ where }: { where: { adId: string } }) => {
      return ledger.find((row) => row.adId === where.adId) ?? null;
    }),
    count: vi.fn(
      async ({
        where,
      }: {
        where: {
          userId: string;
          createdAt: { gte: Date; lt: Date };
        };
      }) => {
        return ledger.filter(
          (row) =>
            row.userId === where.userId &&
            row.createdAt >= where.createdAt.gte &&
            row.createdAt < where.createdAt.lt,
        ).length;
      },
    ),
    create: vi.fn(
      async ({
        data,
      }: {
        data: {
          adId: string;
          userId: string;
          rewardType: "OPERATIONAL_POINTS" | "FREE_AI_REC";
          pointsCredited: number;
          freeAiRecsCredited: number;
          mediatorAckStatus: string;
          mediatorGrantedAt: Date | null;
        };
      }) => {
        if (options?.createError) {
          throw options.createError;
        }
        if (ledger.some((row) => row.adId === data.adId)) {
          throw { code: "P2002" };
        }
        const row: LedgerRow = {
          id: `ledger-${ledger.length + 1}`,
          ...data,
          verifiedAt: NOW,
          createdAt: NOW,
        };
        ledger.push(row);
        return row;
      },
    ),
  };

  const userDelegate = {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
      const user = users.get(where.id);
      return user ? { ...user } : null;
    }),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: {
          points?: { increment: number };
          freeAiRecsRemaining?: { increment: number };
        };
      }) => {
        const user = users.get(where.id);
        if (!user) {
          throw { code: "P2025" };
        }
        if (data.points) {
          user.points += data.points.increment;
        }
        if (data.freeAiRecsRemaining) {
          user.freeAiRecsRemaining += data.freeAiRecsRemaining.increment;
        }
        return { ...user };
      },
    ),
  };

  const tx = {
    adRewardLedger: ledgerDelegate,
    user: userDelegate,
    epochShare: { create: epochShareCreate },
  };

  const prisma = {
    adRewardLedger: ledgerDelegate,
    user: userDelegate,
    epochShare: { create: epochShareCreate },
    $transaction: vi.fn(
      async <T>(fn: (client: typeof tx) => Promise<T>, opts?: unknown) => {
        transactionOptions.push(opts);
        return fn(tx);
      },
    ),
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    rawPrisma: prisma,
    tx,
    users,
    ledger,
    transactionOptions,
    epochShareCreate,
  };
}

function makeGrantInput(
  overrides: Partial<GrantRewardedAdInput> = {},
): GrantRewardedAdInput {
  return {
    adId: "ad_123",
    userId: "user-1",
    rewardType: "OPERATIONAL_POINTS",
    mediatorAckStatus: "granted",
    mediatorGrantedAt: "2027-01-02T11:59:00.000Z",
    maxPerDay: 3,
    dayStart: DAY_START,
    dayEnd: DAY_END,
    pointsPerAd: 2,
    freeAiRecsPerAd: 1,
    pointsSoftCap: 500,
    ...overrides,
  };
}

describe("createPrismaAdRewardStore", () => {
  it("findByAdId maps an existing ledger row and returns null otherwise", async () => {
    const fake = createFakePrisma({
      ledger: [
        {
          id: "ledger-1",
          adId: "ad_1",
          userId: "user-1",
          rewardType: "FREE_AI_REC",
          pointsCredited: 0,
          freeAiRecsCredited: 1,
          mediatorAckStatus: "granted",
          mediatorGrantedAt: NOW,
          verifiedAt: NOW,
          createdAt: NOW,
        },
      ],
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    await expect(store.findByAdId("ad_1")).resolves.toEqual({
      adId: "ad_1",
      userId: "user-1",
      rewardType: "FREE_AI_REC",
    });
    await expect(store.findByAdId("missing")).resolves.toBeNull();
    expect(fake.tx.adRewardLedger.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { adId: "ad_1" } }),
    );
  });

  it("countGrantedInWindow counts only rows inside the UTC window for the user", async () => {
    const fake = createFakePrisma({
      ledger: [
        {
          id: "ledger-1",
          adId: "ad_1",
          userId: "user-1",
          rewardType: "FREE_AI_REC",
          pointsCredited: 0,
          freeAiRecsCredited: 1,
          mediatorAckStatus: "granted",
          mediatorGrantedAt: NOW,
          verifiedAt: NOW,
          createdAt: new Date("2027-01-01T23:59:59.000Z"),
        },
        {
          id: "ledger-2",
          adId: "ad_2",
          userId: "user-1",
          rewardType: "FREE_AI_REC",
          pointsCredited: 0,
          freeAiRecsCredited: 1,
          mediatorAckStatus: "granted",
          mediatorGrantedAt: NOW,
          verifiedAt: NOW,
          createdAt: new Date("2027-01-02T00:00:00.000Z"),
        },
        {
          id: "ledger-3",
          adId: "ad_3",
          userId: "user-2",
          rewardType: "FREE_AI_REC",
          pointsCredited: 0,
          freeAiRecsCredited: 1,
          mediatorAckStatus: "granted",
          mediatorGrantedAt: NOW,
          verifiedAt: NOW,
          createdAt: NOW,
        },
      ],
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    await expect(
      store.countGrantedInWindow("user-1", DAY_START, DAY_END),
    ).resolves.toBe(1);
    expect(fake.tx.adRewardLedger.count).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        createdAt: { gte: DAY_START, lt: DAY_END },
      },
    });
  });

  it("getUserPoints returns the user's current points or null when missing", async () => {
    const fake = createFakePrisma();
    const store = createPrismaAdRewardStore(fake.prisma);

    await expect(store.getUserPoints("user-1")).resolves.toBe(100);
    await expect(store.getUserPoints("missing")).resolves.toBeNull();
  });

  it("grants OPERATIONAL_POINTS inside a Serializable transaction without touching policing or trust fields", async () => {
    const fake = createFakePrisma();
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({
      status: "granted",
      pointsCredited: 2,
      freeAiRecsCredited: 0,
      newPoints: 102,
      newFreeAiRecsRemaining: 0,
      remainingToday: 2,
    });
    expect(fake.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);
    expect(fake.tx.adRewardLedger.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { adId: "ad_123" } }),
    );
    expect(fake.tx.adRewardLedger.count).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        createdAt: { gte: DAY_START, lt: DAY_END },
      },
    });
    expect(fake.tx.adRewardLedger.create).toHaveBeenCalledWith({
      data: {
        adId: "ad_123",
        userId: "user-1",
        rewardType: "OPERATIONAL_POINTS",
        pointsCredited: 2,
        freeAiRecsCredited: 0,
        mediatorAckStatus: "granted",
        mediatorGrantedAt: new Date("2027-01-02T11:59:00.000Z"),
      },
    });
    expect(fake.tx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 2 } },
      select: { points: true, freeAiRecsRemaining: true },
    });
    const updateData = fake.tx.user.update.mock.calls[0]?.[0]?.data ?? {};
    expect(updateData).not.toHaveProperty("policingPoints");
    expect(updateData).not.toHaveProperty("trustScore");
    expect(updateData).not.toHaveProperty("trustTier");
    const user = fake.users.get("user-1");
    expect(user?.policingPoints).toBe(1);
    expect(user?.trustScore).toBe(40);
    expect(user?.trustTier).toBe("RESTRICTED");
    expect(fake.epochShareCreate).not.toHaveBeenCalled();
  });

  it("clamps OPERATIONAL_POINTS at the 500-point soft cap", async () => {
    const fake = createFakePrisma({
      users: [
        {
          id: "user-1",
          points: 499,
          freeAiRecsRemaining: 0,
          policingPoints: 1,
          trustScore: 40,
          trustTier: "RESTRICTED",
        },
      ],
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({
      status: "granted",
      pointsCredited: 1,
      freeAiRecsCredited: 0,
      newPoints: 500,
      newFreeAiRecsRemaining: 0,
      remainingToday: 2,
    });
    expect(fake.tx.adRewardLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ pointsCredited: 1 }),
    });
    expect(fake.tx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 1 } },
      select: { points: true, freeAiRecsRemaining: true },
    });
  });

  it("rejects OPERATIONAL_POINTS at the soft cap before writing any ledger row", async () => {
    const fake = createFakePrisma({
      users: [
        {
          id: "user-1",
          points: 500,
          freeAiRecsRemaining: 0,
          policingPoints: 1,
          trustScore: 40,
          trustTier: "RESTRICTED",
        },
      ],
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({ status: "soft_cap_reached" });
    expect(fake.tx.adRewardLedger.create).not.toHaveBeenCalled();
    expect(fake.tx.user.update).not.toHaveBeenCalled();
    expect(fake.users.get("user-1")?.points).toBe(500);
  });

  it("grants FREE_AI_REC by incrementing only freeAiRecsRemaining and leaving points untouched", async () => {
    const fake = createFakePrisma();
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(
      makeGrantInput({ rewardType: "FREE_AI_REC" }),
    );

    expect(result).toEqual({
      status: "granted",
      pointsCredited: 0,
      freeAiRecsCredited: 1,
      newPoints: 100,
      newFreeAiRecsRemaining: 1,
      remainingToday: 2,
    });
    expect(fake.tx.adRewardLedger.create).toHaveBeenCalledWith({
      data: {
        adId: "ad_123",
        userId: "user-1",
        rewardType: "FREE_AI_REC",
        pointsCredited: 0,
        freeAiRecsCredited: 1,
        mediatorAckStatus: "granted",
        mediatorGrantedAt: new Date("2027-01-02T11:59:00.000Z"),
      },
    });
    expect(fake.tx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { freeAiRecsRemaining: { increment: 1 } },
      select: { points: true, freeAiRecsRemaining: true },
    });
    expect(fake.users.get("user-1")?.points).toBe(100);
    expect(fake.users.get("user-1")?.freeAiRecsRemaining).toBe(1);
    expect(fake.epochShareCreate).not.toHaveBeenCalled();
  });

  it("stores a null mediatorGrantedAt as null", async () => {
    const fake = createFakePrisma();
    const store = createPrismaAdRewardStore(fake.prisma);

    await store.grantRewardedAdAtomic(
      makeGrantInput({ mediatorGrantedAt: null }),
    );

    expect(fake.tx.adRewardLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ mediatorGrantedAt: null }),
    });
  });

  it("returns replay when the adId already exists inside the transaction", async () => {
    const fake = createFakePrisma({
      ledger: [
        {
          id: "ledger-1",
          adId: "ad_123",
          userId: "user-1",
          rewardType: "OPERATIONAL_POINTS",
          pointsCredited: 2,
          freeAiRecsCredited: 0,
          mediatorAckStatus: "granted",
          mediatorGrantedAt: NOW,
          verifiedAt: NOW,
          createdAt: NOW,
        },
      ],
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({ status: "replay" });
    expect(fake.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);
    expect(fake.tx.adRewardLedger.create).not.toHaveBeenCalled();
    expect(fake.tx.user.update).not.toHaveBeenCalled();
  });

  it("returns replay when the ledger create hits a P2002 unique race", async () => {
    const fake = createFakePrisma({
      createError: Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
      }),
    });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({ status: "replay" });
    expect(fake.tx.user.update).not.toHaveBeenCalled();
  });

  it("returns daily_cap_reached inside the transaction when 3 grants already exist today", async () => {
    const existing: LedgerRow[] = [1, 2, 3].map((index) => ({
      id: `ledger-${index}`,
      adId: `old_ad_${index}`,
      userId: "user-1",
      rewardType: "FREE_AI_REC",
      pointsCredited: 0,
      freeAiRecsCredited: 1,
      mediatorAckStatus: "granted",
      mediatorGrantedAt: NOW,
      verifiedAt: NOW,
      createdAt: new Date(`2027-01-02T0${index}:00:00.000Z`),
    }));
    const fake = createFakePrisma({ ledger: existing });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({ status: "daily_cap_reached" });
    expect(fake.tx.adRewardLedger.create).not.toHaveBeenCalled();
    expect(fake.tx.user.update).not.toHaveBeenCalled();
  });

  it("returns user_not_found when the user does not exist", async () => {
    const fake = createFakePrisma({ users: [] });
    const store = createPrismaAdRewardStore(fake.prisma);

    const result = await store.grantRewardedAdAtomic(makeGrantInput());

    expect(result).toEqual({ status: "user_not_found" });
    expect(fake.tx.adRewardLedger.create).not.toHaveBeenCalled();
    expect(fake.tx.user.update).not.toHaveBeenCalled();
  });
});
