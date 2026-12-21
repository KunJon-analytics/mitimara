import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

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
    } = event.data;
    const result = await treeWorkers.notifyReportResolved(
      {
        reportId,
        notes,
        treeId,
        resolution,
        resolver,
        treeWasAuthentic,
      },
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Resolved Report" };
    }

    return { message: `Tree Report: ${reportId} resolved!!!` };
  },
);
