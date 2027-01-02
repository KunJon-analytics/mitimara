import { epochEconomyConfig, localBountyLogicConfig } from "@/config/rules";
import { inngest } from "@/inngest/client";
import { reconcileUncreditedPots as runPotReconcile } from "@/lib/payments/adapters/prisma-pot-reconcile";
import prisma from "@/lib/prisma";

export const reconcileUncreditedPots = inngest.createFunction(
  {
    id: "pots/uncredited-payments.reconcile",
    triggers: [{ cron: "50 */12 * * *" }],
  },
  async ({ step }) => {
    return step.run("reconcile-uncredited-pots", () =>
      runPotReconcile(prisma, {
        localBountyTax: localBountyLogicConfig.tax,
        graceMinutes: epochEconomyConfig.claimReconcileGraceMinutes,
      }),
    );
  },
);
