import { inngest } from "@/inngest/client";
import {
  reconcileAllH3CellStats,
  recomputeH3CellStats,
  resolveCellsForBounty,
  resolveCellsForTree,
  type H3CellTarget,
  type H3StatsDb,
} from "@/lib/geo/stats";
import { prisma } from "@/lib/prisma";

export const refreshH3CellStats = inngest.createFunction(
  {
    id: "geo/h3-cell-stats.refresh",
    triggers: [{ event: "h3/cell-stats.refresh" }],
    debounce: {
      key: 'has(event.data.treeId) && event.data.treeId != null ? "tree:" + event.data.treeId : has(event.data.localBountyId) && event.data.localBountyId != null ? "bounty:" + event.data.localBountyId : has(event.data.bountyId) && event.data.bountyId != null ? "bounty:" + event.data.bountyId : has(event.data.h3Index) && event.data.h3Index != null ? "hex:" + event.data.h3Index : "global"',
      period: "30s",
    },
    concurrency: { limit: 2 },
  },
  async ({ event, step }) => {
    const { treeId, localBountyId, cells } = event.data as {
      treeId?: string;
      localBountyId?: string;
      cells?: { h3Index: string; resolution: 6 | 7 | 8 | 9 }[];
    };

    return step.run("h3-cell-stats.refresh", async () => {
      const db = prisma as unknown as H3StatsDb;
      const targets: H3CellTarget[] = [];
      let reconcileAllFallback = false;

      if (treeId) {
        const tree = await prisma.tree.findUnique({
          where: { id: treeId },
          select: {
            h3Res6: true,
            h3Res7: true,
            h3Res8: true,
            h3Res9: true,
            latitude: true,
            longitude: true,
          },
        });
        if (tree) {
          targets.push(...resolveCellsForTree(tree));
        }
      }

      if (localBountyId) {
        const [bounty, existingRes9] = await Promise.all([
          prisma.localBounty.findUnique({
            where: { id: localBountyId },
            select: {
              h3Coverage: true,
              h3Resolution: true,
            },
          }),
          prisma.h3CellStats.findMany({
            where: { resolution: 9 },
            select: { h3Index: true },
          }),
        ]);
        if (bounty) {
          const bountyTargets = resolveCellsForBounty(
            bounty,
            existingRes9.map((row) => row.h3Index),
          );
          targets.push(...bountyTargets);
          if (bounty.h3Resolution === null && bountyTargets.length === 0) {
            reconcileAllFallback = true;
          }
        }
      }

      if (cells && cells.length > 0) {
        targets.push(
          ...cells.map((cell) => ({
            h3Index: cell.h3Index,
            resolution: cell.resolution,
          })),
        );
      }

      if (
        targets.length === 0 &&
        (reconcileAllFallback ||
          (!treeId && !localBountyId && (!cells || cells.length === 0)))
      ) {
        const summary = await reconcileAllH3CellStats(db, {
          apply: true,
          now: new Date(),
        });
        return summary;
      }

      const result = await recomputeH3CellStats(db, targets, new Date());
      return { targets: targets.length, ...result };
    });
  },
);
