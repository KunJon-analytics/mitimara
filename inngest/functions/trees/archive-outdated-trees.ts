import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const archiveOutdatedTrees = inngest.createFunction(
  { id: "trees/outdated.archive", triggers: [{ cron: "5 1 * * *" }] },
  async ({ step }) => {
    return treeWorkers.archiveOutdated(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
