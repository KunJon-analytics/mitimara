import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const userUpdate = vi.fn();
  const prisma = { user: { update: userUpdate } };
  return {
    requireCaller: vi.fn(),
    userUpdate,
    prisma,
    inngestSend: vi.fn(),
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
  revalidatePath: vi.fn(),
}));

import {
  localBountyLogicConfig,
  TREE_RECOMMENDATION_COST,
  treeLogicConfig,
} from "@/config/rules";
import { createBounty } from "@/actions/local-bounty/create-bounty";
import { createTree } from "@/actions/tree/create-tree";
import { recommendTree } from "@/actions/tree/recommend-tree";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

const actionCases = [
  {
    name: "createTree",
    expectedCost: treeLogicConfig.minPlanterPoints,
    invoke: () =>
      createTree({
        accessToken: "tok-1",
        latitude: 40.7128,
        longitude: -74.006,
      }),
  },
  {
    name: "createBounty",
    expectedCost: localBountyLogicConfig.minCreatorPoints,
    invoke: () =>
      createBounty({
        accessToken: "tok-1",
        title: "Park cleanup",
        description: "Collect litter",
        totalBounty: 10,
        radius: 1,
        startDate: new Date(Date.now() + 60_000),
        endDate: new Date(Date.now() + 86_400_000),
        centerLatitude: 40.7128,
        centerLongitude: -74.006,
      }),
  },
  {
    name: "recommendTree",
    expectedCost: TREE_RECOMMENDATION_COST,
    invoke: () =>
      recommendTree({
        accessToken: "tok-1",
        latitude: 40.7128,
        longitude: -74.006,
      }),
  },
];

describe("atomic point debits and P2025 handling", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
  });

  it.each(actionCases)(
    "$name debits atomically with a conditional where clause and maps P2025 to Insufficient points without events",
    async ({ invoke, expectedCost }) => {
      mocks.userUpdate.mockRejectedValueOnce({ code: "P2025" });

      const result = await invoke();

      expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
      expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
      expect(mocks.userUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: CALLER.id,
            points: { gte: expectedCost },
          },
        }),
      );
      expect(result).toEqual({
        success: false,
        error: "Insufficient points",
      });
      expect(mocks.inngestSend).not.toHaveBeenCalled();
    },
  );

  it.each(actionCases)(
    "$name rejects insufficient points before debiting or emitting events",
    async ({ invoke }) => {
      mocks.requireCaller.mockResolvedValueOnce({
        ok: true,
        caller: { ...CALLER, points: 0 },
      });

      const result = await invoke();

      expect(mocks.userUpdate).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: false,
        error: "Insufficient points",
      });
      expect(mocks.inngestSend).not.toHaveBeenCalled();
    },
  );
});
