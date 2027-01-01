import type {
  NotificationType,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import { validateNotificationSubroute } from "./validation";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;

export type NotificationDb = {
  notification: Pick<
    PrismaClient["notification"],
    "create" | "findUnique" | "findMany" | "count" | "updateMany"
  >;
  user: Pick<PrismaClient["user"], "findUnique" | "update">;
};

export type NotificationMetadata = Prisma.InputJsonValue | null;

export type CreateNotificationInput = {
  readonly userId: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly body: string;
  readonly subroute: string;
  readonly dedupeKey?: string | null;
  readonly metadata?: NotificationMetadata;
};

export type NotificationRecord = {
  id: string;
  userId: string;
  type: NotificationType;
  dedupeKey: string | null;
  title: string;
  body: string;
  subroute: string;
  readAt: Date | null;
  metadata: Prisma.JsonValue | null;
  piDeliveredAt: Date | null;
  createdAt: Date;
};

export type CreateNotificationResult = NotificationRecord & {
  readonly created: boolean;
};

export type NotificationUserSummary = {
  readonly uid: string;
  readonly piNotificationsEnabled: boolean;
};

export type BatchNotificationRecord = NotificationRecord & {
  readonly user: NotificationUserSummary;
};

export type NotificationListFilter = "all" | "unread";

export type ListUserNotificationsInput = {
  readonly userId: string;
  readonly filter?: NotificationListFilter;
  readonly cursor?: string | null;
  readonly limit?: number;
};

export type ListUserNotificationsResult = {
  readonly notifications: NotificationRecord[];
  readonly nextCursor: string | null;
};

type NotificationRowLike = {
  id: string;
  userId: string;
  type: NotificationType;
  dedupeKey: string | null;
  title: string;
  body: string;
  subroute: string;
  readAt: Date | null;
  metadata: unknown;
  piDeliveredAt: Date | null;
  createdAt: Date;
};

function toNotificationRecord(row: NotificationRowLike): NotificationRecord {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    dedupeKey: row.dedupeKey,
    title: row.title,
    body: row.body,
    subroute: row.subroute,
    readAt: row.readAt,
    metadata: (row.metadata ?? null) as Prisma.JsonValue | null,
    piDeliveredAt: row.piDeliveredAt,
    createdAt: row.createdAt,
  };
}

function normalizeDedupeKey(dedupeKey: string | null | undefined): string | null {
  if (typeof dedupeKey !== "string") return null;
  return dedupeKey.length > 0 ? dedupeKey : null;
}

function createData(input: CreateNotificationInput) {
  return {
    userId: input.userId,
    type: input.type,
    dedupeKey: normalizeDedupeKey(input.dedupeKey),
    title: input.title,
    body: input.body,
    subroute: input.subroute,
    ...(input.metadata !== undefined && input.metadata !== null
      ? { metadata: input.metadata }
      : {}),
  };
}

export async function createNotification(
  db: NotificationDb,
  input: CreateNotificationInput,
): Promise<CreateNotificationResult> {
  const subroute = validateNotificationSubroute(input.subroute);
  const dedupeKey = normalizeDedupeKey(input.dedupeKey);

  try {
    const row = await db.notification.create({
      data: createData({ ...input, subroute }),
    });
    return { ...toNotificationRecord(row), created: true };
  } catch (error) {
    if (dedupeKey && isP2002Error(error)) {
      const existing = await db.notification.findUnique({
        where: { dedupeKey },
      });
      if (existing) {
        return { ...toNotificationRecord(existing), created: false };
      }
    }
    throw error;
  }
}

export async function createNotificationsBatch(
  db: NotificationDb,
  inputs: readonly CreateNotificationInput[],
): Promise<BatchNotificationRecord[]> {
  if (inputs.length === 0) return [];

  const validated = inputs.map((input) => ({
    ...input,
    subroute: validateNotificationSubroute(input.subroute),
  }));

  const created: BatchNotificationRecord[] = [];
  for (const input of validated) {
    const dedupeKey = normalizeDedupeKey(input.dedupeKey);
    try {
      const row = await db.notification.create({
        data: createData(input),
        include: {
          user: {
            select: { uid: true, piNotificationsEnabled: true },
          },
        },
      });
      created.push({
        ...toNotificationRecord(row),
        user: {
          uid: row.user.uid,
          piNotificationsEnabled: row.user.piNotificationsEnabled,
        },
      });
    } catch (error) {
      if (dedupeKey && isP2002Error(error)) {
        continue;
      }
      throw error;
    }
  }
  return created;
}

export async function countPiDeliveredLast24h(
  db: NotificationDb,
  userIds: readonly string[],
  now: Date = new Date(),
): Promise<Map<string, number>> {
  const uniqueUserIds = [...new Set(userIds)];
  const counts = new Map<string, number>();
  for (const userId of uniqueUserIds) {
    counts.set(userId, 0);
  }
  if (uniqueUserIds.length === 0) {
    return counts;
  }

  const cutoff = new Date(now.getTime() - DAY_MS);
  const rows = await db.notification.findMany({
    where: {
      userId: { in: uniqueUserIds },
      piDeliveredAt: { gte: cutoff },
    },
    select: { userId: true },
  });

  for (const row of rows) {
    counts.set(row.userId, (counts.get(row.userId) ?? 0) + 1);
  }
  return counts;
}

export async function markPiDelivered(
  db: NotificationDb,
  notificationIds: readonly string[],
  deliveredAt: Date = new Date(),
): Promise<{ count: number }> {
  const ids = [
    ...new Set(
      notificationIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  ];
  if (ids.length === 0) {
    return { count: 0 };
  }

  const result = await db.notification.updateMany({
    where: { id: { in: ids }, piDeliveredAt: null },
    data: { piDeliveredAt: deliveredAt },
  });
  return { count: result.count };
}

function normalizeListLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return DEFAULT_LIST_LIMIT;
  }
  const floored = Math.floor(limit);
  return Math.min(MAX_LIST_LIMIT, Math.max(1, floored));
}

export async function listUserNotifications(
  db: NotificationDb,
  input: ListUserNotificationsInput,
): Promise<ListUserNotificationsResult> {
  const limit = normalizeListLimit(input.limit);
  const filter = input.filter === "unread" ? "unread" : "all";
  const rows = await db.notification.findMany({
    where: {
      userId: input.userId,
      ...(filter === "unread" ? { readAt: null } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(input.cursor
      ? { cursor: { id: input.cursor }, skip: 1 }
      : {}),
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];

  return {
    notifications: page.map((row) => toNotificationRecord(row)),
    nextCursor: hasMore && last ? last.id : null,
  };
}

export async function getUnreadNotificationCount(
  db: NotificationDb,
  userId: string,
): Promise<number> {
  return db.notification.count({
    where: { userId, readAt: null },
  });
}

export async function markNotificationRead(
  db: NotificationDb,
  userId: string,
  notificationId: string,
  now: Date = new Date(),
): Promise<{ count: number }> {
  const result = await db.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: now },
  });
  return { count: result.count };
}

export async function markAllNotificationsRead(
  db: NotificationDb,
  userId: string,
  now: Date = new Date(),
): Promise<{ count: number }> {
  const result = await db.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: now },
  });
  return { count: result.count };
}

export async function updatePiNotificationsPreference(
  db: NotificationDb,
  userId: string,
  enabled: boolean,
): Promise<{ id: string; piNotificationsEnabled: boolean }> {
  return db.user.update({
    where: { id: userId },
    data: { piNotificationsEnabled: enabled },
    select: { id: true, piNotificationsEnabled: true },
  });
}
