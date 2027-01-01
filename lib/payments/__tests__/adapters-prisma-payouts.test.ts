import { describe, expect, it, vi } from "vitest";

import { STARTER_POINTS } from "@/config/rules";
import {
  decideExchangeSettle,
  decideSurvivalTrancheClaim,
} from "@/lib/payments/rules";
import type {
  BountyClaimDecision,
  ExchangeReserveDecision,
} from "@/lib/payments/types";
import { NOW, TREE_REWARD_POT_NAME, setupStores } from "./fixtures";

function p2034Error(): Error & { code: "P2034" } {
  return Object.assign(new Error("write conflict"), { code: "P2034" as const });
}

describe("createPrismaPaymentStores — claims", () => {
  it("runs Serializable claims inside withSerializableRetry and guards isClaimed", async () => {
    const { stores, prisma } = setupStores();
    const rewardRow = {
      id: "reward-1",
      userId: "user-1",
      isClaimed: false,
      treesPlanted: 2,
      treesVerified: 1,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        endDate: NOW,
        participantRewards: [
          { treesPlanted: 2, treesVerified: 1 },
          { treesPlanted: 1, treesVerified: 0 },
        ],
      },
    };
    prisma.participantReward.findUnique.mockResolvedValueOnce(rewardRow);
    const decision: BountyClaimDecision = {
      action: "claim",
      amount: 7.5,
      uid: "uid-1",
    };
    const decide = vi.fn(() => decision);

    const result = await stores.claims.claim(
      "reward-1",
      "user-1",
      NOW,
      decide,
    );

    expect(result).toEqual(decision);
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(decide).toHaveBeenCalledWith({
      reward: {
        id: "reward-1",
        userId: "user-1",
        uid: "uid-1",
        isClaimed: false,
        treesPlanted: 2,
        treesVerified: 1,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          endDate: NOW,
          pendingStageTrees: 0,
          unclaimed: [
            { treesPlanted: 2, treesVerified: 1 },
            { treesPlanted: 1, treesVerified: 0 },
          ],
        },
      },
    });
    expect(prisma.tree.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          localBountyId: "bounty-1",
          archivedAt: null,
        }),
      }),
    );
    expect(prisma.participantReward.updateMany).toHaveBeenCalledWith({
      where: { id: "reward-1", userId: "user-1", isClaimed: false },
      data: { isClaimed: true, claimedAmount: 7.5, updatedAt: NOW },
    });
    expect(prisma.localBounty.update).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: { increment: 7.5 } },
    });
  });

  it("passes pendingStageTrees from the tree count into the claim snapshot", async () => {
    const { stores, prisma } = setupStores();
    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      isClaimed: false,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        mode: "QUICK_PLANTING",
        endDate: NOW,
        participantRewards: [
          { treesPlanted: 1, treesVerified: 0 },
        ],
      },
    });
    prisma.tree.count.mockResolvedValueOnce(2);
    const decide = vi.fn((): BountyClaimDecision => ({
      action: "reject",
      code: "not_claimable",
      status: 409,
      message: "pending",
    }));

    await stores.claims.claim("reward-1", "user-1", NOW, decide);

    expect(decide).toHaveBeenCalledWith(
      expect.objectContaining({
        reward: expect.objectContaining({
          bounty: expect.objectContaining({ pendingStageTrees: 2 }),
        }),
      }),
    );
  });

  it("stamps updatedAt: now when claiming a survival tranche reward", async () => {
    const { stores, prisma } = setupStores();
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      userId: "user-1",
      stage: "SURVIVAL_90D",
      isClaimed: false,
      claimedAmount: null,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        mode: "SURVIVAL_ESCROW",
        endDate: NOW,
        survival90SweptAt: null,
        survival365SweptAt: null,
      },
    });
    prisma.bountyTrancheReward.findMany.mockResolvedValueOnce([
      {
        userId: "user-1",
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: false,
        claimedAmount: null,
      },
    ]);
    prisma.bountyTrancheReward.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    const decision = { action: "claim" as const, amount: 7.5, uid: "uid-1" };

    const result = await stores.claims.claimTranche(
      "tranche-1",
      "user-1",
      NOW,
      () => decision,
    );

    expect(result).toEqual(decision);
    expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledWith({
      where: { id: "tranche-1", userId: "user-1", isClaimed: false },
      data: { isClaimed: true, claimedAmount: 7.5, updatedAt: NOW },
    });
  });

  it("passes pendingStageTrees from the tree count into the tranche claim snapshot", async () => {
    const { stores, prisma } = setupStores();
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      userId: "user-1",
      stage: "SURVIVAL_90D",
      isClaimed: false,
      claimedAmount: null,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        mode: "SURVIVAL_ESCROW",
        endDate: NOW,
        survival90SweptAt: null,
        survival365SweptAt: null,
      },
    });
    prisma.bountyTrancheReward.findMany.mockResolvedValueOnce([]);
    prisma.tree.count.mockResolvedValueOnce(1);
    const reject = {
      action: "reject" as const,
      code: "not_claimable" as const,
      status: 409 as const,
      message: "Payouts open once all trees in this stage finish verification",
    };
    const decide = vi.fn(() => reject);

    await expect(
      stores.claims.claimTranche("tranche-1", "user-1", NOW, decide),
    ).resolves.toEqual(reject);

    expect(decide).toHaveBeenCalledWith(
      expect.objectContaining({
        reward: expect.objectContaining({
          stage: "SURVIVAL_90D",
          bounty: expect.objectContaining({
            pendingStageTrees: 1,
          }),
        }),
      }),
    );
    expect(prisma.tree.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          localBountyId: "bounty-1",
          archivedAt: null,
          OR: expect.arrayContaining([
            expect.objectContaining({
              milestones: {
                some: expect.objectContaining({ stage: "SURVIVAL_90D" }),
              },
            }),
          ]),
        }),
      }),
    );
    expect(prisma.bountyTrancheReward.updateMany).not.toHaveBeenCalled();
  });

  it("passes taxRateApplied into the tranche claim snapshot for tax-exempt rollover children", async () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const { stores, prisma } = setupStores();
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      userId: "user-1",
      stage: "SURVIVAL_90D",
      isClaimed: false,
      claimedAmount: null,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "child-1",
        totalBounty: 31.5,
        bountyClaimed: 0,
        paymentId: "rollover:parent-1:SURVIVAL_90D",
        mode: "SURVIVAL_ESCROW",
        endDate: new Date(NOW.getTime() - 411 * DAY_MS),
        survival90SweptAt: null,
        survival365SweptAt: null,
        taxRateApplied: 0,
      },
    });
    prisma.bountyTrancheReward.findMany.mockResolvedValueOnce([
      {
        userId: "user-1",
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
      "user-1",
      NOW,
      (snapshot) => decideSurvivalTrancheClaim(snapshot, "user-1", NOW),
    );

    expect(decision).toEqual({
      action: "claim",
      amount: 11.025,
      uid: "uid-1",
    });
    expect(prisma.bountyTrancheReward.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          localBounty: expect.objectContaining({
            select: expect.objectContaining({ taxRateApplied: true }),
          }),
        }),
      }),
    );
  });

  it("returns reject decisions without writes and rolls back on claim conflicts", async () => {
    const { stores, prisma } = setupStores();
    prisma.participantReward.findUnique.mockResolvedValueOnce(null);
    const reject: BountyClaimDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "Reward not found",
    };
    const decide = vi.fn(() => reject);
    await expect(
      stores.claims.claim("missing", "user-1", NOW, decide),
    ).resolves.toEqual(reject);
    expect(decide).toHaveBeenCalledWith({ reward: null });
    expect(prisma.participantReward.updateMany).not.toHaveBeenCalled();
    expect(prisma.localBounty.update).not.toHaveBeenCalled();

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      isClaimed: false,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        endDate: NOW,
        participantRewards: [],
      },
    });
    prisma.participantReward.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.claims.claim("reward-1", "user-1", NOW, () => ({
        action: "claim",
        amount: 5,
        uid: "uid-1",
      })),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });
    expect(prisma.localBounty.update).not.toHaveBeenCalled();
  });

  it("retries P2034 from the Serializable transaction", async () => {
    const { stores, prisma } = setupStores();
    prisma.participantReward.findUnique.mockResolvedValue(null);
    prisma.$transaction
      .mockRejectedValueOnce(p2034Error())
      .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      );
    const reject: BountyClaimDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "Reward not found",
    };

    await expect(
      stores.claims.claim("missing", "user-1", NOW, () => reject),
    ).resolves.toEqual(reject);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it("rolls back quick claims through the Prisma adapter with payment, amount, and funded tax-floor guards", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 7.5,
    });
    prisma.participantReward.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 100,
      bountyClaimed: 2,
      paymentId: "pay-fund",
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: true });

    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          status: { not: "CANCELLED" },
        },
      }),
    );
    expect(prisma.participantReward.findUnique).toHaveBeenCalledWith({
      where: { id: "reward-1" },
      select: {
        id: true,
        userId: true,
        localBountyId: true,
        isClaimed: true,
        claimedAmount: true,
      },
    });
    expect(prisma.participantReward.updateMany).toHaveBeenCalledWith({
      where: { id: "reward-1", userId: "user-1", isClaimed: true },
      data: {
        isClaimed: false,
        claimedAmount: null,
        updatedAt: expect.any(Date),
      },
    });
    expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      select: {
        totalBounty: true,
        bountyClaimed: true,
        paymentId: true,
        taxRateApplied: true,
      },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: 10 },
    });
  });

  it("clamps quick-claim reversal at zero for unfunded bounties without a tax floor", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 7.5,
    });
    prisma.participantReward.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 100,
      bountyClaimed: 2,
      paymentId: null,
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: true });

    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: 0 },
    });
  });

  it("rolls back tranche claims with the same funded tax-floor and unfunded zero-floor clamping", async () => {
    const cases = [
      {
        localBounty: {
          totalBounty: 100,
          bountyClaimed: 25.75,
          paymentId: "pay-fund",
        },
        expectedBountyClaimed: 10,
      },
      {
        localBounty: {
          totalBounty: 100,
          bountyClaimed: 5,
          paymentId: null,
        },
        expectedBountyClaimed: 0,
      },
    ];

    for (const testCase of cases) {
      const { stores, prisma } = setupStores();
      prisma.payment.findFirst.mockResolvedValueOnce(null);
      prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
        id: "tranche-1",
        userId: "user-1",
        localBountyId: "bounty-1",
        isClaimed: true,
        claimedAmount: 15.75,
      });
      prisma.bountyTrancheReward.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.localBounty.findUnique.mockResolvedValueOnce(testCase.localBounty);
      prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

      await expect(
        stores.claims.rollbackTrancheClaim({
          trancheRewardId: "tranche-1",
          callerId: "user-1",
          amount: 15.75,
        }),
      ).resolves.toEqual({ rolledBack: true });

      expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledWith({
        where: {
          id: "tranche-1",
          userId: "user-1",
          isClaimed: true,
        },
        data: {
          isClaimed: false,
          claimedAmount: null,
          updatedAt: expect.any(Date),
        },
      });
      expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
        where: { id: "bounty-1" },
        select: {
          totalBounty: true,
          bountyClaimed: true,
          paymentId: true,
          taxRateApplied: true,
        },
      });
      expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
        where: { id: "bounty-1" },
        data: { bountyClaimed: testCase.expectedBountyClaimed },
      });
    }
  });

  it("refuses Prisma quick-claim rollback for active payments, wrong owners, claimedAmount mismatches, null legacy amounts, and guard misses", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.findFirst.mockResolvedValueOnce({ paymentId: "pay-1" });
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: false });
    expect(prisma.participantReward.findUnique).not.toHaveBeenCalled();

    prisma.participantReward.findUnique.mockResolvedValueOnce(null);
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "missing",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: false });

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-2",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 7.5,
    });
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: false });

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 8.5,
    });
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: false });

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: null,
    });
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 0,
      }),
    ).resolves.toEqual({ rolledBack: false });
    expect(prisma.participantReward.updateMany).not.toHaveBeenCalled();

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 7.5,
    });
    prisma.participantReward.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: "user-1",
        amount: 7.5,
      }),
    ).resolves.toEqual({ rolledBack: false });
    expect(prisma.localBounty.updateMany).not.toHaveBeenCalled();
  });
});

describe("createPrismaPaymentStores — exchanges", () => {
  it("reserves an exchange using profile-compatible eligibility semantics", async () => {
    const { stores, prisma } = setupStores();
    const createdAt = new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000);
    const lastExchangeAt = new Date(NOW.getTime() - 40 * 24 * 60 * 60 * 1000);
    prisma.user.findUnique.mockResolvedValueOnce({
      points: 200,
      createdAt,
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.user.aggregate.mockResolvedValueOnce({
      _sum: { points: 500 },
    });
    prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce({
      updatedAt: lastExchangeAt,
    });
    prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
    prisma.tree.count.mockResolvedValueOnce(1);
    prisma.treeVerification.count.mockResolvedValueOnce(0);
    prisma.pointsForPiExchange.create.mockResolvedValueOnce({ id: "ex-1" });

    const reserveDecision: ExchangeReserveDecision = {
      action: "reserve",
      amount: 19.8,
      pointsTraded: 190,
      lastExchange: lastExchangeAt,
      type: "PLANTER_VERIFIER",
    };
    const decide = vi.fn(() => reserveDecision);

    const result = await stores.exchanges.reserve("user-1", NOW, decide);

    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.pointsForPiExchange.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        orderBy: { createdAt: "desc" },
      }),
    );
    expect(prisma.pointsForPiExchange.count).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "INITIATED" },
    });
    expect(prisma.tree.count).toHaveBeenCalledWith({
      where: {
        planterId: "user-1",
        status: { in: ["ESTABLISHED", "MATURED"] },
        isAuthentic: true,
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(prisma.treeVerification.count).toHaveBeenCalledWith({
      where: {
        verifierId: "user-1",
        tree: { isAuthentic: true },
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(prisma.milestoneVerification.count).toHaveBeenCalledWith({
      where: {
        verifierId: "user-1",
        treeIsAuthentic: true,
        rewardSettled: true,
        milestone: { status: "VERIFIED_AUTHENTIC" },
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(decide).toHaveBeenCalledWith({
      user: {
        points: 200,
        createdAt,
        lastExchangeAt,
        eligibleAuthTrees: 1,
      },
      pendingExchangeCount: 0,
      potBalance: 50,
      totalUserPoints: 500,
    });
    expect(prisma.pointsForPiExchange.create).toHaveBeenCalledWith({
      data: {
        amount: 19.8,
        pointsTraded: 190,
        lastExchange: lastExchangeAt,
        type: "PLANTER_VERIFIER",
        status: "INITIATED",
        userId: "user-1",
      },
      select: { id: true },
    });
    expect(result).toEqual({ ...reserveDecision, exchangeId: "ex-1" });
  });

  it("counts R1 MilestoneVerification rows in eligibleAuthTrees without synthetic TreeVerification writes", async () => {
    const { stores, prisma } = setupStores();
    const createdAt = new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000);
    const lastExchangeAt = new Date(NOW.getTime() - 40 * 24 * 60 * 60 * 1000);
    prisma.user.findUnique.mockResolvedValueOnce({
      points: 200,
      createdAt,
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 500 } });
    prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce({
      updatedAt: lastExchangeAt,
    });
    prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
    prisma.tree.count.mockResolvedValueOnce(0);
    prisma.treeVerification.count.mockResolvedValueOnce(0);
    prisma.milestoneVerification.count.mockResolvedValueOnce(1);
    prisma.pointsForPiExchange.create.mockResolvedValueOnce({ id: "ex-r1" });

    const reserveDecision: ExchangeReserveDecision = {
      action: "reserve",
      amount: 19.8,
      pointsTraded: 190,
      lastExchange: lastExchangeAt,
      type: "PLANTER_VERIFIER",
    };
    const decide = vi.fn(() => reserveDecision);

    const result = await stores.exchanges.reserve("user-1", NOW, decide);

    expect(prisma.milestoneVerification.count).toHaveBeenCalledWith({
      where: {
        verifierId: "user-1",
        treeIsAuthentic: true,
        rewardSettled: true,
        milestone: { status: "VERIFIED_AUTHENTIC" },
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(decide).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({ eligibleAuthTrees: 1 }),
      }),
    );
    expect(result).toEqual({ ...reserveDecision, exchangeId: "ex-r1" });
  });

  it("requires settled authentic milestone verifications to satisfy eligibleAuthTrees", async () => {
    const runReserve = async (
      rows: Array<{ treeIsAuthentic: boolean; rewardSettled: boolean }>,
    ) => {
      const { stores, prisma } = setupStores();
      const createdAt = new Date(NOW.getTime() - 100 * 60 * 60 * 1000);
      const lastExchangeAt = new Date(NOW.getTime() - 40 * 60 * 60 * 1000);
      prisma.user.findUnique.mockResolvedValueOnce({
        points: 200,
        createdAt,
      });
      prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
      prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 500 } });
      prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce({
        updatedAt: lastExchangeAt,
      });
      prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
      prisma.tree.count.mockResolvedValueOnce(0);
      prisma.treeVerification.count.mockResolvedValueOnce(0);
      prisma.milestoneVerification.count.mockImplementation(
        async (args: unknown) => {
          const where = (args as { where: Record<string, unknown> }).where;
          return rows.filter(
            (row) =>
              row.treeIsAuthentic === where.treeIsAuthentic &&
              row.rewardSettled === where.rewardSettled,
          ).length;
        },
      );
      const reject: ExchangeReserveDecision = {
        action: "reject",
        code: "no_eligible_trees",
        status: 400,
        message: "No authentic tree planted or verified!",
      };
      const snapshots: unknown[] = [];
      const decide = vi.fn((snapshot: unknown) => {
        snapshots.push(snapshot);
        return reject;
      });
      await stores.exchanges.reserve("user-1", NOW, decide);
      const snapshot = snapshots[0] as {
        user: { eligibleAuthTrees: number } | null;
      };
      return snapshot.user?.eligibleAuthTrees ?? -1;
    };

    expect(
      await runReserve([
        { treeIsAuthentic: false, rewardSettled: true },
        { treeIsAuthentic: true, rewardSettled: false },
      ]),
    ).toBe(0);
    expect(
      await runReserve([{ treeIsAuthentic: true, rewardSettled: true }]),
    ).toBe(1);
  });

  it("handles reserve rejection and missing users without creating exchanges", async () => {
    const { stores, prisma } = setupStores();
    const createdAt = new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000);
    prisma.user.findUnique.mockResolvedValueOnce({
      points: 200,
      createdAt,
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 0 });
    prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 200 } });
    prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce(null);
    prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
    prisma.tree.count.mockResolvedValueOnce(0);
    prisma.treeVerification.count.mockResolvedValueOnce(0);

    const reject: ExchangeReserveDecision = {
      action: "reject",
      code: "no_eligible_trees",
      status: 400,
      message: "No authentic tree planted or verified!",
    };
    const decide = vi.fn(() => reject);
    await expect(stores.exchanges.reserve("user-1", NOW, decide)).resolves.toEqual(
      reject,
    );
    expect(prisma.tree.count).toHaveBeenCalledWith({
      where: {
        planterId: "user-1",
        status: { in: ["ESTABLISHED", "MATURED"] },
        isAuthentic: true,
        updatedAt: { gt: createdAt },
      },
    });
    expect(prisma.pointsForPiExchange.create).not.toHaveBeenCalled();

    prisma.user.findUnique.mockResolvedValueOnce(null);
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 10 });
    prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 10 } });
    const missingReject: ExchangeReserveDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "User not found",
    };
    const missingDecide = vi.fn((snapshot) => {
      expect(snapshot).toEqual({
        user: null,
        pendingExchangeCount: 0,
        potBalance: 10,
        totalUserPoints: 10,
      });
      return missingReject;
    });
    await expect(
      stores.exchanges.reserve("missing", NOW, missingDecide),
    ).resolves.toEqual(missingReject);
  });

  it("settles an exchange with conditional debits and status transition", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 200, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.pot.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.exchanges.settle(
      "ex-1",
      decideExchangeSettle,
    );

    expect(result).toEqual({
      action: "debit",
      id: "ex-1",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      uid: "uid-1",
      username: "alice",
    });
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "user-1",
        points: { gte: 100 + STARTER_POINTS },
      },
      data: { points: { decrement: 100 } },
    });
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: {
        name: TREE_REWARD_POT_NAME,
        balance: { gte: 5 },
      },
      data: { balance: { decrement: 5 } },
    });
    expect(prisma.pointsForPiExchange.updateMany).toHaveBeenCalledWith({
      where: { id: "ex-1", status: "INITIATED" },
      data: { status: "PAYMENT_CREATED" },
    });
  });

  it("denies exchanges without debits when points or pot are insufficient", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 50, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.exchanges.settle(
      "ex-1",
      decideExchangeSettle,
    );

    expect(result).toEqual({
      action: "deny",
      id: "ex-1",
      reason: "insufficient_points",
    });
    expect(prisma.pointsForPiExchange.updateMany).toHaveBeenCalledWith({
      where: { id: "ex-1", status: "INITIATED" },
      data: { status: "DENIED" },
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
  });

  it("ignores non-INITIATED or missing exchanges", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce(null);
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });

    await expect(
      stores.exchanges.settle("missing", decideExchangeSettle),
    ).resolves.toEqual({ action: "ignore" });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.pointsForPiExchange.updateMany).not.toHaveBeenCalled();
  });

  it("rolls back settle debits when any conditional guard misses", async () => {
    const cases: Array<{
      userCount: number;
      potCount: number;
      exchangeCount: number;
    }> = [
      { userCount: 0, potCount: 1, exchangeCount: 1 },
      { userCount: 1, potCount: 0, exchangeCount: 1 },
      { userCount: 1, potCount: 1, exchangeCount: 0 },
    ];

    for (const counts of cases) {
      const { stores, prisma } = setupStores();
      prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
        id: "ex-1",
        status: "INITIATED",
        amount: 5,
        pointsTraded: 100,
        userId: "user-1",
        user: { points: 200, uid: "uid-1", username: "alice" },
      });
      prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
      prisma.user.updateMany.mockResolvedValueOnce({ count: counts.userCount });
      prisma.pot.updateMany.mockResolvedValueOnce({ count: counts.potCount });
      prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({
        count: counts.exchangeCount,
      });

      await expect(
        stores.exchanges.settle("ex-1", decideExchangeSettle),
      ).rejects.toMatchObject({ port: "store", reason: "conflict" });
    }
  });

  it("deny rolls back when the exchange status guard misses", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 50, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.exchanges.settle("ex-1", decideExchangeSettle),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });
  });
});
