import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";
import { buildTreeEventId } from "@/lib/trees/rules";

export const treeVerificationCompleted = inngest.createFunction(
  {
    id: "tree-verification-completed",
    idempotency: "event.data.treeId",
    triggers: [{ event: "tree/verification.completed" }],
  },
  async ({ event, step }) => {
    const { treeId } = event.data;
    const result = await treeWorkers.completeVerification(
      treeId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (result.outcome === "ignored") {
      return { message: "Invalid Tree" };
    }

    await step.sendEvent("h3-cell-stats-refresh", {
      id: buildTreeEventId.h3CellStatsRefreshTree(
        treeId,
        "verification-completed",
      ),
      name: "h3/cell-stats.refresh",
      data: { treeId },
    });

    return { message: `Tree: ${treeId} completely mature!!!` };
  },
);
