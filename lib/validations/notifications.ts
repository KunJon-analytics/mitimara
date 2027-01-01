import * as z from "zod";

import * as $Enums from "@/generated/prisma/enums";

export const notificationFilterSchema = z.enum(["all", "unread"]);

export type NotificationFilter = z.infer<typeof notificationFilterSchema>;

export const notificationQuerySchema = z.object({
  filter: notificationFilterSchema.default("all"),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const notificationItemSchema = z.object({
  id: z.string(),
  userId: z.string(),
  type: z.nativeEnum($Enums.NotificationType),
  dedupeKey: z.string().nullable().optional().default(null),
  title: z.string(),
  body: z.string(),
  subroute: z.string(),
  readAt: z.coerce.date().nullable().optional().default(null),
  metadata: z.unknown().nullable().optional().default(null),
  piDeliveredAt: z.coerce.date().nullable().optional().default(null),
  createdAt: z.coerce.date(),
});

export type NotificationItem = z.infer<typeof notificationItemSchema>;

export const notificationsResponseSchema = z.object({
  items: z.array(notificationItemSchema),
  unreadCount: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
});

export type NotificationsResponse = z.infer<typeof notificationsResponseSchema>;

export const markNotificationReadActionSchema = z.object({
  accessToken: z.string().min(1).optional(),
  notificationId: z.string().min(1),
});

export const markAllNotificationsReadActionSchema = z.object({
  accessToken: z.string().min(1).optional(),
});

export const setPiNotificationsEnabledActionSchema = z.object({
  accessToken: z.string().min(1).optional(),
  enabled: z.boolean(),
});
