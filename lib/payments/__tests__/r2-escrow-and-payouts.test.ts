import { describe, expect, it, vi } from "vitest";

import {
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import {
  clampBountyClaimedAfterReversal,
  decideBountyClaim,
  decideSurvivalTrancheClaim,
  floorToStroops,
  getPaymentDisplayLabel,
  isA2UPaymentType,
} from "@/lib/payments/rules";
import {
  CALLER,
  NOW,
  completionHarness,
  makeBounty,
  makeClaim,
  makeStoredPayment,
  makeTranche,
  makeUser,
  setupStores,
} from "./fixtures";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  getWeightedShares,
} from "@/lib/local-bounty/utils";
import { createTestPaymentHarness } from "@/lib/payments/testing";
import type { SurvivalTrancheClaimSnapshot } from "@/lib/payments/types";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("Track 1 SURVIVAL_ESCROW tranche budgets and unlock dates", () => {
  it("splits 100 Pi into 10 tax + 90 escrow across 27 / 31.5 / 31.5 tranches", () => {
    const tax = floorToStroops(100 * localBountyLogicConfig.tax);
    const planting = getTrancheBudgetPi(100, 0.1, "PLANTING");
    const survival90 = getTrancheBudgetPi(100, 0.1, "SURVIVAL_90D");
    const survival365 = getTrancheBudgetPi(100, 0.1, "SURVIVAL_365D");

    expect(tax).toBe(10);
    expect(planting).toBe(27);
    expect(survival90).toBe(31.5);
    expect(survival365).toBe(31.5);
    expect(planting + survival90 + survival365).toBe(90);
    expect(tax + planting + survival90 + survival365).toBe(100);
    // Never the double-taxed 81 Pi split.
    expect(planting + survival90 + survival365).not.toBe(81);
  });

  it("books only the 10 Pi deposit tax to bountyClaimed on a 100 Pi SURVIVAL_ESCROW deposit", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-deposit",
        type: "LOCAL_BOUNTY",
        amount: 100,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            id: "bounty-1",
            totalBounty: 100,
            creatorId: CALLER.id,
            mode: "SURVIVAL_ESCROW",
          }),
        ],
      },
    });

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-deposit",
    });

    expect(result).toMatchObject({ ok: true, alreadyCompleted: false });
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-deposit",
      bountyClaimed: 10,
    });
    const tranches =
      getTrancheBudgetPi(100, localBountyLogicConfig.tax, "PLANTING") +
      getTrancheBudgetPi(100, localBountyLogicConfig.tax, "SURVIVAL_90D") +
      getTrancheBudgetPi(100, localBountyLogicConfig.tax, "SURVIVAL_365D");
    expect(tranches).toBe(90);
    expect(10 + tranches).toBe(100);
  });

  it("keeps stroop-exact residual accounting for fractional bounties", () => {
    const totalBounty = 29.99;
    const tax = floorToStroops(totalBounty * localBountyLogicConfig.tax);
    const planting = getTrancheBudgetPi(
      totalBounty,
      localBountyLogicConfig.tax,
      "PLANTING",
    );
    const survival90 = getTrancheBudgetPi(
      totalBounty,
      localBountyLogicConfig.tax,
      "SURVIVAL_90D",
    );
    const survival365 = getTrancheBudgetPi(
      totalBounty,
      localBountyLogicConfig.tax,
      "SURVIVAL_365D",
    );

    expect(floorToStroops(tax + planting + survival90 + survival365)).toBe(
      totalBounty,
    );
    expect(floorToStroops(planting + survival90 + survival365)).toBe(
      floorToStroops(totalBounty - tax),
    );
  });

  it("computes unlock dates at endDate, +120d, and +410d", () => {
    const endDate = new Date("2026-01-01T00:00:00.000Z");
    expect(getTrancheUnlockDate(endDate, "PLANTING").getTime()).toBe(
      endDate.getTime(),
    );
    expect(getTrancheUnlockDate(endDate, "SURVIVAL_90D").getTime()).toBe(
      endDate.getTime() +
        survivalEscrowConfig.day90UnlockOffsetDays * DAY_MS,
    );
    expect(getTrancheUnlockDate(endDate, "SURVIVAL_365D").getTime()).toBe(
      endDate.getTime() +
        survivalEscrowConfig.day365UnlockOffsetDays * DAY_MS,
    );
  });

  it("reuses the exact 6 * planted + 2 * verified weighted share formula", () => {
    expect(getWeightedShares({ treesPlanted: 1, treesVerified: 2 })).toBe(10);
    expect(getWeightedShares({ treesPlanted: 0, treesVerified: 0 })).toBe(0);
  });
});

describe("EPOCH_PAYOUT A2U support", () => {
  it("recognizes EPOCH_PAYOUT as an A2U payment type and labels it", () => {
    expect(isA2UPaymentType("EPOCH_PAYOUT")).toBe(true);
    expect(isA2UPaymentType("CLAIM_REWARD")).toBe(true);
    expect(isA2UPaymentType("POINTS_EXCHANGE")).toBe(true);
    expect(isA2UPaymentType("SUBSCRIBE")).toBe(false);
    expect(getPaymentDisplayLabel("EPOCH_PAYOUT")).toBe("Epoch Payout");
  });
});

describe("decideBountyClaim mode guard", () => {
  it("rejects legacy claims for SURVIVAL_ESCROW bounties with 409 not_claimable", () => {
    const snapshot = {
      reward: {
        id: "reward-1",
        userId: CALLER.id,
        uid: CALLER.uid,
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          mode: "SURVIVAL_ESCROW" as const,
          endDate: new Date(NOW.getTime() - 1_000),
          unclaimed: [{ treesPlanted: 1, treesVerified: 0 }],
        },
      },
    };

    expect(decideBountyClaim(snapshot, CALLER.id, NOW)).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
      message: "Use survival tranche claim for this bounty",
    });
  });

  it("defaults omitted mode to QUICK_PLANTING and distributes the full remaining 90 Pi", () => {
    const snapshot = {
      reward: {
        id: "reward-1",
        userId: CALLER.id,
        uid: CALLER.uid,
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          endDate: new Date(NOW.getTime() - 1_000),
          unclaimed: [{ treesPlanted: 1, treesVerified: 0 }],
        },
      },
    };

    expect(decideBountyClaim(snapshot, CALLER.id, NOW)).toEqual({
      action: "claim",
      amount: 90,
      uid: CALLER.uid,
    });
  });

  it("pays two equal QUICK_PLANTING claimants 45 Pi each for the untouched 90 Pi", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: CALLER.id, uid: CALLER.uid }),
          makeUser({ id: "user-2", uid: "uid-2", username: "bob" }),
        ],
        bounties: [
          makeBounty({
            id: "bounty-quick",
            totalBounty: 100,
            bountyClaimed: 10,
            paymentId: "pay-fund",
            mode: "QUICK_PLANTING",
            endDate: new Date(NOW.getTime() - DAY_MS),
          }),
        ],
        claims: [
          makeClaim({
            id: "reward-1",
            localBountyId: "bounty-quick",
            userId: CALLER.id,
            treesPlanted: 1,
            treesVerified: 0,
          }),
          makeClaim({
            id: "reward-2",
            localBountyId: "bounty-quick",
            userId: "user-2",
            treesPlanted: 1,
            treesVerified: 0,
          }),
        ],
      },
    });

    const first = await harness.settlement.claimReward(CALLER, "reward-1");
    const second = await harness.settlement.claimReward(
      { id: "user-2", uid: "uid-2" },
      "reward-2",
    );

    expect(first).toEqual({ ok: true, rewardId: "reward-1", amount: 45 });
    expect(second).toEqual({ ok: true, rewardId: "reward-2", amount: 45 });
    expect(harness.stores.bounties.get("bounty-quick")?.bountyClaimed).toBe(
      100,
    );
  });
});

function makeTrancheSnapshot(overrides: {
  reward?: Partial<NonNullable<SurvivalTrancheClaimSnapshot["reward"]>>;
  bounty?: Partial<
    NonNullable<SurvivalTrancheClaimSnapshot["reward"]>["bounty"]
  >;
} = {}): SurvivalTrancheClaimSnapshot {
  const baseReward = {
    id: "tranche-1",
    userId: CALLER.id,
    uid: CALLER.uid,
    stage: "SURVIVAL_90D" as const,
    isClaimed: false,
    treesPlanted: 1,
    treesVerified: 0,
    claimedAmount: null,
    bounty: {
      id: "bounty-1",
      totalBounty: 100,
      bountyClaimed: 10,
      paymentId: "pay-fund",
      mode: "SURVIVAL_ESCROW" as const,
      endDate: new Date(NOW.getTime() - 121 * DAY_MS),
      survival90SweptAt: null,
      survival365SweptAt: null,
      stageRewards: [
        {
          userId: CALLER.id,
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: false,
          claimedAmount: null,
        },
        {
          userId: "user-2",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: false,
          claimedAmount: null,
        },
      ],
    },
  };

  return {
    reward: {
      ...baseReward,
      ...overrides.reward,
      bounty: {
        ...baseReward.bounty,
        ...overrides.bounty,
      },
    },
  };
}

describe("decideSurvivalTrancheClaim", () => {
  it("computes a proportional SURVIVAL_90D share after endDate + 120d", () => {
    const snapshot = makeTrancheSnapshot({
      reward: { treesPlanted: 2 },
      bounty: {
        stageRewards: [
          {
            userId: CALLER.id,
            treesPlanted: 2,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
          },
          {
            userId: "user-2",
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
          },
        ],
      },
    });

    // Budget 31.5 Pi, shares 12 of 18 => 21 Pi.
    expect(decideSurvivalTrancheClaim(snapshot, CALLER.id, NOW)).toEqual({
      action: "claim",
      amount: 21,
      uid: CALLER.uid,
    });
  });

  it("rejects a SURVIVAL_90D claim before endDate + 120d", () => {
    const snapshot = makeTrancheSnapshot({
      bounty: { endDate: new Date(NOW.getTime() - 119 * DAY_MS) },
    });
    expect(decideSurvivalTrancheClaim(snapshot, CALLER.id, NOW)).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
    });
  });

  it("rejects missing, foreign, already-claimed, non-escrow, unfunded, and swept claims", () => {
    expect(
      decideSurvivalTrancheClaim({ reward: null }, CALLER.id, NOW),
    ).toMatchObject({ action: "reject", code: "not_found", status: 404 });

    expect(
      decideSurvivalTrancheClaim(makeTrancheSnapshot(), "other-user", NOW),
    ).toMatchObject({ action: "reject", code: "forbidden", status: 403 });

    expect(
      decideSurvivalTrancheClaim(
        makeTrancheSnapshot({ reward: { isClaimed: true } }),
        CALLER.id,
        NOW,
      ),
    ).toMatchObject({ action: "reject", code: "not_claimable", status: 409 });

    expect(
      decideSurvivalTrancheClaim(
        makeTrancheSnapshot({ bounty: { mode: "QUICK_PLANTING" } }),
        CALLER.id,
        NOW,
      ),
    ).toMatchObject({ action: "reject", code: "not_claimable", status: 409 });

    expect(
      decideSurvivalTrancheClaim(
        makeTrancheSnapshot({ bounty: { paymentId: null } }),
        CALLER.id,
        NOW,
      ),
    ).toMatchObject({ action: "reject", status: 409 });

    expect(
      decideSurvivalTrancheClaim(
        makeTrancheSnapshot({
          bounty: { survival90SweptAt: new Date(NOW.getTime() - 1_000) },
        }),
        CALLER.id,
        NOW,
      ),
    ).toMatchObject({ action: "reject", code: "not_claimable", status: 409 });
  });

  it("is order-independent and clamps against already claimed tranche budget", () => {
    const baseStages = [
      {
        userId: CALLER.id,
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: false,
        claimedAmount: null,
      },
      {
        userId: "user-2",
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: false,
        claimedAmount: null,
      },
    ];

    const second = makeTrancheSnapshot({
      reward: {
        id: "tranche-2",
        userId: "user-2",
        uid: "uid-2",
        treesPlanted: 1,
      },
      bounty: {
        bountyClaimed: 10 + floorToStroops(31.5 * 0.5),
        stageRewards: [
          {
            userId: CALLER.id,
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: true,
            claimedAmount: floorToStroops(31.5 * 0.5),
          },
          baseStages[1],
        ],
      },
    });

    expect(
      decideSurvivalTrancheClaim(second, "user-2", NOW),
    ).toEqual({
      action: "claim",
      amount: floorToStroops(31.5 * 0.5),
      uid: "uid-2",
    });
  });
});

function createSweepPrisma(
  seed: Readonly<{
    bounties: readonly {
      id: string;
      totalBounty: number;
      bountyClaimed: number;
      paymentId: string | null;
      mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
      endDate: Date;
      startDate?: Date;
      title?: string;
      description?: string | null;
      radius?: number;
      centerLatitude?: number;
      centerLongitude?: number;
      location?: string | null;
      creatorId?: string;
      survival90SweptAt: Date | null;
      survival365SweptAt: Date | null;
      sweepEmptyTranchesToGlobal?: boolean;
      rolloverCycle?: number;
      maxRolloverCycles?: number;
      taxRateApplied?: number;
      rolledFromBountyId?: string | null;
      rolledFromStage?: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D" | null;
    }[];
    tranches?: readonly {
      id: string;
      localBountyId: string;
      stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
      treesPlanted: number;
      treesVerified: number;
      isClaimed?: boolean;
      claimedAmount?: number | null;
    }[];
    pots: Record<string, number>;
  }>,
) {
  const bounties = seed.bounties.map((bounty) => ({
    title: "Bounty",
    description: null,
    radius: 5,
    centerLatitude: 0,
    centerLongitude: 0,
    location: null,
    creatorId: "creator-1",
    sweepEmptyTranchesToGlobal: false,
    rolloverCycle: 0,
    maxRolloverCycles: 2,
    taxRateApplied: 0.1,
    rolledFromBountyId: null,
    rolledFromStage: null,
    ...bounty,
    endDate: new Date(bounty.endDate.getTime()),
    startDate: bounty.startDate
      ? new Date(bounty.startDate.getTime())
      : new Date(bounty.endDate.getTime() - 30 * DAY_MS),
  }));
  const tranches = (seed.tranches ?? []).map((row) => ({
    ...row,
    isClaimed: row.isClaimed ?? false,
    claimedAmount: row.claimedAmount ?? null,
  }));
  const pots = new Map(Object.entries(seed.pots));
  const cloneBounty = (bounty: (typeof bounties)[number]) => ({
    ...bounty,
    endDate: new Date(bounty.endDate.getTime()),
    startDate: new Date(bounty.startDate.getTime()),
    survival90SweptAt: bounty.survival90SweptAt
      ? new Date(bounty.survival90SweptAt.getTime())
      : null,
    survival365SweptAt: bounty.survival365SweptAt
      ? new Date(bounty.survival365SweptAt.getTime())
      : null,
  });

  const matchesBountyWhere = (
    bounty: (typeof bounties)[number],
    where: Record<string, unknown>,
  ): boolean => {
    if (where.id !== undefined) {
      const id = where.id as string | { gt?: string };
      if (typeof id === "string") {
        if (bounty.id !== id) return false;
      } else if (id && typeof id === "object" && "gt" in id) {
        if (!(bounty.id > (id.gt as string))) return false;
      }
    }
    if (where.mode !== undefined && bounty.mode !== where.mode) return false;
    if (where.paymentId !== undefined) {
      const paymentId = where.paymentId as null | { not?: null };
      if (paymentId && typeof paymentId === "object" && "not" in paymentId) {
        if (bounty.paymentId === null) return false;
      } else if (bounty.paymentId !== paymentId) return false;
    }
    if (where.endDate !== undefined) {
      const endDate = where.endDate as { lte?: Date };
      if (endDate?.lte && bounty.endDate.getTime() > endDate.lte.getTime()) {
        return false;
      }
    }
    if (where.bountyClaimed !== undefined) {
      if (bounty.bountyClaimed !== where.bountyClaimed) return false;
    }
    if (where.survival90SweptAt === null && bounty.survival90SweptAt !== null) {
      return false;
    }
    if (
      where.survival365SweptAt === null &&
      bounty.survival365SweptAt !== null
    ) {
      return false;
    }
    return true;
  };

  const client = {
    localBounty: {
      findMany: vi.fn(
        async (args: {
          where: Record<string, unknown>;
          take?: number;
        }) =>
          bounties
            .filter((bounty) => matchesBountyWhere(bounty, args.where))
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(0, args.take ?? bounties.length)
            .map(cloneBounty),
      ),
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const bounty = bounties.find((item) => item.id === args.where.id);
        return bounty ? cloneBounty(bounty) : null;
      }),
      create: vi.fn(
        async (args: {
          data: Partial<(typeof bounties)[number]> & { id?: string };
        }) => {
          const data = args.data;
          const row = {
            id:
              typeof data.id === "string"
                ? data.id
                : `rollover-${bounties.length + 1}`,
            title: data.title ?? "Bounty",
            description: data.description ?? null,
            totalBounty: data.totalBounty ?? 0,
            bountyClaimed: data.bountyClaimed ?? 0,
            paymentId: data.paymentId ?? null,
            creatorId: data.creatorId ?? "creator-1",
            mode: data.mode ?? ("SURVIVAL_ESCROW" as const),
            endDate: data.endDate
              ? new Date(data.endDate.getTime())
              : new Date(0),
            startDate: data.startDate
              ? new Date(data.startDate.getTime())
              : new Date(0),
            radius: data.radius ?? 5,
            centerLatitude: data.centerLatitude ?? 0,
            centerLongitude: data.centerLongitude ?? 0,
            location: data.location ?? null,
            survival90SweptAt: data.survival90SweptAt
              ? new Date(data.survival90SweptAt.getTime())
              : null,
            survival365SweptAt: data.survival365SweptAt
              ? new Date(data.survival365SweptAt.getTime())
              : null,
            sweepEmptyTranchesToGlobal:
              data.sweepEmptyTranchesToGlobal ?? false,
            rolloverCycle: data.rolloverCycle ?? 0,
            maxRolloverCycles: data.maxRolloverCycles ?? 2,
            taxRateApplied: data.taxRateApplied ?? 0.1,
            rolledFromBountyId: data.rolledFromBountyId ?? null,
            rolledFromStage: data.rolledFromStage ?? null,
          };
          bounties.push(row);
          return cloneBounty(row);
        },
      ),
      updateMany: vi.fn(
        async (args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const bounty of bounties) {
            if (!matchesBountyWhere(bounty, args.where)) continue;
            count += 1;
            if (typeof args.data.bountyClaimed === "number") {
              bounty.bountyClaimed = args.data.bountyClaimed;
            } else {
              const claimed = args.data.bountyClaimed as
                | { increment?: number }
                | undefined;
              if (claimed?.increment) {
                bounty.bountyClaimed += claimed.increment;
              }
            }
            if (args.data.survival90SweptAt instanceof Date) {
              bounty.survival90SweptAt = new Date(
                args.data.survival90SweptAt.getTime(),
              );
            }
            if (args.data.survival365SweptAt instanceof Date) {
              bounty.survival365SweptAt = new Date(
                args.data.survival365SweptAt.getTime(),
              );
            }
          }
          return { count };
        },
      ),
    },
    bountyTrancheReward: {
      findMany: vi.fn(
        async (args: { where?: { localBountyId?: string; stage?: string } }) =>
          tranches.filter(
            (row) =>
              (args.where?.localBountyId === undefined ||
                row.localBountyId === args.where.localBountyId) &&
              (args.where?.stage === undefined ||
                row.stage === args.where.stage),
          ),
      ),
      count: vi.fn(
        async (args: {
          where: { localBountyId: string; stage: string };
        }) =>
          tranches.filter(
            (row) =>
              row.localBountyId === args.where.localBountyId &&
              row.stage === args.where.stage &&
              (row.treesPlanted > 0 || row.treesVerified > 0),
          ).length,
      ),
    },
    participantReward: {
      count: vi.fn(async () => 0),
    },
    tree: {
      count: vi.fn(async () => 0),
    },
    pot: {
      updateMany: vi.fn(
        async (args: {
          where: { name: string };
          data: { balance: { increment: number } };
        }) => {
          if (!pots.has(args.where.name)) return { count: 0 };
          pots.set(
            args.where.name,
            (pots.get(args.where.name) ?? 0) +
              args.data.balance.increment,
          );
          return { count: 1 };
        },
      ),
    },
    $transaction: vi.fn(
      async (fn: (tx: typeof client) => Promise<unknown>) => fn(client),
    ),
    transactionCalls: [] as unknown[],
  };

  return { prisma: client, bounties, tranches, pots };
}

describe("SURVIVAL_ESCROW tranche claims and empty-tranche sweep", () => {
  function trancheSeed() {
    return {
      users: [
        makeUser({ id: CALLER.id, uid: CALLER.uid }),
        makeUser({ id: "user-2", uid: "uid-2", username: "bob" }),
      ],
      bounties: [
        makeBounty({
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 120 * DAY_MS),
        }),
      ],
      trancheRewards: [
        makeTranche({
          id: "tranche-u1",
          localBountyId: "bounty-1",
          userId: CALLER.id,
          stage: "SURVIVAL_90D",
          treesPlanted: 2,
          treesVerified: 0,
        }),
        makeTranche({
          id: "tranche-u2",
          localBountyId: "bounty-1",
          userId: "user-2",
          stage: "SURVIVAL_90D",
          treesPlanted: 1,
          treesVerified: 0,
        }),
      ],
    };
  }

  it("rejects a SURVIVAL_90D claim before endDate + 120d", async () => {
    const seed = trancheSeed();
    seed.bounties = [
      makeBounty({
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-fund",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - 119 * DAY_MS),
      }),
    ];
    const harness = createTestPaymentHarness({ now: NOW, seed });

    const result = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.stores.trancheRewards.get("tranche-u1")?.isClaimed).toBe(
      false,
    );
    expect(harness.events.sent).toHaveLength(0);
  });

  it("pays surviving trees proportionally after unlock, bounds bountyClaimed, and emits CLAIM_REWARD", async () => {
    const harness = createTestPaymentHarness({ now: NOW, seed: trancheSeed() });

    const first = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );

    expect(first).toEqual({
      ok: true,
      trancheRewardId: "tranche-u1",
      amount: 21,
    });
    expect(harness.stores.trancheRewards.get("tranche-u1")).toMatchObject({
      isClaimed: true,
      claimedAmount: 21,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(31);
    expect(harness.events.sent).toEqual([
      {
        id: "payments/app-to-user:CLAIM_REWARD:tranche-u1",
        name: "payments/app-to-user",
        data: {
          amount: 21,
          memo: `${harness.config.siteName} Local Bounty Survival Escrow Payout`,
          purpose: "tranche-u1",
          type: "CLAIM_REWARD",
          uid: CALLER.uid,
        },
      },
    ]);

    const repeated = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );
    expect(repeated).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });

    const second = await harness.settlement.claimBountyTranche(
      { id: "user-2", uid: "uid-2" },
      "tranche-u2",
    );
    expect(second).toEqual({
      ok: true,
      trancheRewardId: "tranche-u2",
      amount: 10.5,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(41.5);
  });

  it("pays 100% of a tax-exempt rollover child bounty across 30/35/35 tranches with zero double-taxation", async () => {
    const seed = trancheSeed();
    seed.bounties = [
      makeBounty({
        id: "child-1",
        totalBounty: 31.5,
        bountyClaimed: 0,
        paymentId: "rollover:parent-1:SURVIVAL_90D",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - 411 * DAY_MS),
        taxRateApplied: 0,
      }),
    ];
    seed.trancheRewards = [
      makeTranche({
        id: "child-planting",
        localBountyId: "child-1",
        userId: CALLER.id,
        stage: "PLANTING",
        treesPlanted: 1,
        treesVerified: 0,
      }),
      makeTranche({
        id: "child-90d",
        localBountyId: "child-1",
        userId: CALLER.id,
        stage: "SURVIVAL_90D",
        treesPlanted: 1,
        treesVerified: 0,
      }),
      makeTranche({
        id: "child-365d",
        localBountyId: "child-1",
        userId: CALLER.id,
        stage: "SURVIVAL_365D",
        treesPlanted: 1,
        treesVerified: 0,
      }),
    ];
    const harness = createTestPaymentHarness({ now: NOW, seed });

    const planting = await harness.settlement.claimBountyTranche(
      CALLER,
      "child-planting",
    );
    const survival90 = await harness.settlement.claimBountyTranche(
      CALLER,
      "child-90d",
    );
    const survival365 = await harness.settlement.claimBountyTranche(
      CALLER,
      "child-365d",
    );

    expect(planting).toEqual({
      ok: true,
      trancheRewardId: "child-planting",
      amount: 9.45,
    });
    expect(survival90).toEqual({
      ok: true,
      trancheRewardId: "child-90d",
      amount: 11.025,
    });
    expect(survival365).toEqual({
      ok: true,
      trancheRewardId: "child-365d",
      amount: 11.025,
    });
    expect(harness.stores.bounties.get("child-1")?.bountyClaimed).toBeCloseTo(
      31.5,
      7,
    );
  });

  it("clamps reversal against taxRateApplied: 0 instead of the default 10% floor", () => {
    expect(
      clampBountyClaimedAfterReversal({
        totalBounty: 31.5,
        bountyClaimed: 2,
        paymentId: "rollover:parent-1:SURVIVAL_90D",
        reversedAmount: 1,
        taxRateApplied: 0,
      }),
    ).toBe(1);
    expect(
      clampBountyClaimedAfterReversal({
        totalBounty: 31.5,
        bountyClaimed: 2,
        paymentId: "pay-funded",
        reversedAmount: 1,
        taxRateApplied: 0.1,
      }),
    ).toBeCloseTo(3.15, 7);
  });

  it("rolls back a committed tranche claim when event emit fails and allows retry", async () => {
    const onEventError = vi.fn();
    const seed = trancheSeed();
    seed.bounties = [
      makeBounty({
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-fund",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - DAY_MS),
      }),
    ];
    seed.trancheRewards = [
      makeTranche({
        id: "tranche-u1",
        localBountyId: "bounty-1",
        userId: CALLER.id,
        stage: "PLANTING",
        treesPlanted: 1,
        treesVerified: 0,
      }),
    ];
    const harness = createTestPaymentHarness({
      now: NOW,
      seed,
      onEventError,
    });
    harness.events.failNext(new Error("inngest unavailable"));

    const failed = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );

    expect(failed).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: false,
    });
    expect(harness.stores.trancheRewards.get("tranche-u1")).toMatchObject({
      isClaimed: false,
      claimedAmount: null,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(10);
    expect(onEventError).toHaveBeenCalledWith(
      expect.any(Error),
      "payments/app-to-user",
    );

    const retry = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );
    expect(retry).toEqual({
      ok: true,
      trancheRewardId: "tranche-u1",
      amount: 27,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(37);
  });

  it("does not roll back when a non-cancelled CLAIM_REWARD payment already exists", async () => {
    const onEventError = vi.fn();
    const seed = trancheSeed();
    seed.bounties = [
      makeBounty({
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-fund",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - DAY_MS),
      }),
    ];
    seed.trancheRewards = [
      makeTranche({
        id: "tranche-u1",
        localBountyId: "bounty-1",
        userId: CALLER.id,
        stage: "PLANTING",
        treesPlanted: 1,
        treesVerified: 0,
      }),
    ];
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        ...seed,
        payments: [
          {
            paymentId: "pay-existing",
            amount: 27,
            type: "CLAIM_REWARD",
            purposeId: "tranche-u1",
            status: "INITIALIZED",
            txId: null,
            isRefunded: false,
          },
        ],
      },
      onEventError,
    });
    harness.events.failNext(new Error("inngest unavailable"));

    const failed = await harness.settlement.claimBountyTranche(
      CALLER,
      "tranche-u1",
    );

    expect(failed).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: true,
    });
    expect(harness.stores.trancheRewards.get("tranche-u1")).toMatchObject({
      isClaimed: true,
      claimedAmount: 27,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(37);
  });

  it("persists tranche claims through the Prisma payout adapter with guarded writes", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      userId: CALLER.id,
      stage: "SURVIVAL_90D",
      isClaimed: false,
      claimedAmount: null,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: CALLER.uid },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-fund",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - 121 * DAY_MS),
        survival90SweptAt: null,
        survival365SweptAt: null,
      },
    });
    prisma.bountyTrancheReward.findMany.mockResolvedValueOnce([
      {
        userId: CALLER.id,
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: false,
        claimedAmount: null,
      },
      {
        userId: "user-2",
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: false,
        claimedAmount: null,
      },
    ]);
    prisma.bountyTrancheReward.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    const decision = await stores.claims.claimTranche(
      "tranche-1",
      CALLER.id,
      NOW,
      (snapshot) => decideSurvivalTrancheClaim(snapshot, CALLER.id, NOW),
    );

    expect(decision).toEqual({
      action: "claim",
      amount: 15.75,
      uid: CALLER.uid,
    });
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledWith({
      where: { id: "tranche-1", userId: CALLER.id, isClaimed: false },
      data: { isClaimed: true, claimedAmount: 15.75, updatedAt: NOW },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: { increment: 15.75 } },
    });
  });

  it("rolls back Prisma tranche claims only when no non-cancelled payment exists", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      userId: CALLER.id,
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 15.75,
    });
    prisma.bountyTrancheReward.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 100,
      bountyClaimed: 25.75,
      paymentId: "pay-fund",
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.claims.rollbackTrancheClaim({
        trancheRewardId: "tranche-1",
        callerId: CALLER.id,
        amount: 15.75,
      }),
    ).resolves.toEqual({ rolledBack: true });
    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "CLAIM_REWARD",
          purposeId: "tranche-1",
          status: { not: "CANCELLED" },
        },
      }),
    );
    expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledWith({
      where: {
        id: "tranche-1",
        userId: CALLER.id,
        isClaimed: true,
      },
      data: {
        isClaimed: false,
        claimedAmount: null,
        updatedAt: expect.any(Date),
      },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: 10 },
    });

    prisma.payment.findFirst.mockResolvedValueOnce({ paymentId: "pay-1" });
    await expect(
      stores.claims.rollbackTrancheClaim({
        trancheRewardId: "tranche-1",
        callerId: CALLER.id,
        amount: 15.75,
      }),
    ).resolves.toEqual({ rolledBack: false });
    expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledTimes(1);
  });

  it("sweeps 31.5 Pi into the Planter / Verifier Rewards Pot when zero trees survived and is idempotent", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const potName = "Planter / Verifier Rewards Pot";
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 37,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
          survival90SweptAt: null,
          survival365SweptAt: null,
          sweepEmptyTranchesToGlobal: true,
        },
      ],
      tranches: [
        {
          id: "planting-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 27,
        },
      ],
      pots: { [potName]: 5 },
    });

    const options = {
      treeRewardPotName: potName,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };
    const first = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );

    expect(first).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      swept365Count: 0,
      totalSweptPi: 31.5,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 68.5,
      survival90SweptAt: NOW,
      survival365SweptAt: null,
    });
    expect(fake.pots.get(potName)).toBe(36.5);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBe(68.5);
    expect(fake.pots.get(potName)).toBe(36.5);
    expect(fake.bounties[0]?.survival90SweptAt).toEqual(NOW);
  });

  it("does not sweep a tranche with surviving tree activity", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const potName = "Planter / Verifier Rewards Pot";
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 37,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
          survival90SweptAt: null,
          survival365SweptAt: null,
        },
      ],
      tranches: [
        {
          id: "planting-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 27,
        },
        {
          id: "tranche-1",
          localBountyId: "bounty-1",
          stage: "SURVIVAL_90D",
          treesPlanted: 1,
          treesVerified: 0,
        },
      ],
      pots: { [potName]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: potName,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 37,
      survival90SweptAt: null,
    });
    expect(fake.pots.get(potName)).toBe(5);
  });

  it("sweeps the 365D tranche only after endDate + 410d", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const potName = "Planter / Verifier Rewards Pot";
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 400 * DAY_MS),
          survival90SweptAt: null,
          survival365SweptAt: null,
          sweepEmptyTranchesToGlobal: true,
        },
      ],
      pots: { [potName]: 0 },
    });

    const before = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: potName,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });
    // PLANTING and 90D are past unlock and empty, but 365D is not due yet.
    expect(before).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 1,
      swept365Count: 0,
      totalSweptPi: 58.5,
    });
    expect(fake.bounties[0]?.survival90SweptAt).toEqual(NOW);
    expect(fake.bounties[0]?.survival365SweptAt).toBeNull();
    expect(fake.pots.get(potName)).toBe(58.5);

    const later = new Date(NOW.getTime() + 11 * DAY_MS);
    const second = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: potName,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => later,
    });
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 1,
      totalSweptPi: 31.5,
    });
    expect(fake.bounties[0]?.survival365SweptAt).toEqual(later);
    expect(fake.bounties[0]?.bountyClaimed).toBe(100);
    expect(fake.pots.get(potName)).toBe(90);
  });
});

describe("Non-dilutive SUBSCRIBE fulfillment", () => {
  it("credits 100 points, extends supporterUntil by 30d, grants 3 free AI recs, and mints 0 EpochShares", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: subscriptionConfig.fee,
    });
    prisma.user.findUnique.mockResolvedValueOnce({ supporterUntil: null });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.payments.completeU2A({
      paymentId: "pay-sub",
      txid: "tx-sub",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: subscriptionConfig.fee,
    });
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1", supporterUntil: null },
      data: {
        points: { increment: 100 },
        supporterUntil: new Date(
          NOW.getTime() + operationalPointsConfig.supporterDurationDays * DAY_MS,
        ),
        freeAiRecsRemaining: {
          increment: operationalPointsConfig.supporterFreeAiRecs,
        },
      },
    });
    expect(prisma.epochShare.create).not.toHaveBeenCalled();
    expect(prisma.epochShare.createMany).not.toHaveBeenCalled();
  });

  it("extends from max(now, current supporterUntil)", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    const currentUntil = new Date(NOW.getTime() + 10 * DAY_MS);
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: subscriptionConfig.fee,
    });
    prisma.user.findUnique.mockResolvedValueOnce({
      supporterUntil: currentUntil,
    });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

    await stores.payments.completeU2A({
      paymentId: "pay-sub-2",
      txid: "tx-sub-2",
    });

    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          supporterUntil: new Date(
            currentUntil.getTime() +
              operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
        }),
      }),
    );

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: subscriptionConfig.fee,
    });
    prisma.user.findUnique.mockResolvedValueOnce({
      supporterUntil: new Date(NOW.getTime() - 5 * DAY_MS),
    });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

    await stores.payments.completeU2A({
      paymentId: "pay-sub-3",
      txid: "tx-sub-3",
    });

    expect(prisma.user.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          supporterUntil: new Date(
            NOW.getTime() +
              operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
        }),
      }),
    );
  });

  it("applies the same non-dilutive SUBSCRIBE fulfillment in the in-memory harness", async () => {
    const { harness } = completionHarness({
      payment: {
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      },
      seed: {
        users: [
          makeUser({
            points: 10,
            supporterUntil: new Date(NOW.getTime() + 5 * DAY_MS),
            freeAiRecsRemaining: 1,
          }),
        ],
      },
    });

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: false,
    });
    const user = harness.stores.users.get(CALLER.id);
    expect(user?.points).toBe(10 + subscriptionConfig.userPointsPerPi);
    expect(user?.freeAiRecsRemaining).toBe(
      1 + operationalPointsConfig.supporterFreeAiRecs,
    );
    expect(user?.supporterUntil?.getTime()).toBe(
      NOW.getTime() +
        (5 + operationalPointsConfig.supporterDurationDays) * DAY_MS,
    );
  });

  it("stacks two sequential SUBSCRIBE completions to preserve both 30-day windows (60 days total)", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        payments: [
          makeStoredPayment({
            paymentId: "pay-sub-1",
            type: "SUBSCRIBE",
            amount: subscriptionConfig.fee,
            purposeId: CALLER.id,
            status: "INITIALIZED",
          }),
          makeStoredPayment({
            paymentId: "pay-sub-2",
            type: "SUBSCRIBE",
            amount: subscriptionConfig.fee,
            purposeId: CALLER.id,
            status: "INITIALIZED",
          }),
        ],
      },
    });

    const first = await harness.stores.ports.payments.completeU2A({
      paymentId: "pay-sub-1",
      txid: "tx-sub-1",
    });
    const second = await harness.stores.ports.payments.completeU2A({
      paymentId: "pay-sub-2",
      txid: "tx-sub-2",
    });

    expect(first.transitioned).toBe(true);
    expect(second.transitioned).toBe(true);
    const user = harness.stores.users.get(CALLER.id);
    expect(user?.supporterUntil?.getTime()).toBe(
      NOW.getTime() +
        2 * operationalPointsConfig.supporterDurationDays * DAY_MS,
    );
    expect(user?.points).toBe(
      10 + 2 * subscriptionConfig.userPointsPerPi,
    );
    expect(user?.freeAiRecsRemaining).toBe(
      2 * operationalPointsConfig.supporterFreeAiRecs,
    );
  });

  it("stacks two guarded Serializable SUBSCRIBE completions in the Prisma adapter without losing an extension", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    const state: {
      supporterUntil: Date | null;
      points: number;
      free: number;
    } = {
      supporterUntil: null,
      points: 10,
      free: 0,
    };

    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    prisma.payment.findUnique.mockImplementation(async () => ({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: subscriptionConfig.fee,
    }));
    prisma.user.findUnique.mockImplementation(async () => ({
      supporterUntil: state.supporterUntil,
    }));
    prisma.user.updateMany.mockImplementation(async (args: unknown) => {
      const { where, data } = args as {
        where: { id: string; supporterUntil: Date | null };
        data: {
          supporterUntil: Date;
          points: { increment: number };
          freeAiRecsRemaining: { increment: number };
        };
      };
      const current = state.supporterUntil?.getTime() ?? null;
      const expected = where.supporterUntil?.getTime() ?? null;
      if (where.id !== "user-1" || current !== expected) {
        return { count: 0 };
      }
      state.supporterUntil = data.supporterUntil;
      state.points += data.points.increment;
      state.free += data.freeAiRecsRemaining.increment;
      return { count: 1 };
    });

    const first = await stores.payments.completeU2A({
      paymentId: "pay-sub-1",
      txid: "tx-sub-1",
    });
    const second = await stores.payments.completeU2A({
      paymentId: "pay-sub-2",
      txid: "tx-sub-2",
    });

    expect(first).toMatchObject({ transitioned: true, type: "SUBSCRIBE" });
    expect(second).toMatchObject({ transitioned: true, type: "SUBSCRIBE" });
    expect(state.supporterUntil?.getTime()).toBe(
      NOW.getTime() +
        2 * operationalPointsConfig.supporterDurationDays * DAY_MS,
    );
    expect(state.points).toBe(10 + 2 * subscriptionConfig.userPointsPerPi);
    expect(state.free).toBe(2 * operationalPointsConfig.supporterFreeAiRecs);
    expect(prisma.transactionCalls).toEqual([
      { isolationLevel: "Serializable" },
      { isolationLevel: "Serializable" },
    ]);
    expect(prisma.user.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: "user-1", supporterUntil: null },
        data: expect.objectContaining({
          supporterUntil: new Date(
            NOW.getTime() +
              operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
        }),
      }),
    );
    expect(prisma.user.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          id: "user-1",
          supporterUntil: new Date(
            NOW.getTime() +
              operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
        },
        data: expect.objectContaining({
          supporterUntil: new Date(
            NOW.getTime() +
              2 * operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
        }),
      }),
    );
  });
});

