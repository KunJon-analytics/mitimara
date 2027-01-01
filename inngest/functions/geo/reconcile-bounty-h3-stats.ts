import { inngest } from "@/inngest/client";
import { reconcileAllH3CellStats, type H3StatsDb } from "@/lib/geo/stats";
import { prisma } from "@/lib/prisma";

export const reconcileH3CellStats = inngest.createFunction(
  {
    id: "geo/h3-cell-stats.reconcile",
    triggers: [{ cron: "40 0 * * *" }],
  },
  async ({ step }) =>
    step.run("h3-cell-stats.reconcile", () =>
      reconcileAllH3CellStats(prisma as unknown as H3StatsDb, {
        apply: true,
        now: new Date(),
      }),
    ),
);
