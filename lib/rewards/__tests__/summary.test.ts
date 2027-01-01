import { addDays } from "date-fns";
import { describe, expect, it } from "vitest";

import { PENDING_STAGE_TREES_MESSAGE } from "@/lib/payments/rules";

import {
  buildOperationalRefillStatus,
  buildTrancheRewardSummary,
  type TrancheRewardInput,
} from "../summary";

const NOW = new Date("2027-02-01T12:00:00.000Z");
const CALLER = { id: "u_1", uid: "pi-1" };

function baseInput(
  overrides: Partial<TrancheRewardInput> = {},
): TrancheRewardInput {
  const endDate = new Date("2027-01-01T00:00:00.000Z");
  return {
    reward: {
      id: "tr_1",
      localBountyId: "b_1",
      userId: "u_1",
      stage: "PLANTING",
      treesPlanted: 2,
      treesVerified: 0,
      isClaimed: false,
      claimedAmount: null,
    },
    bounty: {
      id: "b_1",
      title: "Riverside planting",
      endDate,
      totalBounty: 100,
      bountyClaimed: 10,
      mode: "SURVIVAL_ESCROW",
      paymentId: "pay_1",
      survival90SweptAt: null,
      survival365SweptAt: null,
      trancheRewards: [
        {
          userId: "u_1",
          stage: "PLANTING",
          treesPlanted: 2,
          treesVerified: 0,
          isClaimed: false,
          claimedAmount: null,
        },
        {
          userId: "u_2",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: false,
          claimedAmount: null,
        },
      ],
    },
    caller: CALLER,
    now: NOW,
    ...overrides,
  };
}

describe("buildTrancheRewardSummary", () => {
  it("marks an unlocked funded tranche claimable with proportional estimated Pi", () => {
    const summary = buildTrancheRewardSummary(baseInput());

    expect(summary.status).toBe("CLAIMABLE");
    expect(summary.claimable).toBe(true);
    expect(summary.trancheBudgetPi).toBe(27);
    expect(summary.estimatedAmountPi).toBe(18);
    expect(summary.unlockDate).toEqual(new Date("2027-01-01T00:00:00.000Z"));
    expect(summary.reason).toBeNull();
  });

  it("uses taxRateApplied 0 for tax-exempt rollover child bounties", () => {
    const input = baseInput();
    const summary = buildTrancheRewardSummary({
      ...input,
      bounty: {
        ...input.bounty,
        totalBounty: 31.5,
        bountyClaimed: 0,
        taxRateApplied: 0,
      },
    });

    expect(summary.trancheBudgetPi).toBe(9.45);
    expect(summary.estimatedAmountPi).toBe(6.3);
  });

  it("marks survival tranches locked before their +120d / +410d unlock dates", () => {
    const input = baseInput();
    const summary = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, stage: "SURVIVAL_90D" },
      bounty: {
        ...input.bounty,
        endDate: addDays(NOW, 10),
        trancheRewards: [
          {
            userId: "u_1",
            stage: "SURVIVAL_90D",
            treesPlanted: 2,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
          },
        ],
      },
    });

    expect(summary.status).toBe("LOCKED");
    expect(summary.claimable).toBe(false);
    expect(summary.estimatedAmountPi).toBe(31.5);
    expect(summary.unlockDate).toEqual(addDays(addDays(NOW, 10), 120));
  });

  it("marks swept survival tranches as SWEPT and claimed rows as CLAIMED", () => {
    const input = baseInput();
    const swept = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, stage: "SURVIVAL_365D" },
      bounty: {
        ...input.bounty,
        survival365SweptAt: NOW,
        trancheRewards: [
          {
            userId: "u_1",
            stage: "SURVIVAL_365D",
            treesPlanted: 2,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
          },
        ],
      },
    });
    expect(swept.status).toBe("SWEPT");
    expect(swept.claimable).toBe(false);

    const claimed = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, isClaimed: true, claimedAmount: 5 },
    });
    expect(claimed.status).toBe("CLAIMED");
    expect(claimed.claimable).toBe(false);
    expect(claimed.estimatedAmountPi).toBe(5);
  });

  it("holds a due tranche as LOCKED while stage trees are pending finality", () => {
    const input = baseInput();
    const summary = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, pendingStageTrees: 2 },
    });

    expect(summary.status).toBe("LOCKED");
    expect(summary.claimable).toBe(false);
    expect(summary.reason).toBe(PENDING_STAGE_TREES_MESSAGE);
  });

  it("does not mask permanent reject reasons with the pending finality hold", () => {
    const input = baseInput();
    const unfunded = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, pendingStageTrees: 2 },
      bounty: { ...input.bounty, paymentId: null },
    });

    expect(unfunded.status).toBe("UNAVAILABLE");
    expect(unfunded.claimable).toBe(false);
    expect(unfunded.reason).toBe("Local bounty has not been funded");

    const wrongMode = buildTrancheRewardSummary({
      ...input,
      reward: { ...input.reward, pendingStageTrees: 2 },
      bounty: { ...input.bounty, mode: "QUICK_PLANTING" },
    });

    expect(wrongMode.status).toBe("UNAVAILABLE");
    expect(wrongMode.claimable).toBe(false);
    expect(wrongMode.reason).toBe(
      "Reward is not part of a Survival Escrow bounty",
    );
  });

  it("keeps claimed and swept tranches terminal when pending stage trees remain", () => {
    const input = baseInput();
    const claimed = buildTrancheRewardSummary({
      ...input,
      reward: {
        ...input.reward,
        isClaimed: true,
        claimedAmount: 5,
        pendingStageTrees: 2,
      },
    });
    expect(claimed.status).toBe("CLAIMED");
    expect(claimed.claimable).toBe(false);

    const swept = buildTrancheRewardSummary({
      ...input,
      reward: {
        ...input.reward,
        stage: "SURVIVAL_90D",
        pendingStageTrees: 2,
      },
      bounty: {
        ...input.bounty,
        survival90SweptAt: NOW,
        trancheRewards: [
          {
            userId: "u_1",
            stage: "SURVIVAL_90D",
            treesPlanted: 2,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
          },
        ],
      },
    });
    expect(swept.status).toBe("SWEPT");
    expect(swept.claimable).toBe(false);
  });
});

describe("buildOperationalRefillStatus", () => {
  it("mirrors eligibility gates and cooldown nextEligibleAt", () => {
    expect(
      buildOperationalRefillStatus({
        points: 2,
        trustTier: "SEEDLING",
        pendingTrees: 0,
        lastOperationalRefillAt: null,
        now: NOW,
      }),
    ).toEqual({ eligible: true, reason: null, nextEligibleAt: null });

    expect(
      buildOperationalRefillStatus({
        points: 2,
        trustTier: "RESTRICTED",
        pendingTrees: 0,
        lastOperationalRefillAt: null,
        now: NOW,
      }),
    ).toMatchObject({ eligible: false });

    expect(
      buildOperationalRefillStatus({
        points: 5,
        trustTier: "SEEDLING",
        pendingTrees: 0,
        lastOperationalRefillAt: null,
        now: NOW,
      }),
    ).toMatchObject({ eligible: false });

    expect(
      buildOperationalRefillStatus({
        points: 2,
        trustTier: "SEEDLING",
        pendingTrees: 1,
        lastOperationalRefillAt: null,
        now: NOW,
      }),
    ).toMatchObject({ eligible: false });

    const last = addDays(NOW, -29);
    expect(
      buildOperationalRefillStatus({
        points: 2,
        trustTier: "SEEDLING",
        pendingTrees: 0,
        lastOperationalRefillAt: last,
        now: NOW,
      }),
    ).toEqual({
      eligible: false,
      reason: "Operational refill cooldown is still active",
      nextEligibleAt: addDays(last, 30),
    });

    expect(
      buildOperationalRefillStatus({
        points: 2,
        trustTier: "SEEDLING",
        pendingTrees: 0,
        lastOperationalRefillAt: addDays(NOW, -30),
        now: NOW,
      }),
    ).toEqual({ eligible: true, reason: null, nextEligibleAt: null });
  });
});
