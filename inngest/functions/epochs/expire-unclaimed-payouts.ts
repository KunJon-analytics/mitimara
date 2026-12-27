import { inngest } from "@/inngest/client";
import { createInngestEpochStepPort, epochWorkers } from "@/lib/epochs";

export const expireUnclaimedPayouts = inngest.createFunction(
  {
    id: "epochs/unclaimed-payouts.expire",
    triggers: [{ cron: "45 0 * * *" }],
  },
  async ({ step }) => {
    return epochWorkers.expireUnclaimedPayouts(
      createInngestEpochStepPort(
        step as unknown as Parameters<typeof createInngestEpochStepPort>[0],
      ),
    );
  },
);
