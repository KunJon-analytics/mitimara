import { inngest } from "@/inngest/client";
import { notificationCore } from "@/lib/notifications";

export const userNotification = inngest.createFunction(
  {
    id: "notifications/user.notify",
    triggers: [{ event: "notifications/user.notify" }],
  },
  async ({ event, step }) => {
    const result = await step.run("notifications/user.notify.dispatch", () =>
      notificationCore.notifyMany(event.data.notifications),
    );
    return {
      created: result.created,
      deliveredIds: result.deliveredIds,
    };
  },
);
