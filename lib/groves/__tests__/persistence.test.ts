import { beforeEach, describe, expect, it, vi } from "vitest";

import { localBountyLogicConfig } from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";
import { sweepExpiredBountyTranches } from "@/lib/payments/adapters/prisma-tranche-sweep";
import { argsAt, createPrismaMock } from "@/lib/trees/__tests__/fixtures";

const mocks = vi.hoisted(() => {
  const userFindUnique = vi.fn();
  const localBountyCount = vi.fn();
  const userUpdate = vi.fn();
  const groveFindUnique = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    user: { findUnique: userFindUnique, update: userUpdate },
    localBounty: { count: localBountyCount },
    grove: { findUnique: groveFindUnique },
    $transaction: transaction,
  };
  return {
    requireCaller: vi.fn(),
    revalidatePath: vi.fn(),
    userFindUnique,
    localBountyCount,
    userUpdate,
    groveFindUnique,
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

const NOW = new Date("2027-01-02T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const CALLER = {
  id: "sponsor-1",
  uid: "pi-uid-sponsor",
  username: "sponsor",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

describe("Grove persistence across Trees and Local Bounty rollover", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("newly planted Trees inherit groveId from their Local Bounty", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({
      points: 10,
      trustTier: "SEEDLING",
    }));
    mock.on("tree.count", () => 0);
    mock.on("localBounty.findUnique", () => ({
      paymentId: "pay-bounty-1",
      creatorId: "creator-1",
      startDate: new Date(NOW.getTime() - DAY_MS),
      endDate: new Date(NOW.getTime() + DAY_MS),
      centerLatitude: 1.5,
      centerLongitude: 2.5,
      radius: 5,
      boundaryGeoJson: null,
      h3Coverage: [],
      h3Resolution: null,
      groveId: "grove-1",
    }));
    mock.on("tree.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-new" }));
    mock.on("treeMilestone.create", () => ({ id: "milestone-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.createTree(
      {
        callerId: "planter-1",
        latitude: 1.5,
        longitude: 2.5,
        localBountyId: "bounty-1",
      },
      NOW,
    );

    expect(result).toEqual({ ok: true, treeId: "tree-new" });
    expect(argsAt(mock, "localBounty.findUnique").select).toMatchObject({
      groveId: true,
    });
    expect(argsAt(mock, "tree.create").data).toMatchObject({
      localBountyId: "bounty-1",
      groveId: "grove-1",
    });
  });

  it("preserves groveId on Auto-Replant Rollover child bounties while keeping the Grove and historical Trees intact", async () => {
    const grove = {
      id: "grove-1",
      slug: "kilimani-ridge",
      name: "Kilimani Ridge",
    };
    const parentBounty = {
      id: "bounty-1",
      title: "Kilimani Ridge Drive",
      description: null,
      totalBounty: 100,
      bountyClaimed: 10,
      paymentId: "pay-bounty-1",
      mode: "SURVIVAL_ESCROW" as const,
      radius: 5,
      centerLatitude: -1.286,
      centerLongitude: 36.817,
      boundaryGeoJson: null,
      h3Coverage: [],
      h3Resolution: null,
      location: null,
      creatorId: "sponsor-1",
      startDate: new Date(NOW.getTime() - 450 * DAY_MS),
      endDate: new Date(NOW.getTime() - 420 * DAY_MS),
      survival90SweptAt: null,
      survival365SweptAt: null,
      sweepEmptyTranchesToGlobal: false,
      rolloverCycle: 0,
      maxRolloverCycles: 2,
      taxRateApplied: 0.1,
      rolledFromBountyId: null,
      rolledFromStage: null,
      groveId: "grove-1",
    };
    const historicalTrees = [
      { id: "tree-1", localBountyId: "bounty-1", groveId: "grove-1" },
    ];
    const createdChildren: Array<Record<string, unknown>> = [];
    let survivalListCalls = 0;
    const tx = {
      localBounty: {
        findMany: vi.fn(async (args: { where: { mode: string } }) => {
          if (args.where.mode === "SURVIVAL_ESCROW") {
            survivalListCalls += 1;
            if (survivalListCalls > 1) return [];
            return [
              {
                id: parentBounty.id,
                totalBounty: parentBounty.totalBounty,
                bountyClaimed: parentBounty.bountyClaimed,
                endDate: parentBounty.endDate,
                survival90SweptAt: null,
                survival365SweptAt: null,
              },
            ];
          }
          return [];
        }),
        findUnique: vi.fn(async () => ({ ...parentBounty })),
        updateMany: vi.fn(async () => ({ count: 1 })),
        create: vi.fn(async (args: { data: Record<string, unknown> }) => {
          createdChildren.push(args.data);
          return { id: `child-${createdChildren.length}` };
        }),
      },
      bountyTrancheReward: { findMany: vi.fn(async () => []) },
      tree: { count: vi.fn(async () => 0) },
      pot: { updateMany: vi.fn(async () => ({ count: 1 })) },
    };
    const fakePrisma = {
      ...tx,
      $transaction: vi.fn(
        async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
      ),
    };

    const result = await sweepExpiredBountyTranches(fakePrisma as never, {
      treeRewardPotName: "Planter / Verifier Rewards Pot",
      localBountyTax: 0.1,
      now: () => NOW,
    });

    expect(result.totalRolledOverPi).toBeGreaterThan(0);
    expect(createdChildren.length).toBeGreaterThan(0);
    for (const child of createdChildren) {
      expect(child.groveId).toBe(grove.id);
      expect(child.rolledFromBountyId).toBe(parentBounty.id);
    }
    // Parent bounty, Grove, and historical Trees are never deleted or detached.
    expect(fakePrisma.localBounty.updateMany).toHaveBeenCalled();
    expect(parentBounty.groveId).toBe("grove-1");
    expect(grove).toEqual({
      id: "grove-1",
      slug: "kilimani-ridge",
      name: "Kilimani Ridge",
    });
    expect(historicalTrees).toEqual([
      { id: "tree-1", localBountyId: "bounty-1", groveId: "grove-1" },
    ]);
  });

  it("permits attaching a second Local Bounty to the same owned Grove", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userFindUnique.mockResolvedValue({
      points: 100,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
    mocks.groveFindUnique.mockResolvedValue({
      id: "grove-1",
      sponsorUserId: CALLER.id,
    });
    mocks.userUpdate.mockResolvedValue({
      createdBounties: [{ id: "bounty-2" }],
    });
    mocks.transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: {
            findUnique: mocks.userFindUnique,
            update: mocks.userUpdate,
          },
          localBounty: { count: mocks.localBountyCount },
          grove: { findUnique: mocks.groveFindUnique },
        }),
    );

    const result = await createBounty({
      accessToken: "tok-1",
      title: "Kilimani Ridge Round 2",
      description: "Continue the ridge campaign",
      totalBounty: 10,
      radius: 1,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + DAY_MS),
      centerLatitude: -1.286,
      centerLongitude: 36.817,
      groveId: "grove-1",
    });

    expect(result).toEqual({ success: true, localBountyId: "bounty-2" });
    expect(mocks.groveFindUnique).toHaveBeenCalledWith({
      where: { id: "grove-1" },
      select: { id: true, sponsorUserId: true, h3Coverage: true },
    });
    const updateArgs = mocks.userUpdate.mock.calls[0]?.[0] as {
      data: { createdBounties: { create: Record<string, unknown> } };
    };
    expect(updateArgs.data.createdBounties.create).toMatchObject({
      title: "Kilimani Ridge Round 2",
      groveId: "grove-1",
      taxRateApplied: localBountyLogicConfig.tax,
    });
  });

  it("rejects linking a Local Bounty to a Grove the caller does not sponsor", async () => {
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userFindUnique.mockResolvedValue({
      points: 100,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
    mocks.groveFindUnique.mockResolvedValue({
      id: "grove-other",
      sponsorUserId: "someone-else",
    });
    mocks.transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: {
            findUnique: mocks.userFindUnique,
            update: mocks.userUpdate,
          },
          localBounty: { count: mocks.localBountyCount },
          grove: { findUnique: mocks.groveFindUnique },
        }),
    );

    const result = await createBounty({
      accessToken: "tok-1",
      title: "Hijack attempt",
      description: "Should not link",
      totalBounty: 10,
      radius: 1,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + DAY_MS),
      centerLatitude: -1.286,
      centerLongitude: 36.817,
      groveId: "grove-other",
    });

    expect(result.success).toBe(false);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});
