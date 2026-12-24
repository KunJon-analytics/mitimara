
import { describe, expect, it } from "vitest";

import { POLICING_REWARDS } from "@/config/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  ADMIN,
  CODE,
  NOW,
  OUTSIDER,
  PLANTER,
  VERIFIER,
  makeBounty,
  makeReport,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreePolicing.resolveReport", () => {
  it("retries injected P2034 conflicts and applies resolution exactly once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({ status: "MATURED", isAuthentic: true, code: CODE }),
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

    harness.stores.failNextWithP2034();

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Retry resolution",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(0);
    expect(
      harness.stores.users.get(OUTSIDER.id)?.policingPoints,
    ).toBe(2 + POLICING_REWARDS);
    expect(harness.stores.adminLogs.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("clamps negative legacy bounty counts to zero when incrementing", async () => {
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
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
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
            treesPlanted: -2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER.id,
            treesVerified: -1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            rewardClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: PLANTER.id,
          }),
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
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(0);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
  });

  it("repairs negative legacy bounty counts to zero when decrementing", async () => {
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
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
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
            treesPlanted: -2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER.id,
            treesVerified: -1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            rewardClaimed: true,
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
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(0);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
  });
});
