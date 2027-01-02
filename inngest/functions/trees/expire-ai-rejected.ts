import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const expireAiRejected = inngest.createFunction(
  {
    id: "trees/ai-rejected-milestones.expire",
    triggers: [{ cron: "30 */6 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.expireAiRejectedMilestones(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
