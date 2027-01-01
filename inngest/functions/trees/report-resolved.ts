import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";
import { buildTreeEventId } from "@/lib/trees/rules";

export const reportResolvedEvent = inngest.createFunction(
  {
    id: "report-resolved",
    idempotency: "event.data.reportId",
    triggers: [{ event: "tree/report.resolved" }],
  },
  async ({ event, step }) => {
    const {
      reportId,
      notes,
      treeId,
      resolution,
      resolver,
      treeWasAuthentic,
      reporterId,
      planterId,
    } = event.data;
    const stepPort = createInngestTreeStepPort(
      step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
    );
    const result = await treeWorkers.notifyReportResolved(
      {
        reportId,
        notes,
        treeId,
        resolution,
        resolver,
        treeWasAuthentic,
        reporterId,
        planterId,
      },
      stepPort,
    );

    if (!result.sent) {
      return { message: "Invalid Resolved Report" };
    }

    const resolvedTreeId =
      treeId ??
      (await treeWorkers.resolveReportTreeId(reportId, stepPort)).treeId ??
      undefined;

    if (resolvedTreeId) {
      await step.sendEvent("h3-cell-stats-refresh", {
        id: buildTreeEventId.h3CellStatsRefreshTree(
          resolvedTreeId,
          `report:${reportId}`,
        ),
        name: "h3/cell-stats.refresh",
        data: { treeId: resolvedTreeId },
      });
    }

    return { message: `Tree Report: ${reportId} resolved!!!` };
  },
);
