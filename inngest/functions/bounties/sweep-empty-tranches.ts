import { localBountyLogicConfig } from "@/config/rules";
import { inngest } from "@/inngest/client";
import { sweepExpiredBountyTranches } from "@/lib/payments/adapters";
import { treeRewardPot } from "@/lib/pots/constants";
import { prisma } from "@/lib/prisma";
import { buildTreeEventId } from "@/lib/trees/rules";

export const sweepEmptyBountyTranches = inngest.createFunction(
  {
    id: "bounties/survival-tranches.sweep",
    triggers: [{ cron: "30 0 * * *" }],
  },
  async ({ step }) => {
    const result = await step.run("bounties/survival-tranches.sweep.run", () =>
      sweepExpiredBountyTranches(prisma, {
        treeRewardPotName: treeRewardPot.name as string,
        localBountyTax: localBountyLogicConfig.tax,
      }),
    );
    const changed =
      result.sweptPlantingCount +
        result.swept90Count +
        result.swept365Count +
        result.sweptQuickCount +
        result.rolledOver90Count +
        result.rolledOver365Count >
      0;
    if (changed) {
      await step.sendEvent("h3-cell-stats-refresh", {
        id: buildTreeEventId.h3CellStatsRefreshAll(
          `sweep-empty-tranches:${new Date().toISOString()}`,
        ),
        name: "h3/cell-stats.refresh",
        data: {},
      });
    }
    return result;
  },
);
