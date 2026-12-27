import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const escalateUnverifiedMilestones = inngest.createFunction(
  {
    id: "trees/unverified-milestones.escalate",
    triggers: [{ cron: "0 2 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.escalateUnverifiedMilestones(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
