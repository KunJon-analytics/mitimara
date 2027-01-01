import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getNotificationsPage: vi.fn(),
  caller: { id: "caller-1" },
}));

vi.mock("@/lib/auth", () => ({
  withCaller:
    (
      handler: (
        request: NextRequest,
        caller: { id: string },
      ) => Promise<Response>,
    ) =>
    (request: NextRequest) =>
      handler(request, mocks.caller),
}));

vi.mock("@/lib/queries", () => ({
  getNotificationsPage: mocks.getNotificationsPage,
}));

import { GET } from "../route";

describe("GET /api/me/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "caller-1";
    mocks.getNotificationsPage.mockResolvedValue({
      items: [],
      unreadCount: 0,
      nextCursor: null,
    });
  });

  it("defaults to all notifications with a limit of 20", async () => {
    const response = await GET(
      new Request("http://localhost/api/me/notifications") as unknown as NextRequest,
      undefined,
    );

    expect(mocks.getNotificationsPage).toHaveBeenCalledWith("caller-1", {
      filter: "all",
      cursor: undefined,
      limit: 20,
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      items: [],
      unreadCount: 0,
      nextCursor: null,
    });
  });

  it("passes unread filter, cursor, and capped limit through", async () => {
    mocks.getNotificationsPage.mockResolvedValue({
      items: [{ id: "notification-1" }],
      unreadCount: 1,
      nextCursor: "notification-1",
    });

    const response = await GET(
      new Request(
        "http://localhost/api/me/notifications?filter=unread&cursor=notification-2&limit=50",
      ) as unknown as NextRequest,
      undefined,
    );

    expect(mocks.getNotificationsPage).toHaveBeenCalledWith("caller-1", {
      filter: "unread",
      cursor: "notification-2",
      limit: 50,
    });
    await expect(response.json()).resolves.toEqual({
      items: [{ id: "notification-1" }],
      unreadCount: 1,
      nextCursor: "notification-1",
    });
  });

  it.each([
    "filter=archived",
    "limit=51",
    "limit=0",
    "limit=not-a-number",
    "cursor=",
  ])("rejects invalid query %s with a 400", async (query) => {
    const response = await GET(
      new Request(
        `http://localhost/api/me/notifications?${query}`,
      ) as unknown as NextRequest,
      undefined,
    );

    expect(response.status).toBe(400);
    expect(mocks.getNotificationsPage).not.toHaveBeenCalled();
  });
});
