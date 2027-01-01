import { inngest } from "@/inngest/client";
import {
  buildEpochExpiryNotice,
  buildUserNotifyEventId,
  evaluateReminderBucket,
} from "@/lib/notifications/triggers";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

export const notifyExpiringPayouts = inngest.createFunction(
  {
    id: "epochs/expiring-payouts.notify",
    triggers: [{ cron: "0 1 * * *" }],
  },
  async ({ step }) => {
    const notifications = await step.run(
      "epochs/expiring-payouts.scan",
      async () => {
        const now = new Date();
        const cutoff = new Date(now.getTime() + 14 * DAY_MS);
        const claims = await prisma.epochPayoutClaim.findMany({
          where: {
            status: "CLAIMABLE",
            expiresAt: { gt: now, lte: cutoff },
          },
          select: {
            id: true,
            userId: true,
            amountPi: true,
            expiresAt: true,
            pool: true,
          },
        });

        const payloads = [];
        for (const claim of claims) {
          const bucket = evaluateReminderBucket(claim.expiresAt, now);
          if (!bucket) {
            continue;
          }
          payloads.push(
            buildEpochExpiryNotice({
              userId: claim.userId,
              claimId: claim.id,
              amountPi: claim.amountPi,
              expiresAt: claim.expiresAt,
              bucket,
              pool: claim.pool,
            }),
          );
        }
        return payloads;
      },
    );

    if (notifications.length > 0) {
      await step.sendEvent("epochs/expiring-payouts.notify", {
        id: buildUserNotifyEventId("epoch-expiry", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      });
    }

    return { scanned: notifications.length };
  },
);
