import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const screenMilestoneEvent = inngest.createFunction(
  {
    id: "trees/milestone.screen",
    idempotency:
      'event.data.milestoneId + ":" + (has(event.data.mediaId) && event.data.mediaId != null ? event.data.mediaId : "none") + ":" + (has(event.data.attempt) && event.data.attempt != null ? string(event.data.attempt) : "0") + (has(event.data.recoveryKey) && event.data.recoveryKey != null ? ":" + event.data.recoveryKey : "")',
    triggers: [{ event: "tree/milestone.screen" }],
  },
  async ({ event, step }) => {
    const { milestoneId, mediaId, attempt } = event.data as {
      milestoneId: string;
      mediaId?: string;
      attempt?: number;
    };
    return treeWorkers.screenMilestone(
      milestoneId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
      mediaId,
      attempt,
    );
  },
);
