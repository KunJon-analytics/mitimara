import { siteConfig } from "@/config/site";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";

export const userCreatedEvent = inngest.createFunction(
  { id: "new-user-created", triggers: [{ event: "auth/user.created" }] },
  async ({ event, step }) => {
    const { userId } = event.data;

    const createdUser = await step.run("sync-new-user-referral", () =>
      prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { referrer: true, id: true, username: true },
        });
        if (!user) {
          return null;
        }

        if (!user.referrer) {
          return { id: user.id, username: user.username };
        }

        const referrer = await tx.user.findFirst({
          where: { username: user.referrer },
          select: { id: true },
        });

        if (!referrer) {
          await tx.user.update({
            where: { id: user.id },
            data: { referrer: null },
            select: { id: true },
          });
          return { id: user.id, username: user.username };
        }

        if (referrer.id === user.id) {
          await tx.user.update({
            where: { id: user.id },
            data: { referrer: null },
            select: { id: true },
          });
          return { id: user.id, username: user.username };
        }

        // Lock the referrer row for the rest of the transaction so concurrent
        // new-user events for the same referrer serialize their count + write
        // (a no-op increment still takes the Postgres row lock). Without this,
        // two referrals can both derive the same stale count and lose one.
        await tx.user.update({
          where: { id: referrer.id },
          data: { noOfReferrals: { increment: 0 } },
          select: { id: true },
        });

        // Derive the count from persisted referred users after acquiring the
        // lock. Replays/re-deliveries derive the same value and hit the `lt`
        // guard, so they never double-increment or write again.
        const referredCount = await tx.user.count({
          where: { referrer: user.referrer },
        });
        await tx.user.updateMany({
          where: { id: referrer.id, noOfReferrals: { lt: referredCount } },
          data: { noOfReferrals: referredCount },
        });
        return { id: user.id, username: user.username };
      }),
    );

    if (!createdUser) {
      return { message: "Invalid User Id" };
    }

    // send TG Admin message for new user
    const message = `<b>Welcome to ${siteConfig.name}, ${createdUser.username}! 🌳</b>

We're thrilled to have you join our green community. Together, we can make the world a greener place, one tree at a time. 🌍💚

Happy tree planting and Pi earning! 🚀

<b>Your MitiMara Team</b>
`;

    await step.sendEvent("send-new-user-notification", {
      name: "notifications/telegram.post",
      data: { message, type: "BROADCAST" },
    });

    return { message: `New user: ${createdUser.username} created!!!` };
  }
);
