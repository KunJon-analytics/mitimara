import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const expireStaleJuryAssignments = inngest.createFunction(
  {
    id: "trees/stale-jury-assignments.expire",
    triggers: [{ cron: "*/15 * * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.expireStaleJuryAssignments(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
