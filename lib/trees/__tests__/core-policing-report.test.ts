
import { describe, expect, it } from "vitest";

import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  CODE,
  NOW,
  OUTSIDER,
  PLANTER,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

describe("TreePolicing.createTreeReport", () => {
  it("debits 1 policing point, persists PENDING report, emits enriched event, and revalidates", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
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
      },
    });

    const result = await harness.policing.createTreeReport(OUTSIDER, {
      treeId: "tree-1",
      report: "The evidence does not match the location",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === OUTSIDER.id)?.policingPoints,
    ).toBe(1);
    expect(snapshot.reports).toEqual([
      expect.objectContaining({
        id: result.reportId,
        treeId: "tree-1",
        reporterId: OUTSIDER.id,
        report: "The evidence does not match the location",
        status: "PENDING",
        resolver: null,
      }),
    ]);

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.treeReported(result.reportId),
        name: "tree/tree.reported",
        data: {
          treeId: "tree-1",
          report: "The evidence does not match the location",
          reporterId: OUTSIDER.id,
          reportId: result.reportId,
          reporterUsername: OUTSIDER.username,
          treeIsAuthentic: true,
        },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("evaluates eligibility against fresh in-memory state and rejects archived, non-MATURED, already-reported, role-denied, and 0-policing-point cases", async () => {
    const baseSeed = {
      users: [
        makeUser(),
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
    };

    const archived = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            code: CODE,
            archivedAt: NOW,
          }),
        ],
      },
    });
    expect(
      await archived.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });

    const immature = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        trees: [makeTree({ status: "LISTED", isAuthentic: true, code: CODE })],
      },
    });
    expect(
      await immature.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const alreadyReported = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        reports: [makeReport({ treeId: "tree-1", reporterId: OUTSIDER.id })],
      },
    });
    expect(
      await alreadyReported.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "already_reported",
      status: 409,
    });

    const roleDenied = createTestTreeHarness({
      now: NOW,
      seed: baseSeed,
    });
    expect(
      await roleDenied.policing.createTreeReport(PLANTER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const noPoints = createTestTreeHarness({
      now: NOW,
      seed: baseSeed,
    });
    const outsider = noPoints.stores.users.get(OUTSIDER.id);
    expect(outsider).toBeDefined();
    noPoints.stores.users.set(OUTSIDER.id, {
      ...outsider!,
      policingPoints: 0,
    });
    expect(
      await noPoints.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "insufficient_policing_points",
      status: 400,
    });
    expect(noPoints.stores.users.get(OUTSIDER.id)?.policingPoints).toBe(0);
    expect(noPoints.events.sent).toEqual([]);
  });

  it("retries injected P2034 conflicts and debits/creates once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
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
      },
    });

    harness.stores.failNextWithP2034();

    const result = await harness.policing.createTreeReport(OUTSIDER, {
      treeId: "tree-1",
      report: "Conflict retry",
    });

    expect(result.ok).toBe(true);
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(
      harness.stores.users.get(OUTSIDER.id)?.policingPoints,
    ).toBe(1);
    expect(harness.stores.reports.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });
});
