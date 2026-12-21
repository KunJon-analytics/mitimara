import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const treeInfoUpdatedEvent = inngest.createFunction(
  { id: "tree-info-updated", triggers: [{ event: "tree/info.updated" }] },
  async ({ event, step }) => {
    const { treeId } = event.data;
    const result = await treeWorkers.notifyTreeInfoUpdated(
      treeId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Tree" };
    }

    return { message: `Tree: ${treeId} info updated!!!` };
  },
);
