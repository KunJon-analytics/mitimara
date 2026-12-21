import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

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

    return { message: `New tree: ${treeId} added!!!` };
  },
);
