import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const retryAiScreening = inngest.createFunction(
  {
    id: "trees/ai-screening.retry",
    triggers: [{ cron: "0 */4 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.retryAiScreening(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
