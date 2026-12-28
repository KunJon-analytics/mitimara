import { inngest } from "@/inngest/client";
import { createInngestEpochStepPort, epochWorkers } from "@/lib/epochs";

export const reconcileStrandedClaims = inngest.createFunction(
  {
    id: "epochs/stranded-claims.reconcile",
    triggers: [{ cron: "30 */2 * * *" }],
  },
  async ({ step }) => {
    return epochWorkers.reconcileStrandedClaims(
      createInngestEpochStepPort(
        step as unknown as Parameters<typeof createInngestEpochStepPort>[0],
      ),
    );
  },
);
