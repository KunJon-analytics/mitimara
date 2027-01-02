import { epochEconomyConfig } from "@/config/rules";
import { inngest } from "@/inngest/client";
import { reconcileStuckAdoptionBonuses as runAdoptionBonusReconcile } from "@/lib/payments/adapters/prisma-payments";
import prisma from "@/lib/prisma";

export const reconcileStuckAdoptionBonuses = inngest.createFunction(
  {
    id: "payments/adoption-bonuses.reconcile",
    triggers: [{ cron: "45 */2 * * *" }],
  },
  async ({ step }) => {
    return step.run("reconcile-stuck-adoption-bonuses", () =>
      runAdoptionBonusReconcile(prisma, {
        graceMinutes: epochEconomyConfig.claimReconcileGraceMinutes,
      }),
    );
  },
);
