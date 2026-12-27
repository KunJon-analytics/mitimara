import { inngest } from "@/inngest/client";
import { createInngestEpochStepPort, epochWorkers } from "@/lib/epochs";

export const closeRewardEpoch = inngest.createFunction(
  {
    id: "epochs/reward-epoch.close",
    triggers: [{ cron: "15 0 * * *" }],
  },
  async ({ step }) => {
    return epochWorkers.closeDueEpoch(
      createInngestEpochStepPort(
        step as unknown as Parameters<typeof createInngestEpochStepPort>[0],
      ),
    );
  },
);
