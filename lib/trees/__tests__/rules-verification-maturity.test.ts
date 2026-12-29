
import { describe, expect, it } from "vitest";

import { planVerificationMaturity } from "@/lib/trees/rules";
import type { VerificationMaturitySnapshot } from "@/lib/trees/types";

describe("planVerificationMaturity", () => {
  function makeSnapshot(
    overrides: Partial<VerificationMaturitySnapshot["tree"]> = {},
    verifications: VerificationMaturitySnapshot["verifications"] = [],
  ): VerificationMaturitySnapshot {
    return {
      tree: {
        id: "tree-1",
        status: "VERIFIED",
        isAuthentic: true,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: false,
        mediaEvidence: [],
        planterBountyReward: { isClaimed: false, treesPlanted: 0 },
        ...overrides,
      },
      verifications,
    };
  }

  it("returns null when the tree is not VERIFIED", () => {
    expect(
      planVerificationMaturity(makeSnapshot({ status: "VERIFYING" })),
    ).toBeNull();
    expect(
      planVerificationMaturity(makeSnapshot({ status: "MATURED" })),
    ).toBeNull();
  });

  it("credits an authentic planter and winning verifiers with bounty guards", () => {
    const plan = planVerificationMaturity(
      makeSnapshot({}, [
        {
          id: "verification-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
          bountyReward: { isClaimed: false, treesVerified: 0 },
        },
        {
          id: "verification-2",
          verifierId: "verifier-2",
          treeIsAuthentic: true,
          rewardClaimed: false,
          bountyReward: { isClaimed: true, treesVerified: 2 },
        },
        {
          id: "verification-3",
          verifierId: "verifier-3",
          treeIsAuthentic: false,
          rewardClaimed: false,
          bountyReward: null,
        },
      ]),
    );

    expect(plan).not.toBeNull();
    expect(plan!.treeId).toBe("tree-1");
    expect(plan!.status).toBe("MATURED");
    expect(plan!.treeRewardClaimed).toBe(true);

    expect(plan!.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 30, policingDelta: 0 },
      { userId: "verifier-1", ecosystemDelta: 6, policingDelta: 0 },
      { userId: "verifier-2", ecosystemDelta: 6, policingDelta: 0 },
    ]);
    expect(plan!.verifierRewards).toEqual([
      {
        verificationId: "verification-1",
        verifierId: "verifier-1",
        rewardClaimed: true,
      },
      {
        verificationId: "verification-2",
        verifierId: "verifier-2",
        rewardClaimed: true,
      },
    ]);
    expect(plan!.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-1",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });

  it("skips planter rewards for a fake tree and rewards only false verifiers", () => {
    const plan = planVerificationMaturity(
      makeSnapshot(
        {
          isAuthentic: false,
          planterBountyReward: { isClaimed: false, treesPlanted: 1 },
        },
        [
          {
            id: "verification-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: false,
            bountyReward: { isClaimed: false, treesVerified: 1 },
          },
          {
            id: "verification-2",
            verifierId: "verifier-2",
            treeIsAuthentic: false,
            rewardClaimed: false,
            bountyReward: null,
          },
        ],
      ),
    );

    expect(plan).not.toBeNull();
    expect(plan!.treeRewardClaimed).toBe(false);
    expect(plan!.userPoints).toEqual([
      { userId: "verifier-2", ecosystemDelta: 6, policingDelta: 0 },
    ]);
    expect(plan!.verifierRewards).toEqual([
      {
        verificationId: "verification-2",
        verifierId: "verifier-2",
        rewardClaimed: true,
      },
    ]);
    expect(plan!.bountyRewards).toEqual([
      {
        userId: "verifier-2",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });

  it("skips planter bounty when the planter reward is already claimed", () => {
    const plan = planVerificationMaturity(
      makeSnapshot({
        planterBountyReward: { isClaimed: true, treesPlanted: 3 },
      }),
    );
    expect(plan!.bountyRewards).toEqual([]);
  });

  it("produces no bounty adjustments without a local bounty", () => {
    const plan = planVerificationMaturity(
      makeSnapshot(
        { localBountyId: null },
        [
          {
            id: "verification-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: false,
            bountyReward: null,
          },
        ],
      ),
    );
    expect(plan!.bountyRewards).toEqual([]);
  });

  it("skips ParticipantReward adjustments for SURVIVAL_ESCROW while keeping points and verifier rewards", () => {
    const verifications = [
      {
        id: "verification-1",
        verifierId: "verifier-1",
        treeIsAuthentic: true,
        rewardClaimed: false,
        verifierPoints: 5,
        bountyReward: { isClaimed: false, treesVerified: 0 },
      },
    ];
    const survivalPlan = planVerificationMaturity(
      makeSnapshot({ bountyMode: "SURVIVAL_ESCROW" }, verifications),
    );
    expect(survivalPlan).not.toBeNull();
    expect(survivalPlan!.bountyRewards).toEqual([]);
    expect(survivalPlan!.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 30, policingDelta: 0 },
      { userId: "verifier-1", ecosystemDelta: 6, policingDelta: 0 },
    ]);
    expect(survivalPlan!.verifierRewards).toEqual([
      {
        verificationId: "verification-1",
        verifierId: "verifier-1",
        rewardClaimed: true,
      },
    ]);

    for (const bountyMode of ["QUICK_PLANTING", undefined] as const) {
      const plan = planVerificationMaturity(
        makeSnapshot({ bountyMode }, verifications),
      );
      expect(plan!.bountyRewards).toEqual([
        {
          userId: "planter-1",
          localBountyId: "bounty-1",
          field: "treesPlanted",
          delta: 1,
          createIfMissing: true,
        },
        {
          userId: "verifier-1",
          localBountyId: "bounty-1",
          field: "treesVerified",
          delta: 1,
          createIfMissing: true,
        },
      ]);
    }
  });

  it("soft-caps planter and verifier maturity credits at the 500 activity cap", () => {
    const nearCap = planVerificationMaturity({
      tree: {
        id: "tree-1",
        status: "VERIFIED",
        isAuthentic: true,
        planterId: "planter-1",
        planterPoints: 480,
        localBountyId: "bounty-1",
        rewardClaimed: false,
        mediaEvidence: [],
        planterBountyReward: null,
      },
      verifications: [
        {
          id: "verification-near-cap",
          verifierId: "verifier-near-cap",
          treeIsAuthentic: true,
          rewardClaimed: false,
          verifierPoints: 497,
          bountyReward: null,
        },
      ],
    });
    expect(nearCap!.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 20, policingDelta: 0 },
      {
        userId: "verifier-near-cap",
        ecosystemDelta: 3,
        policingDelta: 0,
      },
    ]);

    const atCap = planVerificationMaturity({
      tree: {
        id: "tree-1",
        status: "VERIFIED",
        isAuthentic: true,
        planterId: "planter-1",
        planterPoints: 500,
        localBountyId: "bounty-1",
        rewardClaimed: false,
        mediaEvidence: [],
        planterBountyReward: null,
      },
      verifications: [
        {
          id: "verification-at-cap",
          verifierId: "verifier-at-cap",
          treeIsAuthentic: true,
          rewardClaimed: false,
          verifierPoints: 500,
          bountyReward: null,
        },
      ],
    });
    expect(atCap!.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 0, policingDelta: 0 },
      { userId: "verifier-at-cap", ecosystemDelta: 0, policingDelta: 0 },
    ]);
  });
});
