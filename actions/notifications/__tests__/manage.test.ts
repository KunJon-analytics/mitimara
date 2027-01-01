import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  updatePiNotificationsPreference: vi.fn(),
  fakePrisma: { marker: "prisma-client" },
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.fakePrisma,
  prisma: mocks.fakePrisma,
}));

vi.mock("@/lib/notifications/store", () => ({
  markNotificationRead: mocks.markNotificationRead,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  updatePiNotificationsPreference: mocks.updatePiNotificationsPreference,
}));

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  setPiNotificationsEnabledAction,
} from "@/actions/notifications/manage";

function authenticateAs(id = "caller-1") {
  mocks.requireCaller.mockResolvedValue({
    ok: true,
    caller: { id, username: "alice", isAdmin: false },
  });
}

describe("notification management server actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authenticateAs();
  });

  describe("markNotificationReadAction", () => {
    it("rejects invalid input before authenticating", async () => {
      await expect(markNotificationReadAction(null)).resolves.toEqual({
        success: false,
        error: "Invalid params",
      });
      await expect(
        markNotificationReadAction({ accessToken: "token" }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      await expect(
        markNotificationReadAction({ notificationId: "" }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("accepts a notification id and still delegates auth to requireCaller", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        markNotificationReadAction({ notificationId: "notification-1" }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.requireCaller).toHaveBeenCalledWith(undefined);
      expect(mocks.markNotificationRead).not.toHaveBeenCalled();
    });

    it("returns the auth failure without mutating notifications", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        markNotificationReadAction({
          accessToken: "bad-token",
          notificationId: "notification-1",
        }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.markNotificationRead).not.toHaveBeenCalled();
    });

    it("scopes the update to the authenticated caller id", async () => {
      authenticateAs("caller-42");
      mocks.markNotificationRead.mockResolvedValue({ count: 1 });

      await expect(
        markNotificationReadAction({
          accessToken: "valid-token",
          notificationId: "notification-1",
        }),
      ).resolves.toEqual({ success: true, count: 1 });

      expect(mocks.requireCaller).toHaveBeenCalledWith("valid-token");
      expect(mocks.markNotificationRead).toHaveBeenCalledWith(
        mocks.fakePrisma,
        "caller-42",
        "notification-1",
      );
    });

    it("ignores client-supplied userId fields", async () => {
      mocks.markNotificationRead.mockResolvedValue({ count: 0 });

      await markNotificationReadAction({
        accessToken: "valid-token",
        notificationId: "notification-1",
        userId: "victim-1",
      });

      expect(mocks.markNotificationRead).toHaveBeenCalledWith(
        mocks.fakePrisma,
        "caller-1",
        "notification-1",
      );
    });
  });

  describe("markAllNotificationsReadAction", () => {
    it("rejects a malformed access token input", async () => {
      await expect(
        markAllNotificationsReadAction({ accessToken: 123 }),
      ).resolves.toEqual({
        success: false,
        error: "Invalid params",
      });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("supports a no-argument call while still requiring auth", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(markAllNotificationsReadAction()).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.requireCaller).toHaveBeenCalledWith(undefined);
      expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
    });

    it("returns auth failures without touching notifications", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        markAllNotificationsReadAction({ accessToken: "bad" }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.markAllNotificationsRead).not.toHaveBeenCalled();
    });

    it("marks only the authenticated caller's notifications read", async () => {
      authenticateAs("caller-7");
      mocks.markAllNotificationsRead.mockResolvedValue({ count: 3 });

      await expect(
        markAllNotificationsReadAction({ accessToken: "valid-token" }),
      ).resolves.toEqual({ success: true, count: 3 });

      expect(mocks.markAllNotificationsRead).toHaveBeenCalledWith(
        mocks.fakePrisma,
        "caller-7",
      );
    });
  });

  describe("setPiNotificationsEnabledAction", () => {
    it("requires a boolean enabled flag", async () => {
      await expect(
        setPiNotificationsEnabledAction({
          accessToken: "valid-token",
          enabled: "true",
        }),
      ).resolves.toEqual({ success: false, error: "Invalid params" });
      expect(mocks.requireCaller).not.toHaveBeenCalled();
    });

    it("returns auth failures without updating preferences", async () => {
      mocks.requireCaller.mockResolvedValue({
        ok: false,
        result: { success: false, error: "Unauthorized", status: 401 },
      });

      await expect(
        setPiNotificationsEnabledAction({
          accessToken: "bad",
          enabled: true,
        }),
      ).resolves.toEqual({
        success: false,
        error: "Unauthorized",
        status: 401,
      });
      expect(mocks.updatePiNotificationsPreference).not.toHaveBeenCalled();
    });

    it("updates only the authenticated caller's preference", async () => {
      authenticateAs("caller-9");
      mocks.updatePiNotificationsPreference.mockResolvedValue({
        id: "caller-9",
        piNotificationsEnabled: true,
      });

      await expect(
        setPiNotificationsEnabledAction({
          accessToken: "valid-token",
          enabled: true,
        }),
      ).resolves.toEqual({ success: true, enabled: true });

      expect(mocks.updatePiNotificationsPreference).toHaveBeenCalledWith(
        mocks.fakePrisma,
        "caller-9",
        true,
      );
    });
  });
});
