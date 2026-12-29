
import { describe, expect, it } from "vitest";

import { POLICING_REWARDS, VERIFIER_ECOSYSTEM_REWARD } from "@/config/rules";
import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  ADMIN,
  CODE,
  NOW,
  OUTSIDER,
  PLANTER,
  daysFromNow,
  makeBounty,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

const PANELISTS = ["steward-1", "steward-2", "steward-3"].map((id) => ({
  id,
  username: id,
}));

function makeTranche(input: {
  id: string;
  userId: string;
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
  treesPlanted?: number;
  treesVerified?: number;
  isClaimed?: boolean;
}) {
  return {
    id: input.id,
    localBountyId: "bounty-1",
    userId: input.userId,
    stage: input.stage,
    treesPlanted: input.treesPlanted ?? 0,
    treesVerified: input.treesVerified ?? 0,
    isClaimed: input.isClaimed ?? false,
    claimedAmount: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeEscalationSeed(
  reportMilestoneId: string | null,
  includePanelists = false,
) {
  return {
    users: [
      makeUser({
        id: PLANTER.id,
        username: PLANTER.username,
        points: 10,
        policingPoints: 1,
      }),
      makeUser({
        id: OUTSIDER.id,
        username: OUTSIDER.username,
        points: 10,
        policingPoints: 1,
      }),
      makeUser({
        id: "verifier-1",
        username: "verifier-1",
        points: 5,
        policingPoints: 1,
      }),
      makeUser({
        id: "verifier-2",
        username: "verifier-2",
        points: 5,
        policingPoints: 1,
      }),
      ...(includePanelists
        ? PANELISTS.map((panelist) =>
            makeUser({
              id: panelist.id,
              username: panelist.username,
              points: 10,
              policingPoints: 0,
              trustScore: 90,
              trustTier: "STEWARD" as const,
              accurateVerifications: 10,
              totalVerifications: 10,
              createdAt: daysFromNow(-60),
            }),
          )
        : []),
    ],
    localBounties: [makeBounty({ id: "bounty-1", mode: "SURVIVAL_ESCROW" })],
    trees: [
      makeTree({
        id: "tree-1",
        status: "ESTABLISHED",
        isAuthentic: true,
        localBountyId: "bounty-1",
        rewardClaimed: true,
        code: CODE,
      }),
    ],
    milestones: [
      makeMilestone({
        id: "milestone-planting",
        treeId: "tree-1",
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: daysFromNow(-30),
      }),
      makeMilestone({
        id: "milestone-90d",
        treeId: "tree-1",
        stage: "SURVIVAL_90D",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: daysFromNow(-20),
      }),
      makeMilestone({
        id: "milestone-365d",
        treeId: "tree-1",
        stage: "SURVIVAL_365D",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: daysFromNow(-10),
      }),
    ],
    milestoneVerifications: [
      makeMilestoneVerification({
        id: "mver-planting-v1",
        milestoneId: "milestone-planting",
        verifierId: "verifier-1",
        treeIsAuthentic: true,
      }),
      makeMilestoneVerification({
        id: "mver-90d-v1",
        milestoneId: "milestone-90d",
        verifierId: "verifier-1",
        treeIsAuthentic: true,
      }),
      makeMilestoneVerification({
        id: "mver-365d-v1",
        milestoneId: "milestone-365d",
        verifierId: "verifier-1",
        treeIsAuthentic: true,
      }),
      makeMilestoneVerification({
        id: "mver-365d-v2",
        milestoneId: "milestone-365d",
        verifierId: "verifier-2",
        treeIsAuthentic: true,
      }),
    ],
    bountyTrancheRewards: [
      makeTranche({
        id: "tranche-planter-planting",
        userId: PLANTER.id,
        stage: "PLANTING",
        treesPlanted: 2,
      }),
      makeTranche({
        id: "tranche-planter-90d",
        userId: PLANTER.id,
        stage: "SURVIVAL_90D",
        treesPlanted: 2,
      }),
      makeTranche({
        id: "tranche-planter-365d-claimed",
        userId: PLANTER.id,
        stage: "SURVIVAL_365D",
        treesPlanted: 3,
        isClaimed: true,
      }),
      makeTranche({
        id: "tranche-v1-planting",
        userId: "verifier-1",
        stage: "PLANTING",
        treesVerified: 2,
      }),
      makeTranche({
        id: "tranche-v1-90d",
        userId: "verifier-1",
        stage: "SURVIVAL_90D",
        treesVerified: 2,
      }),
      makeTranche({
        id: "tranche-v1-365d",
        userId: "verifier-1",
        stage: "SURVIVAL_365D",
        treesVerified: 2,
      }),
      makeTranche({
        id: "tranche-v2-365d-claimed",
        userId: "verifier-2",
        stage: "SURVIVAL_365D",
        treesVerified: 4,
        isClaimed: true,
      }),
    ],
    reports: [
      makeReport({
        id: "report-1",
        treeId: "tree-1",
        reporterId: OUTSIDER.id,
        milestoneId: reportMilestoneId,
      }),
    ],
  };
}

function trancheById(
  snapshot: ReturnType<
    ReturnType<typeof createTestTreeHarness>["stores"]["snapshot"]
  >,
) {
  return Object.fromEntries(
    snapshot.bountyTrancheRewards.map((reward) => [reward.id, reward]),
  );
}

describe("TreePolicing.resolveReport", () => {
  it("handles AGREED + REAL by archiving, rewarding reporter, clamping penalties, guarding missing/claimed bounties, and flipping verifier flags", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true",
            username: "verifier-true",
            points: 5,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true-claimed",
            username: "verifier-true-claimed",
            points: 4,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false",
            username: "verifier-false",
            points: 4,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-missing",
            username: "verifier-false-missing",
            points: 1,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-claimed",
            username: "verifier-false-claimed",
            points: 1,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-true",
            userId: "verifier-true",
            treesVerified: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-true-claimed",
            userId: "verifier-true-claimed",
            treesVerified: 3,
            isClaimed: true,
          }),
          makeReward({
            id: "reward-false",
            userId: "verifier-false",
            treesVerified: 2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-false-claimed",
            userId: "verifier-false-claimed",
            treesVerified: 4,
            isClaimed: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-true-claimed",
            treeId: "tree-1",
            verifierId: "verifier-true-claimed",
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-false",
            treeId: "tree-1",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false-missing",
            treeId: "tree-1",
            verifierId: "verifier-false-missing",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false-claimed",
            treeId: "tree-1",
            verifierId: "verifier-false-claimed",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Outsider report confirmed",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });

    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER.id]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById[OUTSIDER.id]).toMatchObject({
      points: 10,
      policingPoints: 1 + POLICING_REWARDS,
    });
    expect(usersById["verifier-true"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-true-claimed"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-false"]).toMatchObject({
      points: 4 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false-missing"]).toMatchObject({
      points: 1 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false-claimed"]).toMatchObject({
      points: 1 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });

    const verificationsById = Object.fromEntries(
      snapshot.verifications.map((verification) => [
        verification.id,
        verification,
      ]),
    );
    expect(verificationsById["verification-true"].rewardClaimed).toBe(false);
    expect(
      verificationsById["verification-true-claimed"].rewardClaimed,
    ).toBe(false);
    expect(verificationsById["verification-false"].rewardClaimed).toBe(true);
    expect(
      verificationsById["verification-false-missing"].rewardClaimed,
    ).toBe(true);
    expect(
      verificationsById["verification-false-claimed"].rewardClaimed,
    ).toBe(true);

    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(rewardsById["reward-true"]).toMatchObject({
      treesVerified: 0,
    });
    expect(rewardsById["reward-true-claimed"]).toMatchObject({
      treesVerified: 3,
    });
    expect(rewardsById["reward-false"]).toMatchObject({
      treesVerified: 2,
    });
    expect(rewardsById["reward-false-claimed"]).toMatchObject({
      treesVerified: 4,
      isClaimed: true,
    });

    const missingReward = snapshot.participantRewards.find(
      (reward) => reward.userId === "verifier-false-missing",
    );
    expect(missingReward).toBeUndefined();

    expect(snapshot.adminLogs[0]).toMatchObject({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Outsider report confirmed",
      admin: ADMIN.username,
    });

    expect(harness.events.sent[0]).toMatchObject({
      id: buildTreeEventId.reportResolved("report-1"),
      name: "tree/report.resolved",
      data: {
        treeWasAuthentic: true,
        resolution: "AGREED",
      },
    });
  });

  it("reverses all unclaimed tranche stages on whole-tree AGREED + REAL while preserving claimed tranches", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: makeEscalationSeed(null),
    });
    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Whole-tree report confirmed",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const tranches = trancheById(harness.stores.snapshot());
    expect(tranches["tranche-planter-planting"]?.treesPlanted).toBe(1);
    expect(tranches["tranche-planter-90d"]?.treesPlanted).toBe(1);
    expect(tranches["tranche-planter-365d-claimed"]).toMatchObject({
      treesPlanted: 3,
      isClaimed: true,
    });
    expect(tranches["tranche-v1-planting"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v1-90d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v1-365d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v2-365d-claimed"]).toMatchObject({
      treesVerified: 4,
      isClaimed: true,
    });
  });

  it("reverses PLANTING plus downstream stages on explicit PLANTING AGREED + REAL", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: makeEscalationSeed("milestone-planting"),
    });
    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planting report confirmed",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const tranches = trancheById(harness.stores.snapshot());
    expect(tranches["tranche-planter-planting"]?.treesPlanted).toBe(1);
    expect(tranches["tranche-planter-90d"]?.treesPlanted).toBe(1);
    expect(tranches["tranche-planter-365d-claimed"]).toMatchObject({
      treesPlanted: 3,
      isClaimed: true,
    });
    expect(tranches["tranche-v1-planting"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v1-90d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v1-365d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v2-365d-claimed"]).toMatchObject({
      treesVerified: 4,
      isClaimed: true,
    });
  });

  it("does not reverse PLANTING when an explicit SURVIVAL_90D report is resolved", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: makeEscalationSeed("milestone-90d"),
    });
    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "90-day report confirmed",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const tranches = trancheById(harness.stores.snapshot());
    expect(tranches["tranche-planter-planting"]?.treesPlanted).toBe(2);
    expect(tranches["tranche-v1-planting"]?.treesVerified).toBe(2);
    expect(tranches["tranche-planter-90d"]?.treesPlanted).toBe(1);
    expect(tranches["tranche-v1-90d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-planter-365d-claimed"]).toMatchObject({
      treesPlanted: 3,
      isClaimed: true,
    });
    expect(tranches["tranche-v1-365d"]?.treesVerified).toBe(1);
    expect(tranches["tranche-v2-365d-claimed"]).toMatchObject({
      treesVerified: 4,
      isClaimed: true,
    });
  });

  it.each([
    {
      label: "whole-tree",
      milestoneId: null,
      expectedPlanting: 1,
      expected90d: 1,
    },
    {
      label: "explicit PLANTING",
      milestoneId: "milestone-planting",
      expectedPlanting: 1,
      expected90d: 1,
    },
    {
      label: "explicit SURVIVAL_90D",
      milestoneId: "milestone-90d",
      expectedPlanting: 2,
      expected90d: 1,
    },
  ])(
    "dispute panel AGREED + REAL reverses tranches correctly for $label reports",
    async ({ milestoneId, expectedPlanting, expected90d }) => {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: makeEscalationSeed(milestoneId, true),
      });
      for (const panelist of PANELISTS) {
        const claim =
          await harness.policing.claimNextDisputePanelAssignment(panelist);
        expect(claim).toMatchObject({ ok: true, reportId: "report-1" });
        await harness.policing.submitDisputePanelVote(panelist, {
          reportId: "report-1",
          vote: "AGREED",
          notes: "Confirmed",
        });
      }
      const snapshot = harness.stores.snapshot();
      expect(
        snapshot.reports.find((report) => report.id === "report-1"),
      ).toMatchObject({ status: "AGREED", resolver: "DISPUTE_PANEL" });
      const tranches = trancheById(snapshot);
      expect(tranches["tranche-planter-planting"]?.treesPlanted).toBe(
        expectedPlanting,
      );
      expect(tranches["tranche-v1-planting"]?.treesVerified).toBe(
        expectedPlanting,
      );
      expect(tranches["tranche-planter-90d"]?.treesPlanted).toBe(expected90d);
      expect(tranches["tranche-v1-90d"]?.treesVerified).toBe(expected90d);
      expect(tranches["tranche-planter-365d-claimed"]).toMatchObject({
        treesPlanted: 3,
        isClaimed: true,
      });
      expect(tranches["tranche-v1-365d"]?.treesVerified).toBe(1);
      expect(tranches["tranche-v2-365d-claimed"]).toMatchObject({
        treesVerified: 4,
        isClaimed: true,
      });
    },
  );

  it("soft-caps positive verifier credits at 500 on AGREED + REAL", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-at-cap",
            username: "verifier-false-at-cap",
            points: 500,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-near-cap",
            username: "verifier-false-near-cap",
            points: 497,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            localBountyId: null,
            rewardClaimed: true,
            code: CODE,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-at-cap",
            treeId: "tree-1",
            verifierId: "verifier-false-at-cap",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-near-cap",
            treeId: "tree-1",
            verifierId: "verifier-false-near-cap",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Outsider report confirmed",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const usersById = Object.fromEntries(
      harness.stores.snapshot().users.map((user) => [user.id, user]),
    );
    expect(usersById["verifier-false-at-cap"]?.points).toBe(500);
    expect(usersById["verifier-false-near-cap"]?.points).toBe(500);
  });
});
