import { describe, expect, it, vi } from "vitest";

import type { NotificationDb } from "@/lib/notifications/store";
import {
  countPiDeliveredLast24h,
  createNotification,
  createNotificationsBatch,
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markPiDelivered,
  updatePiNotificationsPreference,
} from "@/lib/notifications/store";

const NOW = new Date("2027-01-01T12:00:00.000Z");

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "notification-1",
    userId: "user-1",
    type: "VERIFICATION_VERDICT",
    dedupeKey: "verification:tree-1",
    title: "Tree verified",
    body: "Your tree passed verification.",
    subroute: "/app/trees/tree-1",
    readAt: null,
    metadata: null,
    piDeliveredAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

function p2002(): Error & { code: string } {
  const error = new Error("Unique constraint failed") as Error & { code: string };
  error.code = "P2002";
  return error;
}

describe("notification store", () => {
  it("creates a notification and validates the subroute", async () => {
    const create = vi.fn(async () => makeRow());
    const db = { notification: { create } } as unknown as NotificationDb;

    const result = await createNotification(db, {
      userId: "user-1",
      type: "VERIFICATION_VERDICT",
      title: "Tree verified",
      body: "Your tree passed verification.",
      subroute: "/app/trees/tree-1",
      dedupeKey: "verification:tree-1",
    });

    expect(result.created).toBe(true);
    expect(result.id).toBe("notification-1");
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        dedupeKey: "verification:tree-1",
        subroute: "/app/trees/tree-1",
      }),
    });
    await expect(
      createNotification(db, {
        userId: "user-1",
        type: "VERIFICATION_VERDICT",
        title: "Tree verified",
        body: "Body",
        subroute: "app/trees/tree-1",
      }),
    ).rejects.toThrow();
  });

  it("returns the existing row when dedupeKey hits P2002", async () => {
    const existing = makeRow({ id: "existing-1" });
    const create = vi.fn(async () => {
      throw p2002();
    });
    const findUnique = vi.fn(async () => existing);
    const db = {
      notification: { create, findUnique },
    } as unknown as NotificationDb;

    const result = await createNotification(db, {
      userId: "user-1",
      type: "VERIFICATION_VERDICT",
      title: "Tree verified",
      body: "Body",
      subroute: "/app/trees/tree-1",
      dedupeKey: "verification:tree-1",
    });

    expect(result.created).toBe(false);
    expect(result.id).toBe("existing-1");
    expect(findUnique).toHaveBeenCalledWith({
      where: { dedupeKey: "verification:tree-1" },
    });
  });

  it("batch create skips duplicates and includes user uid + preference", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        ...makeRow({ id: "created-1", dedupeKey: "batch-1" }),
        user: { uid: "uid-1", piNotificationsEnabled: true },
      })
      .mockRejectedValueOnce(p2002());
    const db = { notification: { create } } as unknown as NotificationDb;

    const created = await createNotificationsBatch(db, [
      {
        userId: "user-1",
        type: "VERIFICATION_VERDICT",
        title: "First",
        body: "Body",
        subroute: "/app/trees/tree-1",
        dedupeKey: "batch-1",
      },
      {
        userId: "user-1",
        type: "VERIFICATION_VERDICT",
        title: "Duplicate",
        body: "Body",
        subroute: "/app/trees/tree-1",
        dedupeKey: "batch-2",
      },
    ]);

    expect(created).toHaveLength(1);
    expect(created[0]?.id).toBe("created-1");
    expect(created[0]?.user).toEqual({
      uid: "uid-1",
      piNotificationsEnabled: true,
    });
  });

  it("counts 24h delivered notifications per user", async () => {
    const findMany = vi.fn(async () => [
      { userId: "user-1" },
      { userId: "user-1" },
      { userId: "user-2" },
    ]);
    const db = { notification: { findMany } } as unknown as NotificationDb;

    const counts = await countPiDeliveredLast24h(
      db,
      ["user-1", "user-2", "user-3"],
      NOW,
    );

    expect(counts.get("user-1")).toBe(2);
    expect(counts.get("user-2")).toBe(1);
    expect(counts.get("user-3")).toBe(0);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        userId: { in: ["user-1", "user-2", "user-3"] },
        piDeliveredAt: {
          gte: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
        },
      },
      select: { userId: true },
    });
  });

  it("marks delivered notifications only when not already delivered", async () => {
    const updateMany = vi.fn(async () => ({ count: 2 }));
    const db = { notification: { updateMany } } as unknown as NotificationDb;

    const result = await markPiDelivered(db, ["n1", "n2"], NOW);

    expect(result).toEqual({ count: 2 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["n1", "n2"] }, piDeliveredAt: null },
      data: { piDeliveredAt: NOW },
    });
  });

  it("lists user notifications with unread filter and cursor pagination", async () => {
    const rows = [makeRow({ id: "n3" }), makeRow({ id: "n2" })];
    const findMany = vi.fn(async () => rows);
    const db = { notification: { findMany } } as unknown as NotificationDb;

    const result = await listUserNotifications(db, {
      userId: "user-1",
      filter: "unread",
      cursor: "n4",
      limit: 1,
    });

    expect(result.notifications.map((row) => row.id)).toEqual(["n3"]);
    expect(result.nextCursor).toBe("n3");
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", readAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 2,
      cursor: { id: "n4" },
      skip: 1,
    });
  });

  it("counts unread and marks single + all read strictly scoped to userId", async () => {
    const count = vi.fn(async () => 4);
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const db = {
      notification: { count, updateMany },
    } as unknown as NotificationDb;

    await expect(getUnreadNotificationCount(db, "user-1")).resolves.toBe(4);
    expect(count).toHaveBeenCalledWith({
      where: { userId: "user-1", readAt: null },
    });

    await markNotificationRead(db, "user-1", "n1", NOW);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "n1", userId: "user-1", readAt: null },
      data: { readAt: NOW },
    });

    await markAllNotificationsRead(db, "user-1", NOW);
    expect(updateMany).toHaveBeenLastCalledWith({
      where: { userId: "user-1", readAt: null },
      data: { readAt: NOW },
    });
  });

  it("updates the Pi notifications preference", async () => {
    const update = vi.fn(async () => ({
      id: "user-1",
      piNotificationsEnabled: true,
    }));
    const db = { user: { update } } as unknown as NotificationDb;

    const result = await updatePiNotificationsPreference(db, "user-1", true);

    expect(result).toEqual({ id: "user-1", piNotificationsEnabled: true });
    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { piNotificationsEnabled: true },
      select: { id: true, piNotificationsEnabled: true },
    });
  });
});
