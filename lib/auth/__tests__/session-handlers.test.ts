import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY_SESSION, type PiIdentity } from "@/lib/auth/core";
import { createHttpAuth } from "@/lib/auth/http";
import {
  loggedConsoleText,
  makeRequest,
  sessionPost,
  setupAdminAuth,
  setupAuth,
  setupInactiveAuth,
  storedUser,
} from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createSessionHandlers GET", () => {
  it("returns 200 EMPTY_SESSION without calling Pi when the header is missing, ignoring ?token=", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ url: "http://localhost/api/session?token=tok-1" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(EMPTY_SESSION);
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns 200 EMPTY_SESSION for an invalid or raw Pi token without calling Pi", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    for (const token of ["tok-invalid", "tok-1"]) {
      const response = await handlers.GET(
        makeRequest({ header: `Bearer ${token}` }),
      );
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(EMPTY_SESSION);
    }
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns 200 EMPTY_SESSION for an inactive User", async () => {
    const { auth, inactive, issueSessionToken } = setupInactiveAuth();
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({
        header: `Bearer ${issueSessionToken(inactive).token}`,
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(EMPTY_SESSION);
  });

  it("returns 200 Session with isAdmin for an active User without calling Pi", async () => {
    const user = storedUser();
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [user],
      unavailableTokens: ["tok-1"],
    });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: `Bearer ${issueSessionToken(user).token}` }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "user-1",
      username: "alice",
      isLoggedIn: true,
      isAdmin: false,
    });
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns 200 Session with isAdmin true for an admin User", async () => {
    const { auth, adminUser, issueSessionToken } = setupAdminAuth();
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({
        header: `Bearer ${issueSessionToken(adminUser).token}`,
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "admin-1",
      username: "gshawn",
      isLoggedIn: true,
      isAdmin: true,
    });
  });

  it("returns 500 when the user store throws and logs the error without the token", async () => {
    const failure = new Error("store offline");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const user = storedUser();
    const { auth, userStore, issueSessionToken } = setupAuth({
      users: [user],
    });
    const token = issueSessionToken(user).token;
    vi.spyOn(userStore, "findByUid").mockRejectedValueOnce(failure);
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: `Bearer ${token}` }),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Internal server error",
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[auth/http] Unexpected error while loading session",
      failure,
    );
    const logged = loggedConsoleText(consoleError.mock.calls);
    expect(logged).toContain("store offline");
    expect(logged).not.toContain(token);
  });
});

describe("createSessionHandlers POST", () => {
  it("returns 400 for invalid JSON", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      makeRequest({
        method: "POST",
        url: "http://localhost/api/session",
        contentType: "application/json",
        body: "{not json",
      }),
    );

    expect(response.status).toBe(400);
    expect(piIdentity.calls).toHaveLength(0);
    expect(afterLogin).not.toHaveBeenCalled();
  });

  it.each([
    ["null", "null"],
    ["array", "[]"],
    ["string", '"hello"'],
    ["number", "42"],
  ])("returns 400 for a non-object body (%s)", async (_label, body) => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.POST(
      makeRequest({
        method: "POST",
        url: "http://localhost/api/session",
        contentType: "application/json",
        body,
      }),
    );

    expect(response.status).toBe(400);
    expect(piIdentity.calls).toHaveLength(0);
  });

  it.each([
    ["missing accessToken", {}],
    ["empty accessToken", { accessToken: "" }],
    ["blank accessToken", { accessToken: "   " }],
    ["non-string accessToken", { accessToken: 123 }],
  ])("returns 400 for %s", async (_label, body) => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.POST(sessionPost(body));

    expect(response.status).toBe(400);
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("ignores a spoofed body.user and signs in the Pi-verified identity", async () => {
    const attackerIdentity: PiIdentity = {
      uid: "attacker-uid",
      username: "mallory",
    };
    const { auth, piIdentity, userStore } = setupAuth({
      tokens: { "tok-attacker": attackerIdentity },
      users: [],
      starterPoints: 10,
    });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.POST(
      sessionPost({
        accessToken: "tok-attacker",
        user: { uid: "admin-uid", username: "gshawn" },
      }),
    );

    expect(response.status).toBe(200);
    const session = (await response.json()) as {
      id: string;
      username: string;
      isLoggedIn: boolean;
      isAdmin: boolean;
      sessionToken: string;
      expiresAt: number;
    };
    expect(session.username).toBe("mallory");
    expect(session.isLoggedIn).toBe(true);
    expect(session.isAdmin).toBe(false);
    expect(session.sessionToken).toMatch(/^mm1\./);
    expect(typeof session.expiresAt).toBe("number");
    expect(piIdentity.calls).toEqual(["tok-attacker"]);

    const users = userStore.getAll();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: session.id,
      uid: "attacker-uid",
      username: "mallory",
      isActive: true,
      points: 10,
    });
    expect(
      users.some(
        (user) => user.uid === "admin-uid" || user.username === "gshawn",
      ),
    ).toBe(false);
  });

  it("returns 401 for an invalid token without calling afterLogin", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-invalid" }),
    );

    expect(response.status).toBe(401);
    expect(afterLogin).not.toHaveBeenCalled();
  });

  it("returns 403 for an inactive User without writing or calling afterLogin", async () => {
    const { auth, inactive, userStore, events } = setupInactiveAuth();
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-inactive" }),
    );

    expect(response.status).toBe(403);
    expect(afterLogin).not.toHaveBeenCalled();
    expect(userStore.getAll()).toEqual([inactive]);
    expect(events.createdUserIds).toHaveLength(0);
  });

  it("returns 503 when Pi Platform is unavailable", async () => {
    const { auth } = setupAuth({
      users: [storedUser()],
      unavailableTokens: ["tok-outage"],
    });
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-outage" }),
    );

    expect(response.status).toBe(503);
    expect(afterLogin).not.toHaveBeenCalled();
  });

  it("calls afterLogin on success and returns the 200 Session with a sessionToken", async () => {
    const nowSec = 1_700_000_000;
    const { auth } = setupAuth({
      users: [storedUser()],
      now: () => nowSec,
    });
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-1", referral: "bob" }),
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as Record<string, unknown>;
    expect(payload).toMatchObject({
      id: "user-1",
      username: "alice",
      isLoggedIn: true,
      isAdmin: false,
      expiresAt: (nowSec + 60 * 60 * 24 * 7) * 1000,
    });
    expect(typeof payload.sessionToken).toBe("string");
    expect(payload.sessionToken).toMatch(/^mm1\./);
    expect(afterLogin).toHaveBeenCalledTimes(1);
  });

  it("returns 500 when the user store throws during sign-in and logs the error without the token", async () => {
    const failure = new Error("store offline");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { auth, userStore } = setupAuth({ users: [storedUser()] });
    vi.spyOn(userStore, "findByUid").mockRejectedValueOnce(failure);
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-1" }),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Internal server error",
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[auth/http] Unexpected error while signing in",
      failure,
    );
    const logged = loggedConsoleText(consoleError.mock.calls);
    expect(logged).toContain("store offline");
    expect(logged).not.toContain("tok-1");
  });

  const afterLoginFailure = new Error("afterLogin failed");
  const throwingAfterLoginCallbacks: Array<
    [string, () => void | Promise<void>]
  > = [
    [
      "synchronously",
      () => {
        throw afterLoginFailure;
      },
    ],
    [
      "asynchronously",
      async () => {
        throw afterLoginFailure;
      },
    ],
  ];

  it.each(throwingAfterLoginCallbacks)(
    "still returns 200 Session when afterLogin throws %s and logs the error without the token",
    async (_label, afterLogin) => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const { auth } = setupAuth({ users: [storedUser()] });
      const handlers = createHttpAuth(auth).createSessionHandlers({
        afterLogin,
      });

      const response = await handlers.POST(
        sessionPost({ accessToken: "tok-1" }),
      );

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        id: "user-1",
        username: "alice",
        isLoggedIn: true,
        isAdmin: false,
      });
      expect(consoleError).toHaveBeenCalledWith(
        "[auth/http] afterLogin callback failed",
        afterLoginFailure,
      );
      const logged = loggedConsoleText(consoleError.mock.calls);
      expect(logged).toContain("afterLogin failed");
      expect(logged).not.toContain("tok-1");
    },
  );
});
