import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const screenMilestoneEvent = inngest.createFunction(
  {
    id: "trees/milestone.screen",
    idempotency: 'event.data.milestoneId + ":" + event.data.mediaId',
    triggers: [{ event: "tree/milestone.screen" }],
  },
  async ({ event, step }) => {
    const { milestoneId, mediaId } = event.data as {
      milestoneId: string;
      mediaId?: string;
    };
    return treeWorkers.screenMilestone(
      milestoneId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
      mediaId,
    );
  },
);
