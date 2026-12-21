
import { describe, expect, it, vi } from "vitest";

import { buildTreeEventId, formatTreeReportedNotice } from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  OUTSIDER_ID,
  PLANTER_ID,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

describe("TreeWorkers.notifyTreeReported", () => {
  it("uses an enriched payload with zero DB reads", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      treeId: "tree-1",
      report: "This tree looks fake",
      reporterId: OUTSIDER_ID,
      reportId: "report-1",
      reporterUsername: "outsider",
      treeIsAuthentic: true,
    };

    const result = await harness.workers.notifyTreeReported(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportContext).not.toHaveBeenCalled();
    expect(steps.runCounts).toEqual({});
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              report: "This tree looks fake",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("falls back to a DB read for a legacy in-flight payload missing enrichment fields", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: OUTSIDER_ID, username: "outsider", points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            report: "This tree looks fake",
            status: "PENDING",
          }),
        ],
      },
    });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      treeId: "tree-1",
      report: "This tree looks fake",
      reporterId: OUTSIDER_ID,
    };

    const result = await harness.workers.notifyTreeReported(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportContext).toHaveBeenCalledTimes(1);
    expect(steps.runCounts[treeStepId.treeReported.load("tree-1")]).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              report: "This tree looks fake",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("persists a missing report row for a legacy payload, debits a policing point, emits Telegram, and is replay-safe", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter" }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
          }),
        ],
      },
    });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeReported(
      {
        treeId: "tree-1",
        report: "Legacy queued report",
        reporterId: OUTSIDER_ID,
      },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(getReportContext).toHaveBeenCalledTimes(1);
    expect(
      steps.runCounts[treeStepId.treeReported.load("tree-1")],
    ).toBe(1);
    const reports = harness.stores.snapshot().reports;
    expect(reports).toHaveLength(1);
    const created = reports[0]!;
    expect(created).toMatchObject({
      treeId: "tree-1",
      reporterId: OUTSIDER_ID,
      report: "Legacy queued report",
      status: "PENDING",
      resolver: null,
    });
    expect(harness.stores.users.get(OUTSIDER_ID)?.policingPoints).toBe(1);
    expect(
      steps.emitCounts[treeStepId.treeReported.notice(created.id)],
    ).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported(created.id),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: created.id,
              treeId: "tree-1",
              report: "Legacy queued report",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);

    const replaySteps = createSimulatedTreeStepPort({ events: harness.events });
    const replay = await harness.workers.notifyTreeReported(
      {
        treeId: "tree-1",
        report: "Legacy queued report",
        reporterId: OUTSIDER_ID,
      },
      replaySteps,
    );

    expect(replay).toEqual({ sent: true });
    expect(harness.stores.reports.size).toBe(1);
    expect(harness.stores.users.get(OUTSIDER_ID)?.policingPoints).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("returns sent false when a legacy payload cannot be resolved from the DB", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeReported(
      {
        treeId: "missing-tree",
        report: "Gone",
        reporterId: OUTSIDER_ID,
      },
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});
