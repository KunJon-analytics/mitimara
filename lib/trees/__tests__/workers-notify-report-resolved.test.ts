
import { describe, expect, it, vi } from "vitest";

import {
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import {
  buildDisputeResolvedNotice,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";
import { buildTreeEventId, formatReportResolvedNotice } from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  OUTSIDER_ID,
  PLANTER_ID,
  VERIFIER_ID,
  makeBounty,
  makeReport,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreeWorkers.notifyReportResolved", () => {
  it("uses an enriched payload with zero DB reads", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const getReportResolutionContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportResolutionContext",
    );
    const settleLegacyResolvedReport = vi.spyOn(
      harness.stores.ports.workers,
      "settleLegacyResolvedReport",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      reportId: "report-1",
      notes: "Confirmed by admin",
      treeId: "tree-1",
      resolution: "AGREED" as const,
      resolver: "admin",
      treeWasAuthentic: true,
      reporterId: OUTSIDER_ID,
      planterId: PLANTER_ID,
    };
    const notifications = [
      buildDisputeResolvedNotice({
        userId: OUTSIDER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
      buildDisputeResolvedNotice({
        userId: PLANTER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
    ];

    const result = await harness.workers.notifyReportResolved(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportResolutionContext).not.toHaveBeenCalled();
    expect(settleLegacyResolvedReport).not.toHaveBeenCalled();
    expect(steps.runCounts).toEqual({});
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(payload, harness.config),
          type: "BUG_REPORT",
        },
      },
      {
        id: buildUserNotifyEventId("report-resolved:report-1", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      },
    ]);
  });

  it("falls back to the DB read for a legacy payload and computes pre-flip treeWasAuthentic on AGREED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            status: "AGREED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-1",
            admin: "admin",
            reason: "DB notes",
            action: "REPORT_RESOLUTION_report-1",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const settleLegacyResolvedReport = vi.spyOn(
      harness.stores.ports.workers,
      "settleLegacyResolvedReport",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy notes" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(settleLegacyResolvedReport).toHaveBeenCalledTimes(1);
    expect(
      steps.runCounts[treeStepId.reportResolved.load("report-1")],
    ).toBe(1);
    const notifications = [
      buildDisputeResolvedNotice({
        userId: OUTSIDER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
      buildDisputeResolvedNotice({
        userId: PLANTER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
    ];
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Legacy notes",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
      {
        id: buildUserNotifyEventId("report-resolved:report-1", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      },
    ]);
  });

  it("computes treeWasAuthentic directly for a legacy DECLINED resolution", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({
            id: "tree-2",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
          }),
        ],
        reports: [
          makeReport({
            id: "report-2",
            treeId: "tree-2",
            status: "DECLINED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-2",
            admin: "admin",
            reason: "Declined notes",
            action: "REPORT_RESOLUTION_report-2",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-2", notes: "Legacy declined notes" },
      steps,
    );

    const notifications = [
      buildDisputeResolvedNotice({
        userId: OUTSIDER_ID,
        reportId: "report-2",
        resolution: "DECLINED",
        treeWasAuthentic: false,
      }),
      buildDisputeResolvedNotice({
        userId: PLANTER_ID,
        reportId: "report-2",
        resolution: "DECLINED",
        treeWasAuthentic: false,
      }),
    ];
    expect(result).toEqual({ sent: true });
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-2"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-2",
              treeId: "tree-2",
              resolution: "DECLINED",
              resolver: "admin",
              notes: "Legacy declined notes",
              treeWasAuthentic: false,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
      {
        id: buildUserNotifyEventId("report-resolved:report-2", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      },
    ]);
  });

  it("settles an unprocessed legacy AGREED resolution, emits non-inverted copy, and is idempotent once AdminLogAction exists", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: VERIFIER_ID,
            username: "verifier",
            points: 10,
            policingPoints: 1,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER_ID,
            treesVerified: 1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            treeId: "tree-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            status: "AGREED",
            resolver: "admin",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy resolution" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(
      steps.runCounts[treeStepId.reportResolved.load("report-1")],
    ).toBe(1);
    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees[0]).toMatchObject({
      id: "tree-1",
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER_ID]?.points).toBe(0);
    expect(usersById[VERIFIER_ID]?.points).toBe(
      10 - VERIFIER_ECOSYSTEM_REWARD,
    );
    expect(usersById[OUTSIDER_ID]?.policingPoints).toBe(1 + POLICING_REWARDS);
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(1);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
    expect(snapshot.adminLogs).toEqual([
      expect.objectContaining({
        action: "REPORT_RESOLUTION_report-1",
        reason: "Legacy resolution",
        admin: "admin",
      }),
    ]);
    const notifications = [
      buildDisputeResolvedNotice({
        userId: OUTSIDER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
      buildDisputeResolvedNotice({
        userId: PLANTER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
    ];
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Legacy resolution",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
      {
        id: buildUserNotifyEventId("report-resolved:report-1", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      },
    ]);

    const replaySteps = createSimulatedTreeStepPort({ events: harness.events });
    const replay = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy resolution" },
      replaySteps,
    );

    expect(replay).toEqual({ sent: true });
    const afterReplay = harness.stores.snapshot();
    expect(afterReplay.adminLogs).toHaveLength(1);
    expect(afterReplay.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    expect(
      afterReplay.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(0);
    expect(
      afterReplay.users.find((user) => user.id === OUTSIDER_ID)
        ?.policingPoints,
    ).toBe(1 + POLICING_REWARDS);
    expect(
      afterReplay.participantRewards.find(
        (reward) => reward.id === "reward-planter",
      )?.treesPlanted,
    ).toBe(1);
    expect(harness.events.sent).toHaveLength(2);
  });

  it("uses an existing AdminLogAction without double settlement and inverts post-flip tree.isAuthentic for AGREED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 0, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 3,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
            localBountyId: "bounty-1",
            rewardClaimed: false,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 1,
            isClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            status: "AGREED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-1",
            admin: "admin",
            reason: "Original notes",
            action: "REPORT_RESOLUTION_report-1",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.adminLogs).toHaveLength(1);
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    expect(
      snapshot.users.find((user) => user.id === OUTSIDER_ID)?.policingPoints,
    ).toBe(3);
    expect(
      snapshot.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(0);
    expect(snapshot.participantRewards[0]?.treesPlanted).toBe(1);
    const notifications = [
      buildDisputeResolvedNotice({
        userId: OUTSIDER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
      buildDisputeResolvedNotice({
        userId: PLANTER_ID,
        reportId: "report-1",
        resolution: "AGREED",
        treeWasAuthentic: true,
      }),
    ];
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Original notes",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
      {
        id: buildUserNotifyEventId("report-resolved:report-1", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      },
    ]);
  });

  it("returns sent false when a legacy payload cannot be resolved from the DB", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "missing-report", notes: "No report" },
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});
