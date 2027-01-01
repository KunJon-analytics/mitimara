import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const userUpdate = vi.fn();
  const userFindUnique = vi.fn();
  const localBountyCount = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    user: { update: userUpdate, findUnique: userFindUnique },
    localBounty: { count: localBountyCount },
    $transaction: transaction,
  };
  return {
    requireCaller: vi.fn(),
    userUpdate,
    userFindUnique,
    localBountyCount,
    transaction,
    prisma,
    inngestSend: vi.fn(),
    revalidatePath: vi.fn(),
    treeRequest: vi.fn(),
  };
});

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
  prisma: mocks.prisma,
}));

vi.mock("@/inngest/client", () => ({
  inngest: { send: mocks.inngestSend },
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/ai", () => ({
  treeRecommender: { request: mocks.treeRequest },
}));

import {
  localBountyLogicConfig,
  TREE_RECOMMENDATION_COST,
} from "@/config/rules";
import { createBounty } from "@/actions/local-bounty/create-bounty";
import { recommendTree } from "@/actions/tree/recommend-tree";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

const TREE_PARAMS = {
  accessToken: "tok-1",
  latitude: 40.7128,
  longitude: -74.006,
} as const;

const EXPECTED_TREE_REQUEST = {
  userId: CALLER.id,
  latitude: TREE_PARAMS.latitude,
  longitude: TREE_PARAMS.longitude,
} as const;

describe("atomic point debits and P2025 handling", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userFindUnique.mockResolvedValue({
      points: CALLER.points,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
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

  it("createBounty debits atomically with a conditional where clause and maps a concurrent point-drop P2025 to Insufficient points without events", async () => {
    mocks.userFindUnique
      .mockResolvedValueOnce({
        points: CALLER.points,
        trustScore: 40,
        trustTier: "SEEDLING",
      })
      .mockResolvedValueOnce({
        points: 0,
        trustScore: 40,
        trustTier: "SEEDLING",
      });
    mocks.userUpdate.mockRejectedValueOnce({ code: "P2025" });

    const result = await createBounty({
      accessToken: "tok-1",
      title: "Park cleanup",
      description: "Collect litter",
      totalBounty: 10,
      radius: 1,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      centerLatitude: 40.7128,
      centerLongitude: -74.006,
    });

    expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
    expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: CALLER.id,
          points: { gte: localBountyLogicConfig.minCreatorPoints },
          trustScore: { gte: localBountyLogicConfig.minCreatorTrustScore },
          trustTier: { not: "RESTRICTED" },
        },
      }),
    );
    expect(result).toEqual({
      success: false,
      error: "Insufficient points",
    });
    expect(mocks.inngestSend).not.toHaveBeenCalled();
  });

  it("createBounty rejects insufficient points before debiting or emitting events", async () => {
    mocks.requireCaller.mockResolvedValueOnce({
      ok: true,
      caller: { ...CALLER, points: 0 },
    });

    const result = await createBounty({
      accessToken: "tok-1",
      title: "Park cleanup",
      description: "Collect litter",
      totalBounty: 10,
      radius: 1,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      centerLatitude: 40.7128,
      centerLongitude: -74.006,
    });

    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(result).toEqual({
      success: false,
      error: "Insufficient points",
    });
    expect(mocks.inngestSend).not.toHaveBeenCalled();
  });

  it("recommendTree delegates to treeRecommender.request even when caller.points is below cost", async () => {
    const successResult = {
      success: true as const,
      message: "Your tree recommendation is being processed",
      requestId: "req-supporter-free-rec",
    };
    mocks.requireCaller.mockResolvedValueOnce({
      ok: true,
      caller: { ...CALLER, points: TREE_RECOMMENDATION_COST - 1 },
    });
    mocks.treeRequest.mockResolvedValueOnce(successResult);

    const result = await recommendTree(TREE_PARAMS);

    expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
    expect(mocks.treeRequest).toHaveBeenCalledTimes(1);
    expect(mocks.treeRequest).toHaveBeenCalledWith(EXPECTED_TREE_REQUEST);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app");
    expect(result).toEqual(successResult);
  });

  it("recommendTree delegates atomic debit and dispatch to treeRecommender.request", async () => {
    const successResult = {
      success: true as const,
      message: "Your tree recommendation is being processed",
      requestId: "req-1",
    };
    mocks.treeRequest.mockResolvedValueOnce(successResult);

    const result = await recommendTree(TREE_PARAMS);

    expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
    expect(mocks.treeRequest).toHaveBeenCalledTimes(1);
    expect(mocks.treeRequest).toHaveBeenCalledWith(EXPECTED_TREE_REQUEST);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.inngestSend).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app");
    expect(result).toEqual(successResult);
  });

  it("recommendTree preserves Insufficient points from treeRecommender without revalidating", async () => {
    mocks.treeRequest.mockResolvedValueOnce({
      success: false,
      error: "Insufficient points",
    });

    const result = await recommendTree(TREE_PARAMS);

    expect(mocks.treeRequest).toHaveBeenCalledWith(EXPECTED_TREE_REQUEST);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(result).toEqual({
      success: false,
      error: "Insufficient points",
    });
  });

  it("recommendTree revalidates /app only when treeRecommender returns success true", async () => {
    mocks.treeRequest.mockResolvedValueOnce({
      success: false,
      error: "Failed to request tree recommendation",
    });
    const failed = await recommendTree(TREE_PARAMS);
    expect(failed).toEqual({
      success: false,
      error: "Failed to request tree recommendation",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.treeRequest.mockResolvedValueOnce({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId: "req-2",
    });
    const succeeded = await recommendTree(TREE_PARAMS);
    expect(succeeded).toMatchObject({ success: true, requestId: "req-2" });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app");
  });

  it("recommendTree forwards a valid optional requestId to the recommender", async () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    mocks.treeRequest.mockResolvedValueOnce({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId,
    });

    const result = await recommendTree({ ...TREE_PARAMS, requestId });

    expect(mocks.treeRequest).toHaveBeenCalledWith({
      ...EXPECTED_TREE_REQUEST,
      requestId,
    });
    expect(result).toEqual({
      success: true,
      message: "Your tree recommendation is being processed",
      requestId,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app");
  });

  it("recommendTree rejects an invalid requestId UUID before auth or debiting", async () => {
    const result = await recommendTree({
      ...TREE_PARAMS,
      requestId: "not-a-uuid",
    });

    expect(result).toEqual({ error: "Invalid params!", success: false });
    expect(mocks.requireCaller).not.toHaveBeenCalled();
    expect(mocks.treeRequest).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["NaN latitude", { ...TREE_PARAMS, latitude: Number.NaN }],
    ["Infinity latitude", { ...TREE_PARAMS, latitude: Number.POSITIVE_INFINITY }],
    ["NaN longitude", { ...TREE_PARAMS, longitude: Number.NaN }],
    ["-Infinity longitude", { ...TREE_PARAMS, longitude: Number.NEGATIVE_INFINITY }],
  ])(
    "recommendTree rejects non-finite coordinates (%s) before auth or debiting",
    async (_label, params) => {
      const result = await recommendTree(params);

      expect(result).toEqual({ error: "Invalid params!", success: false });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
      expect(mocks.treeRequest).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("recommendTree logs unexpected recommender throws and returns a generic error without revalidating", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.treeRequest.mockRejectedValueOnce(
        new Error("secret internal failure details"),
      );

      const result = await recommendTree(TREE_PARAMS);

      expect(errorSpy).toHaveBeenCalled();
      expect(result).toEqual({
        success: false,
        error: "Failed to request tree recommendation",
      });
      expect(JSON.stringify(result)).not.toContain(
        "secret internal failure details",
      );
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
