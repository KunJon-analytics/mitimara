import { inngest } from "@/inngest/client";
import { createInngestTreeStepPort, treeWorkers } from "@/lib/trees";

export const escalateTimedOutDisputes = inngest.createFunction(
  {
    id: "trees/dispute-panel.escalate-timed-out",
    triggers: [{ cron: "15 */6 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.escalateTimedOutDisputes(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
