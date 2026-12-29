import type { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type AdminCaller, type Caller } from "@/lib/auth/core";
import { createHttpAuth, extractBearerToken } from "@/lib/auth/http";
import {
  IDENTITY,
  loggedConsoleText,
  makeRequest,
  setupAdminAuth,
  setupAuth,
  setupInactiveAuth,
  storedUser,
} from "./fixtures";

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

  it("returns 401 for a raw Pi access token without calling Pi", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ header: "Bearer tok-1" }),
      undefined,
    );

    expect(response.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns 403 for an inactive User", async () => {
    const { auth, inactive, issueSessionToken } = setupInactiveAuth();
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({
        header: `Bearer ${issueSessionToken(inactive).token}`,
      }),
      undefined,
    );

    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin when requireAdmin is true", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });
    const { withCaller } = createHttpAuth(auth);
    const adminHandler = vi.fn(
      async (_request: NextRequest, caller: AdminCaller) =>
        Response.json({ id: caller.id }),
    );
    const wrapped = withCaller(adminHandler, { requireAdmin: true });

    const response = await wrapped(
      makeRequest({
        header: `Bearer ${issueSessionToken(user).token}`,
      }),
      undefined,
    );

    expect(response.status).toBe(403);
    expect(adminHandler).not.toHaveBeenCalled();
  });

  it("passes an AdminCaller to the handler when requireAdmin is true", async () => {
    const { auth, adminUser, issueSessionToken } = setupAdminAuth();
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
      makeRequest({
        header: `Bearer ${issueSessionToken(adminUser).token}`,
      }),
      undefined,
    );

    expect(response.status).toBe(200);
    expect(seenCaller).toMatchObject({ id: "admin-1", isAdmin: true });
  });

  it("returns 500 when the handler throws and logs the error without the token", async () => {
    const failure = new Error("handler exploded");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });
    const token = issueSessionToken(user).token;
    const { withCaller } = createHttpAuth(auth);
    const wrapped = withCaller(async () => {
      throw failure;
    });

    const response = await wrapped(
      makeRequest({ header: `Bearer ${token}` }),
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
    expect(logged).not.toContain(token);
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
    const { withCaller } = createHttpAuth(auth);
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const wrapped = withCaller(handler);

    const response = await wrapped(
      makeRequest({ header: `Bearer ${token}` }),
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
    expect(logged).not.toContain(token);
  });

  it("forwards route context params to the handler", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });
    const { withCaller } = createHttpAuth(auth);
    const wrapped = withCaller<{ params: Promise<{ treeId: string }> }>(
      async (_request, caller, context) => {
        const { treeId } = await context.params;
        return Response.json({ treeId, uid: caller.uid });
      },
    );
    const context = { params: Promise.resolve({ treeId: "t1" }) };

    const response = await wrapped(
      makeRequest({
        header: `Bearer ${issueSessionToken(user).token}`,
      }),
      context,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      treeId: "t1",
      uid: IDENTITY.uid,
    });
  });

  it("produces static and dynamic handlers assignable to Next route configs", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });
    const token = issueSessionToken(user).token;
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
      makeRequest({ header: `Bearer ${token}` }),
      { params: Promise.resolve({}) },
    );
    if (!(staticResponse instanceof Response)) {
      throw new Error("expected a static route response");
    }
    expect(staticResponse.status).toBe(200);

    const dynamicResponse = await dynamicConfig.GET!(
      makeRequest({ header: `Bearer ${token}` }),
      { params: Promise.resolve({ treeId: "t1" }) },
    );
    if (!(dynamicResponse instanceof Response)) {
      throw new Error("expected a dynamic route response");
    }
    expect(dynamicResponse.status).toBe(200);
  });
});
