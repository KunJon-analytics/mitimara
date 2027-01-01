import { env } from "@/env.mjs";
import { prisma } from "@/lib/prisma";

import { createNotificationCore, type NotificationCore } from "./core";
import { createPiNotificationCenterAdapter } from "./pi-center";

export * from "./validation";
export * from "./pi-center";
export * from "./store";
export * from "./core";

let cachedCore: NotificationCore | undefined;

export function getNotificationCore(): NotificationCore {
  if (!cachedCore) {
    const piCenter = createPiNotificationCenterAdapter({
      enabled: env.PI_NOTIFICATIONS_ENABLED === "true",
      apiKey: env.PI_API_KEY,
      baseUrl: env.PI_PLATFORM_API_URL,
    });
    cachedCore = createNotificationCore({
      db: prisma,
      piCenter,
    });
  }
  return cachedCore;
}

export const notificationCore: NotificationCore = {
  notify: (input) => getNotificationCore().notify(input),
  notifyMany: (inputs) => getNotificationCore().notifyMany(inputs),
};
