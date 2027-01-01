import { describe, expect, it, vi } from "vitest";

import {
  buildPiNotificationUrl,
  createPiNotificationCenterAdapter,
  type PiNotificationInput,
} from "@/lib/notifications/pi-center";
import {
  PI_NOTIFICATION_MAX_BATCH,
  PI_NOTIFICATION_MAX_PER_USER_24H,
  chunkPiNotifications,
  validateNotificationSubroute,
} from "@/lib/notifications/validation";

const BASE_URL = "https://api.minepi.com";

function jsonResponse(body: unknown = {}, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeNotification(
  overrides: Partial<PiNotificationInput> = {},
): PiNotificationInput {
  return {
    id: "notification-1",
    title: "Tree verified",
    body: "Your tree passed verification.",
    userUid: "uid-1",
    subroute: "/app/trees/tree-1",
    ...overrides,
  };
}

function makeFetchMock(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response> = () =>
    jsonResponse(),
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return { fetchImpl, calls };
}

function parseBody(init?: RequestInit): {
  notifications: Array<{
    title: string;
    body: string;
    user_uid: string;
    subroute: string;
  }>;
} {
  return JSON.parse(String(init?.body)) as {
    notifications: Array<{
      title: string;
      body: string;
      user_uid: string;
      subroute: string;
    }>;
  };
}

describe("buildPiNotificationUrl", () => {
  const expected = "https://api.minepi.com/v2/in_app_notifications/notify";

  it.each([
    "https://api.minepi.com",
    "https://api.minepi.com/",
    "https://api.minepi.com/v2",
    "https://api.minepi.com/v2/",
  ])("normalizes %s without duplicating /v2", (baseUrl) => {
    const url = buildPiNotificationUrl(baseUrl);
    expect(url).toBe(expected);
    expect(url).not.toContain("/v2/v2");
  });
});

describe("validateNotificationSubroute", () => {
  it("accepts valid app subroutes up to 255 chars", () => {
    expect(validateNotificationSubroute("/app/trees/tree-1")).toBe(
      "/app/trees/tree-1",
    );
    const exactMax = `/${"a".repeat(254)}`;
    expect(validateNotificationSubroute(exactMax)).toBe(exactMax);
  });

  it.each([
    ["missing leading slash", "app/trees"],
    ["protocol-relative prefix", "//app/trees"],
    ["backslash protocol-relative", "/\\evil.com"],
    ["embedded backslash", "/app\\evil"],
    ["whitespace", "/app/my trees"],
    ["CRLF injection", "/app/trees\r\nX-Injected: 1"],
    ["newline", "/app/trees\nnext"],
    ["tab", "/app/\ttrees"],
    ["over 255 chars", `/${"a".repeat(255)}`],
    ["empty", ""],
  ])("rejects %s", (_label, subroute) => {
    expect(() => validateNotificationSubroute(subroute)).toThrow();
  });
});

describe("chunkPiNotifications", () => {
  it("chunks 300 items into 256 and 44", () => {
    const items = Array.from({ length: 300 }, (_, index) => index);
    const chunks = chunkPiNotifications(items);

    expect(PI_NOTIFICATION_MAX_BATCH).toBe(256);
    expect(chunks.map((chunk) => chunk.length)).toEqual([256, 44]);
  });

  it("returns an empty list for no items", () => {
    expect(chunkPiNotifications([])).toEqual([]);
  });
});

describe("createPiNotificationCenterAdapter", () => {
  it("does nothing and makes zero fetch calls when disabled", async () => {
    const { fetchImpl, calls } = makeFetchMock();
    const adapter = createPiNotificationCenterAdapter({
      enabled: false,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    const result = await adapter.send([makeNotification()]);

    expect(result).toEqual({
      sentNotificationIds: [],
      skippedRateLimited: [],
      failedCount: 0,
      requestsSent: 0,
    });
    expect(calls).toHaveLength(0);
  });

  it("chunks 300 valid notifications into exactly 2 requests (256 then 44)", async () => {
    const { fetchImpl, calls } = makeFetchMock();
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    const notifications = Array.from({ length: 300 }, (_, index) =>
      makeNotification({
        id: `notification-${index}`,
        userUid: `uid-${index}`,
      }),
    );

    const result = await adapter.send(notifications);

    expect(calls).toHaveLength(2);
    expect(parseBody(calls[0]?.init).notifications).toHaveLength(256);
    expect(parseBody(calls[1]?.init).notifications).toHaveLength(44);
    expect(result.requestsSent).toBe(2);
    expect(result.sentNotificationIds).toHaveLength(300);
    expect(result.skippedRateLimited).toEqual([]);
    expect(result.failedCount).toBe(0);

    const firstInit = calls[0]?.init;
    expect(calls[0]?.url).toBe(
      "https://api.minepi.com/v2/in_app_notifications/notify",
    );
    expect(firstInit?.method).toBe("POST");
    expect(firstInit?.redirect).toBe("error");
    const headers = firstInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Key test-key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(parseBody(firstInit).notifications[0]).toEqual({
      title: "Tree verified",
      body: "Your tree passed verification.",
      user_uid: "uid-0",
      subroute: "/app/trees/tree-1",
    });
  });

  it("skips a user already at 48 delivered notifications in 24h", async () => {
    const { fetchImpl, calls } = makeFetchMock();
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    const result = await adapter.send(
      [makeNotification({ id: "at-limit", userUid: "uid-a" })],
      {
        deliveredCounts24h: new Map([
          ["uid-a", PI_NOTIFICATION_MAX_PER_USER_24H],
        ]),
      },
    );

    expect(calls).toHaveLength(0);
    expect(result).toEqual({
      sentNotificationIds: [],
      skippedRateLimited: ["at-limit"],
      failedCount: 0,
      requestsSent: 0,
    });
  });

  it("sends 1 and skips the 2nd for a user at 47 delivered in 24h", async () => {
    const { fetchImpl, calls } = makeFetchMock();
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    const result = await adapter.send(
      [
        makeNotification({ id: "sent-1", userUid: "uid-b" }),
        makeNotification({ id: "skipped-2", userUid: "uid-b" }),
      ],
      {
        deliveredCounts24h: {
          "uid-b": PI_NOTIFICATION_MAX_PER_USER_24H - 1,
        },
      },
    );

    expect(calls).toHaveLength(1);
    expect(parseBody(calls[0]?.init).notifications).toHaveLength(1);
    expect(result.sentNotificationIds).toEqual(["sent-1"]);
    expect(result.skippedRateLimited).toEqual(["skipped-2"]);
    expect(result.requestsSent).toBe(1);
    expect(result.failedCount).toBe(0);
  });

  it.each([
    ["missing leading slash", "app/trees"],
    ["double slash prefix", "//app/trees"],
    ["backslash open redirect", "/\\evil.com"],
    ["embedded backslash", "/app\\evil"],
    ["whitespace", "/app/my trees"],
    ["over 255 chars", `/${"a".repeat(255)}`],
  ])(
    "rejects invalid subroute (%s) before sending any request",
    async (_label, subroute) => {
      const { fetchImpl, calls } = makeFetchMock();
      const adapter = createPiNotificationCenterAdapter({
        enabled: true,
        apiKey: "test-key",
        baseUrl: BASE_URL,
        fetchImpl,
      });

      await expect(
        adapter.send([
          makeNotification({ id: "valid", userUid: "uid-valid" }),
          makeNotification({ id: "invalid", userUid: "uid-invalid", subroute }),
        ]),
      ).rejects.toThrow();
      expect(calls).toHaveLength(0);
    },
  );

  it("handles HTTP 403 gracefully without throwing", async () => {
    const { fetchImpl, calls } = makeFetchMock(() =>
      jsonResponse({ error: "forbidden" }, 403),
    );
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const result = await adapter.send([makeNotification()]);

      expect(calls).toHaveLength(1);
      expect(result.forbidden).toBe(true);
      expect(result.sentNotificationIds).toEqual([]);
      expect(result.failedCount).toBe(1);
      expect(result.requestsSent).toBe(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("stops after a 403 instead of hammering later batches", async () => {
    const { fetchImpl, calls } = makeFetchMock(() =>
      jsonResponse({ error: "forbidden" }, 403),
    );
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const notifications = Array.from({ length: 300 }, (_, index) =>
        makeNotification({
          id: `notification-${index}`,
          userUid: `uid-${index}`,
        }),
      );
      const result = await adapter.send(notifications);

      expect(calls).toHaveLength(1);
      expect(result.forbidden).toBe(true);
      expect(result.requestsSent).toBe(1);
      expect(result.failedCount).toBe(256);
    } finally {
      warn.mockRestore();
    }
  });

  it("normalizes a /v2 base URL to a single /v2 request path", async () => {
    const { fetchImpl, calls } = makeFetchMock();
    const adapter = createPiNotificationCenterAdapter({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.minepi.com/v2/",
      fetchImpl,
    });

    await adapter.send([makeNotification()]);

    expect(calls[0]?.url).toBe(
      "https://api.minepi.com/v2/in_app_notifications/notify",
    );
  });
});
