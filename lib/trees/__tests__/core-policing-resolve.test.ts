
import { describe, expect, it } from "vitest";

import { buildTreeEventId } from "@/lib/trees/rules";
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
  it("requires PENDING status and returns 409 report_not_pending on double resolution", async () => {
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
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            code: CODE,
          }),
        ],
        reports: [makeReport({ id: "report-1", treeId: "tree-1" })],
      },
    });

    const first = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Report lacks merit",
    });
    expect(first).toEqual({ ok: true, reportId: "report-1" });

    const second = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Try again",
    });
    expect(second).toMatchObject({
      ok: false,
      failure: "report_not_pending",
      status: 409,
    });

    expect(harness.stores.reports.get("report-1")?.status).toBe("DECLINED");
    expect(harness.stores.trees.get("tree-1")?.archivedAt).toBeNull();
    expect(harness.stores.adminLogs.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("returns not_found for a missing report", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    expect(
      await harness.policing.resolveReport(ADMIN, {
        reportId: "missing",
        resolution: "DECLINED",
        notes: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("handles DECLINED + REAL without point, tree, or bounty changes and logs the admin action", async () => {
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
            treesPlanted: 2,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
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
      resolution: "DECLINED",
      notes: "Tree is real",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.reports[0]).toMatchObject({
      id: "report-1",
      status: "DECLINED",
      resolver: ADMIN.username,
    });
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });
    expect(snapshot.users.find((u) => u.id === PLANTER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.users.find((u) => u.id === OUTSIDER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.users.find((u) => u.id === VERIFIER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.participantRewards[0]).toMatchObject({
      userId: PLANTER.id,
      treesPlanted: 2,
      treesVerified: 0,
    });
    expect(snapshot.verifications[0]).toMatchObject({
      id: "verification-1",
      rewardClaimed: true,
    });
    expect(snapshot.adminLogs).toEqual([
      expect.objectContaining({
        action: "REPORT_RESOLUTION_report-1",
        reason: "Tree is real",
        admin: ADMIN.username,
      }),
    ]);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.reportResolved("report-1"),
        name: "tree/report.resolved",
        data: {
          reportId: "report-1",
          notes: "Tree is real",
          treeId: "tree-1",
          resolution: "DECLINED",
          resolver: ADMIN.username,
          treeWasAuthentic: true,
          reporterId: "outsider-1",
          planterId: "planter-1",
        },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("handles DECLINED + FAKE by archiving the tree with no point or bounty changes", async () => {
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
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            code: CODE,
          }),
        ],
        reports: [
          makeReport({ id: "report-1", treeId: "tree-1", reporterId: OUTSIDER.id }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Fake tree remains archived",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    expect(harness.stores.trees.get("tree-1")).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(10);
    expect(harness.events.sent[0]).toMatchObject({
      name: "tree/report.resolved",
      data: { treeWasAuthentic: false, resolution: "DECLINED" },
    });
  });
});
