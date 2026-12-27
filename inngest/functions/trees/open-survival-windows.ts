import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const openSurvivalWindows = inngest.createFunction(
  {
    id: "trees/survival-windows.open",
    triggers: [{ cron: "15 2 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.openSurvivalWindows(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
