
import { describe, expect, it } from "vitest";

import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  ADMIN,
  CODE,
  NOW,
  OUTSIDER,
  PLANTER,
  makeBounty,
  makeReport,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreePolicing.resolveReport", () => {
  it("handles AGREED + FAKE by restoring the tree, rewarding true verifiers, clamping balances, guarding bounties, and setting rewardClaimed flags", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 0, policingPoints: 0 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true",
            username: "verifier-true",
            points: 12,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false",
            username: "verifier-false",
            points: 2,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-claimed",
            username: "verifier-claimed",
            points: 5,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-missing",
            username: "verifier-missing",
            points: 0,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            localBountyId: "bounty-1",
            rewardClaimed: false,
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
            treesVerified: 0,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-false",
            userId: "verifier-false",
            treesVerified: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-claimed",
            userId: "verifier-claimed",
            treesVerified: 3,
            isClaimed: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false",
            treeId: "tree-1",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-claimed",
            treeId: "tree-1",
            verifierId: "verifier-claimed",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-missing",
            treeId: "tree-1",
            verifierId: "verifier-missing",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({ id: "report-1", treeId: "tree-1", reporterId: PLANTER.id }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planter contest upheld",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.reports[0]).toMatchObject({
      status: "AGREED",
      resolver: ADMIN.username,
    });
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });

    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER.id]).toMatchObject({
      points: PLANTER_ECOSYSTEM_REWARD,
      policingPoints: MIN_POLICING_POINTS,
    });
    expect(usersById[OUTSIDER.id]).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(usersById["verifier-true"]).toMatchObject({
      points: 12 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-claimed"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-missing"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });

    const verificationsById = Object.fromEntries(
      snapshot.verifications.map((verification) => [
        verification.id,
        verification,
      ]),
    );
    expect(verificationsById["verification-true"].rewardClaimed).toBe(true);
    expect(verificationsById["verification-false"].rewardClaimed).toBe(false);
    expect(verificationsById["verification-claimed"].rewardClaimed).toBe(false);
    expect(verificationsById["verification-missing"].rewardClaimed).toBe(false);

    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]).toMatchObject({
      treesPlanted: 2,
      treesVerified: 0,
      isClaimed: false,
    });
    expect(rewardsById["reward-true"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 1,
      isClaimed: false,
    });
    expect(rewardsById["reward-false"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
      isClaimed: false,
    });
    expect(rewardsById["reward-claimed"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 3,
      isClaimed: true,
    });
    expect(snapshot.participantRewards).toHaveLength(4);

    expect(snapshot.adminLogs).toHaveLength(1);
    expect(snapshot.adminLogs[0]).toMatchObject({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Planter contest upheld",
      admin: ADMIN.username,
    });

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.reportResolved("report-1"),
        name: "tree/report.resolved",
        data: {
          reportId: "report-1",
          notes: "Planter contest upheld",
          treeId: "tree-1",
          resolution: "AGREED",
          resolver: ADMIN.username,
          treeWasAuthentic: false,
          reporterId: "planter-1",
          planterId: "planter-1",
        },
      },
    ]);
  });

  it("does not refund a planter policing point when a third party reported the fake tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 3 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            localBountyId: null,
            rewardClaimed: false,
            code: CODE,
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
    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER.id]).toMatchObject({
      points: 10 + PLANTER_ECOSYSTEM_REWARD,
      policingPoints: 3,
    });
    expect(usersById[OUTSIDER.id]).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
  });
});
