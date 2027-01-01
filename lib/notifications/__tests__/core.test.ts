import { describe, expect, it, vi } from "vitest";

import type { NotificationType } from "@/generated/prisma/enums";
import { createNotificationCore } from "@/lib/notifications/core";
import { createPiNotificationCenterAdapter } from "@/lib/notifications/pi-center";
import type {
  NotificationDb,
  NotificationRecord,
} from "@/lib/notifications/store";

const NOW = new Date("2027-01-01T12:00:00.000Z");

type FakeUser = {
  id: string;
  uid: string;
  username: string;
  piNotificationsEnabled: boolean;
};

type FakeNotificationRow = NotificationRecord;

function p2002(): Error & { code: string } {
  const error = new Error("Unique constraint failed on dedupeKey") as Error & {
    code: string;
  };
  error.code = "P2002";
  return error;
}

function createFakeDb(options: {
  user?: FakeUser;
  existingNotifications?: FakeNotificationRow[];
} = {}) {
  const user: FakeUser = options.user ?? {
    id: "user-1",
    uid: "uid-1",
    username: "alice",
    piNotificationsEnabled: false,
  };
  const notifications = new Map<string, FakeNotificationRow>();
  for (const row of options.existingNotifications ?? []) {
    notifications.set(row.id, row);
  }
  let nextId = 1;

  const findExistingByDedupeKey = (dedupeKey: string | null) => {
    if (!dedupeKey) return undefined;
    return [...notifications.values()].find(
      (row) => row.dedupeKey === dedupeKey,
    );
  };

  const create = vi.fn(
    async (args: {
      data: {
        userId: string;
        type: NotificationType;
        dedupeKey?: string | null;
        title: string;
        body: string;
        subroute: string;
        metadata?: unknown;
      };
      include?: { user?: unknown };
    }) => {
      if (args.data.dedupeKey) {
        const existing = findExistingByDedupeKey(args.data.dedupeKey);
        if (existing) {
          throw p2002();
        }
      }
      const row: FakeNotificationRow = {
        id: `notification-${nextId++}`,
        userId: args.data.userId,
        type: args.data.type,
        dedupeKey: args.data.dedupeKey ?? null,
        title: args.data.title,
        body: args.data.body,
        subroute: args.data.subroute,
        readAt: null,
        metadata: (args.data.metadata ?? null) as NotificationRecord["metadata"],
        piDeliveredAt: null,
        createdAt: NOW,
      };
      notifications.set(row.id, row);
      if (args.include?.user) {
        return {
          ...row,
          user: {
            uid: user.uid,
            piNotificationsEnabled: user.piNotificationsEnabled,
          },
        };
      }
      return row;
    },
  );

  const findUnique = vi.fn(
    async (args: { where: { dedupeKey?: string; id?: string } }) => {
      if (args.where.dedupeKey) {
        return findExistingByDedupeKey(args.where.dedupeKey) ?? null;
      }
      if (args.where.id) {
        return notifications.get(args.where.id) ?? null;
      }
      return null;
    },
  );

  const findMany = vi.fn(
    async (args: {
      where?: {
        userId?: { in?: string[] } | string;
        piDeliveredAt?: { gte?: Date; lte?: Date } | null;
      };
      select?: { userId?: boolean };
    }) => {
      const ids = args.where?.userId;
      const idList = Array.isArray((ids as { in?: string[] })?.in)
        ? ((ids as { in?: string[] }).in as string[])
        : typeof ids === "string"
          ? [ids]
          : null;
      const deliveredFilter = args.where?.piDeliveredAt;
      const gte =
        deliveredFilter && typeof deliveredFilter === "object"
          ? deliveredFilter.gte
          : undefined;

      return [...notifications.values()]
        .filter((row) => (idList ? idList.includes(row.userId) : true))
        .filter((row) => {
          if (!gte) return true;
          return row.piDeliveredAt !== null && row.piDeliveredAt >= gte;
        })
        .map((row) => ({ userId: row.userId }));
    },
  );

  const updateMany = vi.fn(
    async (args: {
      where: {
        id?: { in?: string[] } | string;
        userId?: string;
        readAt?: null;
        piDeliveredAt?: null;
      };
      data: { piDeliveredAt?: Date; readAt?: Date };
    }) => {
      let count = 0;
      for (const row of notifications.values()) {
        const idFilter = args.where.id;
        if (typeof idFilter === "string" && row.id !== idFilter) continue;
        if (
          idFilter &&
          typeof idFilter === "object" &&
          Array.isArray(idFilter.in) &&
          !idFilter.in.includes(row.id)
        ) {
          continue;
        }
        if (args.where.userId && row.userId !== args.where.userId) continue;
        if (args.where.readAt === null && row.readAt !== null) continue;
        if (args.where.piDeliveredAt === null && row.piDeliveredAt !== null) {
          continue;
        }
        if (args.data.piDeliveredAt) {
          row.piDeliveredAt = args.data.piDeliveredAt;
        }
        if (args.data.readAt) {
          row.readAt = args.data.readAt;
        }
        count += 1;
      }
      return { count };
    },
  );

  const count = vi.fn(async () => 0);

  const db = {
    notification: {
      create,
      findUnique,
      findMany,
      count,
      updateMany,
    },
    user: {
      findUnique: vi.fn(
        async (args: {
          where: { id: string };
          select?: { uid?: boolean; piNotificationsEnabled?: boolean };
        }) => {
          if (args.where.id !== user.id) return null;
          return {
            uid: user.uid,
            piNotificationsEnabled: user.piNotificationsEnabled,
          };
        },
      ),
      update: vi.fn(),
    },
  } as unknown as NotificationDb;

  return { db, notifications, user, mocks: { create, findUnique, findMany, updateMany } };
}

function makeFetchMock() {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return { fetchImpl, requests };
}

function notifyInput(overrides: Record<string, unknown> = {}) {
  return {
    userId: "user-1",
    type: "VERIFICATION_VERDICT" as NotificationType,
    title: "Tree verified",
    body: "Your tree passed verification.",
    subroute: "/app/trees/tree-1",
    dedupeKey: "verification:tree-1",
    ...overrides,
  };
}

describe("notification core", () => {
  it("persists Layer 1 and makes 0 Pi requests when the flag is OFF", async () => {
    const { db, notifications } = createFakeDb();
    const { fetchImpl, requests } = makeFetchMock();
    const piCenter = createPiNotificationCenterAdapter({
      enabled: false,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });

    const result = await core.notify(notifyInput());

    expect(result.created).toBe(true);
    expect(result.piResult).toBeNull();
    expect(notifications.size).toBe(1);
    expect(result.notification.piDeliveredAt).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it("persists Layer 1 and makes 0 Pi requests when user preference is false", async () => {
    const { db, notifications } = createFakeDb({
      user: {
        id: "user-1",
        uid: "uid-1",
        username: "alice",
        piNotificationsEnabled: false,
      },
    });
    const { fetchImpl, requests } = makeFetchMock();
    const piCenter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });

    const result = await core.notify(notifyInput());

    expect(result.created).toBe(true);
    expect(result.piResult).toBeNull();
    expect(notifications.size).toBe(1);
    expect(result.notification.piDeliveredAt).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it("persists Layer 1, checks 24h quota, sends Layer 2, and marks piDeliveredAt", async () => {
    const { db, notifications, mocks } = createFakeDb({
      user: {
        id: "user-1",
        uid: "uid-1",
        username: "alice",
        piNotificationsEnabled: true,
      },
    });
    const { fetchImpl, requests } = makeFetchMock();
    const piCenter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });

    const result = await core.notify(notifyInput());

    expect(result.created).toBe(true);
    expect(notifications.size).toBe(1);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(
      "https://api.minepi.com/v2/in_app_notifications/notify",
    );
    const body = JSON.parse(String(requests[0]?.init?.body)) as {
      notifications: Array<{
        title: string;
        body: string;
        user_uid: string;
        subroute: string;
      }>;
    };
    expect(body.notifications).toEqual([
      {
        title: "Tree verified",
        body: "Your tree passed verification.",
        user_uid: "uid-1",
        subroute: "/app/trees/tree-1",
      },
    ]);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ["user-1"] },
          piDeliveredAt: {
            gte: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
          },
        }),
      }),
    );
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: [result.notification.id] },
        piDeliveredAt: null,
      },
      data: { piDeliveredAt: NOW },
    });
    expect(result.notification.piDeliveredAt).toEqual(NOW);
    expect(notifications.get(result.notification.id)?.piDeliveredAt).toEqual(
      NOW,
    );
    expect(result.piResult?.sentNotificationIds).toEqual([
      result.notification.id,
    ]);
  });

  it("is idempotent on duplicate dedupeKey and does not double-send", async () => {
    const { db, notifications } = createFakeDb({
      user: {
        id: "user-1",
        uid: "uid-1",
        username: "alice",
        piNotificationsEnabled: true,
      },
    });
    const { fetchImpl, requests } = makeFetchMock();
    const piCenter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });

    const first = await core.notify(notifyInput());
    const second = await core.notify(notifyInput());

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.notification.id).toBe(first.notification.id);
    expect(second.piResult).toBeNull();
    expect(notifications.size).toBe(1);
    expect(requests).toHaveLength(1);
  });

  it("does not fail Layer 1 when Layer 2 returns 403", async () => {
    const { db, notifications } = createFakeDb({
      user: {
        id: "user-1",
        uid: "uid-1",
        username: "alice",
        piNotificationsEnabled: true,
      },
    });
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }),
    );
    const piCenter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const result = await core.notify(notifyInput());

      expect(result.created).toBe(true);
      expect(result.piResult?.forbidden).toBe(true);
      expect(result.notification.piDeliveredAt).toBeNull();
      expect(notifications.size).toBe(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("notifyMany persists batch and dispatches only opted-in users", async () => {
    const userOne = {
      id: "user-1",
      uid: "uid-1",
      username: "alice",
      piNotificationsEnabled: true,
    };
    const { db, notifications } = createFakeDb({ user: userOne });
    const { fetchImpl, requests } = makeFetchMock();
    const piCenter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com",
      fetchImpl,
    });
    const core = createNotificationCore({
      db,
      piCenter,
      now: () => NOW,
    });

    const result = await core.notifyMany([
      notifyInput({ dedupeKey: "batch-1" }),
      notifyInput({ dedupeKey: "batch-2", title: "Second" }),
    ]);

    expect(result.created).toBe(2);
    expect(notifications.size).toBe(2);
    expect(requests).toHaveLength(1);
    const body = JSON.parse(String(requests[0]?.init?.body)) as {
      notifications: unknown[];
    };
    expect(body.notifications).toHaveLength(2);
    expect(result.deliveredIds).toHaveLength(2);
  });
});
