import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const treeReportedEvent = inngest.createFunction(
  { id: "tree-reported", triggers: [{ event: "tree/tree.reported" }] },
  async ({ event, step }) => {
    const {
      treeId,
      report,
      reporterId,
      reportId,
      reporterUsername,
      treeIsAuthentic,
    } = event.data;
    const result = await treeWorkers.notifyTreeReported(
      {
        treeId,
        report,
        reporterId,
        reportId,
        reporterUsername,
        treeIsAuthentic,
      },
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Tree" };
    }

    return {
      message: `New tree Report: ${reportId ?? treeId} added!!!`,
    };
  },
);
