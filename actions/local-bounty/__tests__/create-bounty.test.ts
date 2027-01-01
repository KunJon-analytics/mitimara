import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const userFindUnique = vi.fn();
  const localBountyCount = vi.fn();
  const userUpdate = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    user: { findUnique: userFindUnique, update: userUpdate },
    localBounty: { count: localBountyCount },
    $transaction: transaction,
  };
  return {
    requireCaller: vi.fn(),
    revalidatePath: vi.fn(),
    userFindUnique,
    localBountyCount,
    userUpdate,
    transaction,
    prisma,
  };
});

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
  prisma: mocks.prisma,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { createBounty } from "@/actions/local-bounty/create-bounty";
import { localBountyLogicConfig, survivalEscrowConfig } from "@/config/rules";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

function baseParams(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "tok-1",
    title: "Park cleanup",
    description: "Plant trees together",
    totalBounty: 5,
    radius: 1,
    startDate: new Date(Date.now() + 60_000),
    endDate: new Date(Date.now() + 86_400_000),
    centerLatitude: 40.7128,
    centerLongitude: -74.006,
    ...overrides,
  };
}

function lastCreateData() {
  const calls = mocks.userUpdate.mock.calls;
  const call = calls[calls.length - 1]?.[0] as
    | {
        where?: Record<string, unknown>;
        data?: {
          createdBounties?: {
            create?: Record<string, unknown>;
          };
        };
      }
    | undefined;
  return call;
}

describe("createBounty trust gate, QUICK_PLANTING cap, and sweep opt-in", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userFindUnique.mockResolvedValue({
      points: CALLER.points,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
    mocks.userUpdate.mockResolvedValue({
      createdBounties: [{ id: "bounty-1" }],
    });
    mocks.transaction.mockImplementation(
      async (
        fn: (tx: {
          user: {
            findUnique: typeof mocks.userFindUnique;
            update: typeof mocks.userUpdate;
          };
          localBounty: { count: typeof mocks.localBountyCount };
        }) => Promise<unknown>,
        options?: unknown,
      ) => {
        void options;
        return fn({
          user: {
            findUnique: mocks.userFindUnique,
            update: mocks.userUpdate,
          },
          localBounty: { count: mocks.localBountyCount },
        });
      },
    );
  });

  it("rejects a RESTRICTED user with 100 Supporter points before debiting or creating", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({
      points: 100,
      trustScore: 20,
      trustTier: "RESTRICTED",
    });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error: "A Trust Score of at least 40 is required to create a Local Bounty.",
    });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0]?.[1]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a RESTRICTED tier even when trustScore is high", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({
      points: 100,
      trustScore: 60,
      trustTier: "RESTRICTED",
    });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error: "A Trust Score of at least 40 is required to create a Local Bounty.",
    });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("rejects a penalized SEEDLING below trustScore 40", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({
      points: 100,
      trustScore: 35,
      trustTier: "SEEDLING",
    });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error: "A Trust Score of at least 40 is required to create a Local Bounty.",
    });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("allows a default new SEEDLING with trustScore 40 to create a bounty", async () => {
    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(mocks.userFindUnique).toHaveBeenCalledWith({
      where: { id: CALLER.id },
      select: { points: true, trustScore: true, trustTier: true },
    });
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: CALLER.id,
          points: { gte: localBountyLogicConfig.minCreatorPoints },
          trustScore: { gte: localBountyLogicConfig.minCreatorTrustScore },
          trustTier: { not: "RESTRICTED" },
        },
        data: expect.objectContaining({
          points: { decrement: localBountyLogicConfig.minCreatorPoints },
          createdBounties: {
            create: expect.objectContaining({
              mode: "QUICK_PLANTING",
              sweepEmptyTranchesToGlobal: false,
              taxRateApplied: localBountyLogicConfig.tax,
              maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
            }),
          },
        }),
      }),
    );
    expect(mocks.localBountyCount).toHaveBeenCalledTimes(1);
  });

  it("rejects a second QUICK_PLANTING bounty created within 30 days", async () => {
    mocks.localBountyCount.mockResolvedValueOnce(
      localBountyLogicConfig.maxActiveQuickPlantingPer30d,
    );

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/Quick Planting/i);
    }
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.localBountyCount).toHaveBeenCalledWith({
      where: {
        creatorId: CALLER.id,
        mode: "QUICK_PLANTING",
        OR: [
          { endDate: { gt: expect.any(Date) }, paymentId: { not: null } },
          { createdAt: { gte: expect.any(Date) } },
        ],
      },
    });
    const args = mocks.localBountyCount.mock.calls[0]?.[0] as {
      where: {
        OR: [
          { endDate: { gt: Date } },
          { createdAt: { gte: Date } },
        ];
      };
    };
    const nowMs = Date.now();
    const cutoffMs = args.where.OR[1].createdAt.gte.getTime();
    expect(nowMs - cutoffMs).toBeGreaterThanOrEqual(
      30 * 24 * 60 * 60 * 1000 - 5_000,
    );
    expect(nowMs - cutoffMs).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000 + 5_000);
  });

  it("does not block a SURVIVAL_ESCROW bounty of 10 Pi on an existing QUICK_PLANTING bounty", async () => {
    mocks.localBountyCount.mockResolvedValueOnce(
      localBountyLogicConfig.maxActiveQuickPlantingPer30d,
    );

    const result = await createBounty(baseParams({ totalBounty: 10 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(mocks.localBountyCount).not.toHaveBeenCalled();
    expect(lastCreateData()?.data?.createdBounties?.create).toMatchObject({
      mode: "SURVIVAL_ESCROW",
      totalBounty: 10,
      sweepEmptyTranchesToGlobal: false,
      taxRateApplied: localBountyLogicConfig.tax,
      maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
    });
  });

  it("defaults sweepEmptyTranchesToGlobal to false and persists true when opted in", async () => {
    const defaultResult = await createBounty(
      baseParams({ totalBounty: 10 }),
    );
    expect(defaultResult).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(lastCreateData()?.data?.createdBounties?.create).toMatchObject({
      sweepEmptyTranchesToGlobal: false,
    });

    const optInResult = await createBounty(
      baseParams({ totalBounty: 10, sweepEmptyTranchesToGlobal: true }),
    );
    expect(optInResult).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(lastCreateData()?.data?.createdBounties?.create).toMatchObject({
      sweepEmptyTranchesToGlobal: true,
    });
  });

  it("rejects insufficient points inside the transaction before updating", async () => {
    mocks.userFindUnique.mockResolvedValueOnce({
      points: localBountyLogicConfig.minCreatorPoints - 1,
      trustScore: 40,
      trustTier: "SEEDLING",
    });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({ success: false, error: "Insufficient points" });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.localBountyCount).not.toHaveBeenCalled();
  });

  it("maps a P2025 guarded-update miss caused by a concurrent point drop to Insufficient points", async () => {
    mocks.userFindUnique
      .mockResolvedValueOnce({
        points: 100,
        trustScore: 40,
        trustTier: "SEEDLING",
      })
      .mockResolvedValueOnce({
        points: localBountyLogicConfig.minCreatorPoints - 1,
        trustScore: 40,
        trustTier: "SEEDLING",
      });
    mocks.userUpdate.mockRejectedValueOnce({ code: "P2025" });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({ success: false, error: "Insufficient points" });
    expect(mocks.userFindUnique).toHaveBeenCalledTimes(2);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a P2025 guarded-update miss caused by a concurrent trust drop to the Trust Score gate message", async () => {
    for (const current of [
      {
        points: 100,
        trustScore: localBountyLogicConfig.minCreatorTrustScore - 1,
        trustTier: "SEEDLING",
      },
      {
        points: 100,
        trustScore: 60,
        trustTier: "RESTRICTED",
      },
    ]) {
      vi.resetAllMocks();
      mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
      mocks.userFindUnique
        .mockResolvedValueOnce({
          points: 100,
          trustScore: 40,
          trustTier: "SEEDLING",
        })
        .mockResolvedValueOnce(current);
      mocks.localBountyCount.mockResolvedValue(0);
      mocks.userUpdate.mockRejectedValueOnce({ code: "P2025" });
      mocks.transaction.mockImplementation(
        async (
          fn: (tx: {
            user: {
              findUnique: typeof mocks.userFindUnique;
              update: typeof mocks.userUpdate;
            };
            localBounty: { count: typeof mocks.localBountyCount };
          }) => Promise<unknown>,
        ) =>
          fn({
            user: {
              findUnique: mocks.userFindUnique,
              update: mocks.userUpdate,
            },
            localBounty: { count: mocks.localBountyCount },
          }),
      );

      const result = await createBounty(baseParams({ totalBounty: 5 }));

      expect(result, JSON.stringify(current)).toEqual({
        success: false,
        error:
          "A Trust Score of at least 40 is required to create a Local Bounty.",
      });
      expect(mocks.userFindUnique).toHaveBeenCalledTimes(2);
    }
  });

  it("falls back to the generic eligibility message on a P2025 miss when the account still looks eligible", async () => {
    mocks.userUpdate.mockRejectedValueOnce({ code: "P2025" });

    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error: "Account is not eligible to create a Local Bounty.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
