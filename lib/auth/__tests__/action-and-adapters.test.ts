import { afterEach, describe, expect, it, vi } from "vitest";

import { createActionAuth } from "@/lib/auth/action";
import {
  createInngestAuthEvents,
  createPiPlatformIdentity,
  createPrismaUserStore,
} from "@/lib/auth/adapters";
import {
  BASE_URL,
  IDENTITY,
  assertActionFailure,
  loggedConsoleText,
  setupAdminAuth,
  setupAuth,
  setupInactiveAuth,
  storedUser,
} from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requireCaller", () => {
  it("returns ok with the caller for a valid session token without calling Pi", async () => {
    const user = storedUser();
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [user],
    });
    const { requireCaller } = createActionAuth(auth);

    await expect(
      requireCaller(issueSessionToken(user).token),
    ).resolves.toEqual({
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
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns an AdminCaller when requireAdmin is true for an admin", async () => {
    const { auth, adminUser, issueSessionToken } = setupAdminAuth();
    const { requireCaller } = createActionAuth(auth);

    await expect(
      requireCaller(issueSessionToken(adminUser).token, {
        requireAdmin: true,
      }),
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
    assertActionFailure(await requireCaller("tok-1"));
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns a failure result for an inactive User", async () => {
    const { auth, inactive, issueSessionToken } = setupInactiveAuth();
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(
      await requireCaller(issueSessionToken(inactive).token),
    );
  });

  it("returns a failure result for forbidden admin access", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(
      await requireCaller(issueSessionToken(user).token, {
        requireAdmin: true,
      }),
    );
  });

  it("returns a failure result for raw Pi tokens even when Pi Platform would be unavailable", async () => {
    const user = storedUser();
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [user],
      unavailableTokens: ["tok-outage"],
    });
    const { requireCaller } = createActionAuth(auth);

    assertActionFailure(await requireCaller("tok-outage"));
    expect(piIdentity.calls).toHaveLength(0);

    await expect(
      requireCaller(issueSessionToken(user).token),
    ).resolves.toMatchObject({ ok: true });
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns a failure result instead of throwing when the user store throws and logs the error without the token", async () => {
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
    const { requireCaller } = createActionAuth(auth);

    const result = await requireCaller(token);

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
    expect(logged).not.toContain(token);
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
