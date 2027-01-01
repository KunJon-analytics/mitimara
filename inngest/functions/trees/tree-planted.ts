import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";
import { buildTreeEventId } from "@/lib/trees/rules";

export const treePlantedEvent = inngest.createFunction(
  { id: "tree-planted", triggers: [{ event: "tree/tree.planted" }] },
  async ({ event, step }) => {
    const { treeId } = event.data;
    const result = await treeWorkers.notifyTreePlanted(
      treeId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Tree" };
    }

    await step.sendEvent("h3-cell-stats-refresh", {
      id: buildTreeEventId.h3CellStatsRefreshTree(treeId, "planted"),
      name: "h3/cell-stats.refresh",
      data: { treeId },
    });

    return { message: `New tree: ${treeId} added!!!` };
  },
);
