import { inngest } from "@/inngest/client";
import { paymentWorkers } from "@/lib/payments";

export const reconcileStaleU2APayments = inngest.createFunction(
  {
    id: "payments/reconcile-stale-u2a",
    retries: 1,
    triggers: [{ cron: "10 */12 * * *" }],
  },
  async ({ step }) => {
    return step.run("reconcile-stale-u2a-payments", () =>
      paymentWorkers.reconcileStaleInitializedU2A(),
    );
  },
);
