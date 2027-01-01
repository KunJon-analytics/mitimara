import { localBountyLogicConfig } from "@/config/rules";
import { inngest } from "@/inngest/client";
import {
  buildBountyExpiringNotice,
  buildBountyRolloverNotice,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";
import { sweepExpiredBountyTranches } from "@/lib/payments/adapters";
import { treeRewardPot } from "@/lib/pots/constants";
import { prisma } from "@/lib/prisma";
import { buildTreeEventId } from "@/lib/trees/rules";

const DAY_MS = 24 * 60 * 60 * 1000;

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

    const sweepNotifications = result.sweepEvents.map((event) =>
      buildBountyRolloverNotice({
        userId: event.creatorId,
        parentBountyId: event.parentBountyId,
        childBountyId: event.childBountyId,
        stage: event.stage,
        amountPi: event.amountPi,
      }),
    );
    if (sweepNotifications.length > 0) {
      await step.sendEvent("bounty-sweep-notifications", {
        id: buildUserNotifyEventId("bounty-sweep", sweepNotifications),
        name: "notifications/user.notify",
        data: { notifications: sweepNotifications },
      });
    }

    const expiringNotifications = await step.run(
      "bounties/expiring-notifications.scan",
      async () => {
        const now = new Date();
        const cutoff = new Date(now.getTime() + 3 * DAY_MS);
        const expiring = await prisma.localBounty.findMany({
          where: {
            paymentId: { not: null },
            endDate: { gt: now, lte: cutoff },
          },
          select: {
            id: true,
            title: true,
            creatorId: true,
            endDate: true,
          },
        });
        return expiring.map((bounty) =>
          buildBountyExpiringNotice({
            userId: bounty.creatorId,
            localBountyId: bounty.id,
            title: bounty.title,
            endDate: bounty.endDate,
          }),
        );
      },
    );
    if (expiringNotifications.length > 0) {
      await step.sendEvent("bounty-expiring-notifications", {
        id: buildUserNotifyEventId(
          "bounty-expiring",
          expiringNotifications,
        ),
        name: "notifications/user.notify",
        data: { notifications: expiringNotifications },
      });
    }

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
