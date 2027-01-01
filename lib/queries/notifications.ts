import type { NotificationDb } from "@/lib/notifications/store";
import {
  getUnreadNotificationCount,
  listUserNotifications,
} from "@/lib/notifications/store";
import type { NotificationFilter } from "@/lib/validations/notifications";

export type NotificationsPageQuery = Readonly<{
  userId: string;
  filter?: NotificationFilter;
  cursor?: string;
  limit?: number;
}>;

export async function queryNotificationsPage(
  db: NotificationDb,
  input: NotificationsPageQuery,
) {
  const [list, unreadCount] = await Promise.all([
    listUserNotifications(db, {
      userId: input.userId,
      filter: input.filter,
      cursor: input.cursor,
      limit: input.limit,
    }),
    getUnreadNotificationCount(db, input.userId),
  ]);

  return {
    items: list.notifications,
    unreadCount,
    nextCursor: list.nextCursor,
  };
}
