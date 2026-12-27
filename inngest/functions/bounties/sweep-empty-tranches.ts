import { localBountyLogicConfig } from "@/config/rules";
import { inngest } from "@/inngest/client";
import { sweepExpiredBountyTranches } from "@/lib/payments/adapters";
import { treeRewardPot } from "@/lib/pots/constants";
import { prisma } from "@/lib/prisma";

export const sweepEmptyBountyTranches = inngest.createFunction(
  {
    id: "bounties/survival-tranches.sweep",
    triggers: [{ cron: "30 0 * * *" }],
  },
  async () =>
    sweepExpiredBountyTranches(prisma, {
      treeRewardPotName: treeRewardPot.name as string,
      localBountyTax: localBountyLogicConfig.tax,
    }),
);
