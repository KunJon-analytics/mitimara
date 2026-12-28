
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
  makeBounty,
  makeReport,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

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
