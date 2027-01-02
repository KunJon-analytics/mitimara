import { inngest } from "@/inngest/client";
import { createInngestTreeStepPort, treeWorkers } from "@/lib/trees";

export const detectCollusionRingsCron = inngest.createFunction(
  {
    id: "policing/collusion-rings.detect",
    triggers: [{ cron: "30 2 * * *" }],
  },
  async ({ step }) => {
    return treeWorkers.detectCollusionRings(
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );
  },
);
