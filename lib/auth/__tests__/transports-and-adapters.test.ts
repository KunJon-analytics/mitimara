import { readFileSync } from "node:fs";

import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createActionAuth } from "@/lib/auth/action";
import {
  createInngestAuthEvents,
  createPiPlatformIdentity,
  createPrismaUserStore,
} from "@/lib/auth/adapters";
import {
  createCallerAuth,
  EMPTY_SESSION,
  type AdminCaller,
  type Caller,
  type PiIdentity,
  type StoredUser,
} from "@/lib/auth/core";
import {
  createHttpAuth,
  extractBearerToken,
} from "@/lib/auth/http";
import {
  createFakePiIdentity,
  createInMemoryUserStore,
  createRecordingAuthEvents,
} from "@/lib/auth/testing";

const IDENTITY: PiIdentity = { uid: "pi-uid-1", username: "alice" };
const BASE_URL = "https://api.minepi.com";

function storedUser(overrides: Partial<StoredUser> = {}): StoredUser {
  return {
    id: "user-1",
    uid: IDENTITY.uid,
    username: IDENTITY.username,
    isActive: true,
    points: 10,
    policingPoints: 0,
    ...overrides,
  };
}

function makeRequest(
  input: {
    url?: string;
    method?: string;
    header?: string;
    contentType?: string;
    body?: string;
  } = {},
): NextRequest {
  const headers = new Headers();
  if (input.header !== undefined) {
    headers.set("Authorization", input.header);
  }
  if (input.contentType !== undefined) {
    headers.set("Content-Type", input.contentType);
  }
  return new Request(input.url ?? "http://localhost/api/test", {
    method: input.method ?? "GET",
    headers,
    ...(input.body !== undefined ? { body: input.body } : {}),
  }) as unknown as NextRequest;
}

function sessionPost(payload: unknown): NextRequest {
  return makeRequest({
    method: "POST",
    url: "http://localhost/api/session",
    contentType: "application/json",
    body: JSON.stringify(payload),
  });
}

type SetupAuthOptions = {
  tokens?: Record<string, PiIdentity>;
  unavailableTokens?: string[];
  users?: StoredUser[];
  adminUsernames?: readonly string[];
  starterPoints?: number;
};

function setupAuth(options: SetupAuthOptions = {}) {
  const piIdentity = createFakePiIdentity(
    options.tokens ?? { "tok-1": IDENTITY },
    { unavailableTokens: options.unavailableTokens },
  );
  const userStore = createInMemoryUserStore(options.users);
  const events = createRecordingAuthEvents();
  const auth = createCallerAuth({
    piIdentity,
    userStore,
    events,
    adminUsernames: options.adminUsernames,
    starterPoints: options.starterPoints ?? 10,
  });
  return { auth, piIdentity, userStore, events };
}

function setupInactiveAuth() {
  const inactive = storedUser({
    uid: "pi-inactive",
    username: "old-name",
    isActive: false,
  });
  return {
    inactive,
    ...setupAuth({
      tokens: {
        "tok-inactive": { uid: inactive.uid, username: "new-name" },
      },
      users: [inactive],
    }),
  };
}

function setupAdminAuth() {
  const adminIdentity: PiIdentity = { uid: "pi-admin", username: "gshawn" };
  const adminUser = storedUser({
    id: "admin-1",
    uid: adminIdentity.uid,
    username: "gshawn",
  });
  return setupAuth({
    tokens: { "tok-admin": adminIdentity },
    users: [adminUser],
  });
}

function assertActionFailure(
  result:
    | { readonly ok: true; readonly caller: Caller }
    | {
        readonly ok: false;
        readonly result: { readonly success: false; readonly error: string };
      },
): void {
  if (result.ok) {
    throw new Error("expected action auth failure");
  }
  expect(result.result.success).toBe(false);
  expect(result.result.error.length).toBeGreaterThan(0);
}

function describeLoggedValue(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function loggedConsoleText(calls: readonly (readonly unknown[])[]): string {
  return calls.flat().map(describeLoggedValue).join(" ");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("extractBearerToken", () => {
  it("accepts Authorization: Bearer tok123", () => {
    expect(
      extractBearerToken(makeRequest({ header: "Bearer tok123" })),
    ).toBe("tok123");
  });

  it("accepts a lowercase bearer scheme", () => {
    expect(
      extractBearerToken(makeRequest({ header: "bearer tok123" })),
    ).toBe("tok123");
  });

  it("prefers the header token over a query-string token", () => {
    expect(
      extractBearerToken(
        makeRequest({
          header: "Bearer tok123",
          url: "http://localhost/api/test?token=other",
        }),
      ),
    ).toBe("tok123");
  });

  it.each([
    ["missing header", () => makeRequest()],
    ["Basic scheme", () => makeRequest({ header: "Basic tok123" })],
    ["blank bearer token", () => makeRequest({ header: "Bearer " })],
    [
      "bearer token containing whitespace",
      () => makeRequest({ header: "Bearer a b" }),
    ],
    [
      "query-string token",
      () => makeRequest({ url: "http://localhost/api/test?token=tok123" }),
    ],
  ])("returns null for %s", (_label, buildRequest) => {
    expect(extractBearerToken(buildRequest())).toBeNull();
  });
});

type NextRouteHandlerConfig<Ctx> = {
  GET?: (
    request: NextRequest,
    context: Ctx,
  ) => Promise<Response | void> | Response | void;
};

describe("withCaller", () => {
  it("returns 401 for unauthenticated requests without invoking the handler", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async (_request: NextRequest, caller: Caller) =>
      Response.json({ id: caller.id }),
    );
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ url: "http://localhost/api/test?token=tok-1" }),
      undefined,
    );

    expect(response.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns 403 for an inactive User", async () => {
    const { auth } = setupInactiveAuth();
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-inactive" }),
      undefined,
    );

    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin when requireAdmin is true", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);
    const adminHandler = vi.fn(
      async (_request: NextRequest, caller: AdminCaller) =>
        Response.json({ id: caller.id }),
    );
    const wrapped = withCaller(adminHandler, { requireAdmin: true });

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-1" }),
      undefined,
    );

    expect(response.status).toBe(403);
    expect(adminHandler).not.toHaveBeenCalled();
  });

  it("passes an AdminCaller to the handler when requireAdmin is true", async () => {
    const { auth } = setupAdminAuth();
    const { withCaller } = createHttpAuth(auth);
    let seenCaller: AdminCaller | undefined;
    const wrapped = withCaller(
      async (_request, caller) => {
        seenCaller = caller;
        return Response.json({ id: caller.id });
      },
      { requireAdmin: true },
    );

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-admin" }),
      undefined,
    );

    expect(response.status).toBe(200);
    expect(seenCaller).toMatchObject({ id: "admin-1", isAdmin: true });
  });

  it("returns 503 when Pi Platform is unavailable", async () => {
    const { auth } = setupAuth({
      users: [storedUser()],
      unavailableTokens: ["tok-outage"],
    });
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-outage" }),
      undefined,
    );

    expect(response.status).toBe(503);
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns 500 when the handler throws and logs the error without the token", async () => {
    const failure = new Error("handler exploded");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { auth } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);
    const wrapped = withCaller(async () => {
      throw failure;
    });

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-1" }),
      undefined,
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Internal server error",
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[auth/http] Unexpected error while handling request",
      failure,
    );
    const logged = loggedConsoleText(consoleError.mock.calls);
    expect(logged).toContain("handler exploded");
    expect(logged).not.toContain("tok-1");
  });

  it("returns 500 when the user store throws and logs the error without the token", async () => {
    const failure = new Error("store offline");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { auth, userStore } = setupAuth({ users: [storedUser()] });
    vi.spyOn(userStore, "findByUid").mockRejectedValueOnce(failure);
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-1" }),
      undefined,
    );

    expect(response.status).toBe(500);
    expect(handler).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      "[auth/http] Unexpected error while handling request",
      failure,
    );
    const logged = loggedConsoleText(consoleError.mock.calls);
    expect(logged).toContain("store offline");
    expect(logged).not.toContain("tok-1");
  });

  it("forwards route context params to the handler", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);
    const wrapped = withCaller<{ params: Promise<{ treeId: string }> }>(
      async (_request, caller, context) => {
        const { treeId } = await context.params;
        return Response.json({ treeId, uid: caller.uid });
      },
    );
    const context = { params: Promise.resolve({ treeId: "t1" }) };

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-1" }),
      context,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      treeId: "t1",
      uid: IDENTITY.uid,
    });
  });

  it("produces static and dynamic handlers assignable to Next route configs", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);

    const staticHandler = withCaller(async (_request, caller) =>
      Response.json({ uid: caller.uid }),
    );
    const staticConfig: NextRouteHandlerConfig<{
      params: Promise<Record<string, never>>;
    }> = { GET: staticHandler };

    const dynamicHandler = withCaller<{
      params: Promise<{ treeId: string }>;
    }>(async (_request, caller, context) => {
      const { treeId } = await context.params;
      return Response.json({ uid: caller.uid, treeId });
    });
    const dynamicConfig: NextRouteHandlerConfig<{
      params: Promise<{ treeId: string }>;
    }> = { GET: dynamicHandler };

    const staticResponse = await staticConfig.GET!(
      makeRequest({ header: "Bearer tok-1" }),
      { params: Promise.resolve({}) },
    );
    if (!(staticResponse instanceof Response)) {
      throw new Error("expected a static route response");
    }
    expect(staticResponse.status).toBe(200);

    const dynamicResponse = await dynamicConfig.GET!(
      makeRequest({ header: "Bearer tok-1" }),
      { params: Promise.resolve({ treeId: "t1" }) },
    );
    if (!(dynamicResponse instanceof Response)) {
      throw new Error("expected a dynamic route response");
    }
    expect(dynamicResponse.status).toBe(200);
  });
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

  it("returns 200 EMPTY_SESSION for an invalid token", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-invalid" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(EMPTY_SESSION);
  });

  it("returns 200 EMPTY_SESSION for an inactive User", async () => {
    const { auth } = setupInactiveAuth();
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-inactive" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(EMPTY_SESSION);
  });

  it("returns 200 Session with isAdmin for an active User", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-1" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "user-1",
      username: "alice",
      isLoggedIn: true,
      isAdmin: false,
    });
  });

  it("returns 200 Session with isAdmin true for an admin User", async () => {
    const { auth } = setupAdminAuth();
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-admin" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "admin-1",
      username: "gshawn",
      isLoggedIn: true,
      isAdmin: true,
    });
  });

  it("returns 503 when Pi Platform is unavailable", async () => {
    const { auth } = setupAuth({
      users: [storedUser()],
      unavailableTokens: ["tok-outage"],
    });
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-outage" }),
    );

    expect(response.status).toBe(503);
  });

  it("returns 500 when the user store throws and logs the error without the token", async () => {
    const failure = new Error("store offline");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { auth, userStore } = setupAuth({ users: [storedUser()] });
    vi.spyOn(userStore, "findByUid").mockRejectedValueOnce(failure);
    const handlers = createHttpAuth(auth).createSessionHandlers();

    const response = await handlers.GET(
      makeRequest({ header: "Bearer tok-1" }),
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
    expect(logged).not.toContain("tok-1");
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
    };
    expect(session.username).toBe("mallory");
    expect(session.isLoggedIn).toBe(true);
    expect(session.isAdmin).toBe(false);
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

  it("calls afterLogin on success and returns the 200 Session", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const afterLogin = vi.fn();
    const handlers = createHttpAuth(auth).createSessionHandlers({
      afterLogin,
    });

    const response = await handlers.POST(
      sessionPost({ accessToken: "tok-1", referral: "bob" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "user-1",
      username: "alice",
      isLoggedIn: true,
      isAdmin: false,
    });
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

describe("requireCaller", () => {
  it("returns ok with the caller for a valid token", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const { requireCaller } = createActionAuth(auth);

    await expect(requireCaller("tok-1")).resolves.toEqual({
      ok: true,
      caller: {
        id: "user-1",
        uid: IDENTITY.uid,
        username: "alice",
        points: 10,
        policingPoints: 0,
        isAdmin: false,
      },
    });
  });

  it("returns an AdminCaller when requireAdmin is true for an admin", async () => {
    const { auth } = setupAdminAuth();
    const { requireCaller } = createActionAuth(auth);

    await expect(
      requireCaller("tok-admin", { requireAdmin: true }),
    ).resolves.toEqual({
      ok: true,
      caller: {
        id: "admin-1",
        uid: "pi-admin",
        username: "gshawn",
        points: 10,
        policingPoints: 0,
        isAdmin: true,
      },
    });
  });

  it("returns a failure result for unauthenticated callers without calling Pi", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(await requireCaller(null));
    assertActionFailure(await requireCaller("tok-unknown"));
    expect(piIdentity.calls).toEqual(["tok-unknown"]);
  });

  it("returns a failure result for an inactive User", async () => {
    const { auth } = setupInactiveAuth();
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(await requireCaller("tok-inactive"));
  });

  it("returns a failure result for forbidden admin access", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(
      await requireCaller("tok-1", { requireAdmin: true }),
    );
  });

  it("returns a failure result when Pi Platform is unavailable", async () => {
    const { auth } = setupAuth({
      users: [storedUser()],
      unavailableTokens: ["tok-outage"],
    });
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(await requireCaller("tok-outage"));
  });

  it("returns a failure result instead of throwing when the user store throws and logs the error without the token", async () => {
    const failure = new Error("store offline");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const { auth, userStore } = setupAuth({ users: [storedUser()] });
    vi.spyOn(userStore, "findByUid").mockRejectedValueOnce(failure);
    const { requireCaller } = createActionAuth(auth);

    const result = await requireCaller("tok-1");

    assertActionFailure(result);
    if (result.ok) throw new Error("expected failure");
    expect(result.result).toEqual({
      success: false,
      error: "Internal server error",
    });
    expect(consoleError).toHaveBeenCalledWith(
      "[auth/action] Unexpected error while verifying caller",
      failure,
    );
    const logged = loggedConsoleText(consoleError.mock.calls);
    expect(logged).toContain("store offline");
    expect(logged).not.toContain("tok-1");
  });
});

describe("createPiPlatformIdentity", () => {
  it("calls /me with the bearer token and no Key header, mapping 200 to the identity", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ uid: "pi-uid-1", username: "alice" }),
    );
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-secret")).resolves.toEqual({
      ok: true,
      identity: { uid: "pi-uid-1", username: "alice" },
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.minepi.com/me");
    expect(init?.method ?? "GET").toBe("GET");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer tok-secret");
    expect(headers.get("key")).toBeNull();
  });

  it.each([401, 403])("maps %i to invalid", async (status) => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ error: "nope" }, { status }),
    );
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-invalid")).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it.each([
    ["missing uid and username", {}],
    ["missing username", { uid: "pi-uid-1" }],
    ["missing uid", { username: "alice" }],
    ["empty uid", { uid: "", username: "alice" }],
    ["empty username", { uid: "pi-uid-1", username: "" }],
    ["non-string fields", { uid: 123, username: "alice" }],
  ] as const)("maps 200 with %s to invalid", async (_label, payload) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(payload));
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-shape")).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it.each([500, 429])("maps %i to unavailable", async (status) => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("unavailable", { status }),
    );
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-error")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("maps invalid JSON on 200 to unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response("not-json", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-json")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("maps a rejected fetch to unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network failure");
    });
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await expect(piIdentity.verify("tok-network")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("aborts after timeoutMs and maps the timeout to unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          reject(new Error("expected an abort signal"));
          return;
        }
        if (signal.aborted) {
          reject(
            new DOMException("The operation was aborted.", "AbortError"),
          );
          return;
        }
        signal.addEventListener(
          "abort",
          () =>
            reject(
              new DOMException("The operation was aborted.", "AbortError"),
            ),
          { once: true },
        );
      });
    });
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 10,
    });

    await expect(piIdentity.verify("tok-slow")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("maps a hung fetch to unavailable after timeoutMs even if it ignores the abort signal", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => new Promise<Response>(() => {}));
    const piIdentity = createPiPlatformIdentity({
      baseUrl: BASE_URL,
      fetchImpl,
      timeoutMs: 10,
    });

    await expect(piIdentity.verify("tok-hung")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("createPrismaUserStore", () => {
  function setupStore() {
    const findUnique = vi.fn();
    const create = vi.fn();
    const update = vi.fn();
    const store = createPrismaUserStore({
      findUnique,
      create,
      update,
    } as unknown as Parameters<typeof createPrismaUserStore>[0]);
    return { store, findUnique, create, update };
  }

  it("finds a User unknown by uid and maps found records to StoredUser", async () => {
    const { store, findUnique } = setupStore();
    findUnique.mockResolvedValueOnce(null);

    await expect(store.findByUid("missing-uid")).resolves.toBeNull();
    expect(findUnique).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { uid: "missing-uid" } }),
    );

    findUnique.mockResolvedValueOnce({
      id: "user-1",
      uid: "pi-uid-1",
      username: "alice",
      isActive: true,
      points: 12.5,
      policingPoints: 2,
      accessToken: "tok-stored",
    });

    await expect(store.findByUid("pi-uid-1")).resolves.toEqual({
      id: "user-1",
      uid: "pi-uid-1",
      username: "alice",
      isActive: true,
      points: 12.5,
      policingPoints: 2,
    });
    expect(findUnique).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { uid: "pi-uid-1" } }),
    );
  });

  it("creates a User and returns the created status with the mapped StoredUser", async () => {
    const { store, create } = setupStore();
    create.mockResolvedValueOnce({
      id: "user-1",
      uid: "pi-uid-1",
      username: "alice",
      isActive: true,
      points: 10,
      policingPoints: 0,
    });

    await expect(
      store.create({
        uid: "pi-uid-1",
        username: "alice",
        accessToken: "tok-1",
        referrer: "bob",
        points: 10,
      }),
    ).resolves.toEqual({
      status: "created",
      user: {
        id: "user-1",
        uid: "pi-uid-1",
        username: "alice",
        isActive: true,
        points: 10,
        policingPoints: 0,
      },
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          uid: "pi-uid-1",
          username: "alice",
          accessToken: "tok-1",
          referrer: "bob",
          points: 10,
        },
      }),
    );
  });

  it("maps a P2002 unique conflict on create to conflict status", async () => {
    const { store, create } = setupStore();
    create.mockRejectedValueOnce({ code: "P2002" });

    await expect(
      store.create({
        uid: "pi-uid-1",
        username: "alice",
        accessToken: "tok-1",
        points: 10,
      }),
    ).resolves.toEqual({ status: "conflict" });
  });

  it("rethrows non-P2002 errors on create", async () => {
    const { store, create } = setupStore();
    const error = new Error("database offline");
    create.mockRejectedValueOnce(error);

    await expect(
      store.create({
        uid: "pi-uid-1",
        username: "alice",
        accessToken: "tok-1",
        points: 10,
      }),
    ).rejects.toBe(error);

    const notFound = Object.assign(new Error("not found"), {
      code: "P2025",
    });
    create.mockRejectedValueOnce(notFound);

    await expect(
      store.create({
        uid: "pi-uid-1",
        username: "alice",
        accessToken: "tok-1",
        points: 10,
      }),
    ).rejects.toBe(notFound);
  });

  it("updates username and accessToken on sign-in and returns the mapped User", async () => {
    const { store, update } = setupStore();
    update.mockResolvedValueOnce({
      id: "user-1",
      uid: "pi-uid-1",
      username: "new-name",
      isActive: true,
      points: 10,
      policingPoints: 1,
    });

    await expect(
      store.updateOnSignIn("pi-uid-1", {
        username: "new-name",
        accessToken: "tok-2",
      }),
    ).resolves.toEqual({
      id: "user-1",
      uid: "pi-uid-1",
      username: "new-name",
      isActive: true,
      points: 10,
      policingPoints: 1,
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { uid: "pi-uid-1" },
        data: { username: "new-name", accessToken: "tok-2" },
      }),
    );
  });
});

describe("createInngestAuthEvents", () => {
  it("sends auth/user.created with the created user id", async () => {
    const send = vi.fn<
      (event: {
        name: "auth/user.created";
        data: { userId: string };
      }) => Promise<unknown>
    >(async () => undefined);
    const events = createInngestAuthEvents({ send });

    await events.userCreated({ userId: "user-1" });

    expect(send).toHaveBeenCalledWith({
      name: "auth/user.created",
      data: { userId: "user-1" },
    });
  });

  it("propagates sender failures so core can report them", async () => {
    const error = new Error("inngest unavailable");
    const send = vi.fn(async (): Promise<unknown> => {
      throw error;
    });
    const events = createInngestAuthEvents({ send });

    await expect(events.userCreated({ userId: "user-1" })).rejects.toBe(error);
  });
});

describe("zero-env transport modules", () => {
  it.each(["http.ts", "action.ts", "adapters.ts"])(
    "%s imports no runtime env, site, prisma, or inngest modules",
    (file) => {
      const source = readFileSync(
        new URL(`../${file}`, import.meta.url),
        "utf8",
      );
      const forbiddenRuntimeImports = source
        .split(/\r?\n/)
        .filter(
          (line) =>
            /^import\s/.test(line) &&
            /@\/(env\.mjs|config\/site|lib\/prisma|inngest\/client)/.test(
              line,
            ) &&
            !/^import\s+type\b/.test(line),
        );

      expect(forbiddenRuntimeImports).toEqual([]);
    },
  );
});
