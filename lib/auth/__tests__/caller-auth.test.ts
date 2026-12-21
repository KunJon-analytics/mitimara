import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_ADMIN_USERNAMES,
  EMPTY_SESSION,
  createCallerAuth,
  parseAdminUsernames,
  toSession,
  type CallerAuthDeps,
  type PiIdentity,
  type StoredUser,
} from "@/lib/auth/core";
import {
  createFakePiIdentity,
  createInMemoryUserStore,
  createRecordingAuthEvents,
} from "@/lib/auth/testing";

const IDENTITY: PiIdentity = { uid: "pi-uid-1", username: "alice" };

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

type SetupAuthOptions = {
  tokens?: Record<string, PiIdentity>;
  unavailableTokens?: string[];
  users?: StoredUser[];
  adminUsernames?: readonly string[];
  starterPoints?: number;
  failEventsWith?: Error;
  onEventError?: CallerAuthDeps["onEventError"];
};

function setupAuth(options: SetupAuthOptions = {}) {
  const piIdentity = createFakePiIdentity(
    options.tokens ?? { "tok-1": IDENTITY },
    { unavailableTokens: options.unavailableTokens },
  );
  const userStore = createInMemoryUserStore(options.users);
  const events = createRecordingAuthEvents(
    options.failEventsWith ? { failWith: options.failEventsWith } : undefined,
  );
  const onEventError = options.onEventError ?? vi.fn();
  const auth = createCallerAuth({
    piIdentity,
    userStore,
    events,
    adminUsernames: options.adminUsernames,
    starterPoints: options.starterPoints ?? 10,
    onEventError,
  });
  return { auth, piIdentity, userStore, events, onEventError };
}

describe("parseAdminUsernames", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["empty string", ""],
    ["commas and spaces", " , "],
  ] as const)("falls back to DEFAULT_ADMIN_USERNAMES for %s", (_label, raw) => {
    expect(DEFAULT_ADMIN_USERNAMES).toEqual(["gshawn"]);
    expect(parseAdminUsernames(raw)).toEqual(["gshawn"]);
  });

  it("lowercases, trims, and drops blanks", () => {
    expect(parseAdminUsernames(" Alice, BOB , ")).toEqual(["alice", "bob"]);
  });
});

describe("session helpers", () => {
  it("exposes a frozen EMPTY_SESSION", () => {
    expect(EMPTY_SESSION).toEqual({
      id: "",
      username: "",
      isLoggedIn: false,
      isAdmin: false,
    });
    expect(Object.isFrozen(EMPTY_SESSION)).toBe(true);
  });

  it("maps a caller to a signed-in session", () => {
    const session = toSession({
      id: "user-1",
      uid: IDENTITY.uid,
      username: IDENTITY.username,
      points: 10,
      policingPoints: 2,
      isAdmin: true,
    });

    expect(session).toEqual({
      id: "user-1",
      username: IDENTITY.username,
      isLoggedIn: true,
      isAdmin: true,
    });
  });
});

describe("authenticate token shape gate", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["whitespace", "   "],
    ["token with space", "tok with space"],
  ] as const)(
    "rejects %s as unauthenticated without calling Pi",
    async (_label, token) => {
      const { auth, piIdentity, userStore } = setupAuth({
        users: [storedUser()],
      });
      const findSpy = vi.spyOn(userStore, "findByUid");

      const result = await auth.authenticate(token);

      if (result.ok) throw new Error("expected failure");
      expect(result).toMatchObject({
        ok: false,
        failure: "unauthenticated",
        status: 401,
      });
      expect(typeof result.message).toBe("string");
      expect(piIdentity.calls).toHaveLength(0);
      expect(findSpy).not.toHaveBeenCalled();
    },
  );
});

describe("authenticate Pi identity and user gates", () => {
  it("returns unauthenticated for an invalid token", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });

    const result = await auth.authenticate("tok-invalid");

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
    expect(piIdentity.calls).toEqual(["tok-invalid"]);
  });

  it("returns provider_unavailable when Pi Platform is unavailable", async () => {
    const { auth } = setupAuth({
      users: [storedUser()],
      unavailableTokens: ["tok-outage"],
    });

    const result = await auth.authenticate("tok-outage");

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
    });
  });

  it("returns unauthenticated when the verified uid has no local User", async () => {
    const { auth } = setupAuth({ users: [] });

    const result = await auth.authenticate("tok-1");

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
  });

  it("returns an active non-admin caller and session", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });

    const result = await auth.authenticate("tok-1");

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(result.caller).toEqual({
      id: "user-1",
      uid: IDENTITY.uid,
      username: IDENTITY.username,
      points: 10,
      policingPoints: 0,
      isAdmin: false,
    });
    expect(result.session).toEqual({
      id: "user-1",
      username: IDENTITY.username,
      isLoggedIn: true,
      isAdmin: false,
    });
  });
});

describe("signIn multi-device behavior", () => {
  it("rotates stored token without duplicating the User or re-emitting auth/user.created", async () => {
    const { auth, userStore, events } = setupAuth({
      tokens: { "tok-1": IDENTITY, "tok-2": IDENTITY },
      users: [],
      starterPoints: 10,
    });
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const first = await auth.signIn({ accessToken: "tok-1" });
    if (!first.ok) throw new Error(`expected success, got ${first.failure}`);
    expect(first).toMatchObject({
      ok: true,
      created: true,
      caller: { uid: IDENTITY.uid, points: 10 },
    });
    expect(events.createdUserIds).toEqual([first.caller.id]);
    expect(userStore.getAll()).toHaveLength(1);

    const second = await auth.signIn({ accessToken: "tok-2" });
    if (!second.ok) throw new Error(`expected success, got ${second.failure}`);
    expect(second).toMatchObject({
      ok: true,
      created: false,
      caller: { uid: IDENTITY.uid, points: 10 },
      session: { isLoggedIn: true },
    });
    expect(second.caller.id).toBe(first.caller.id);
    expect(userStore.getAll()).toHaveLength(1);
    expect(events.createdUserIds).toHaveLength(1);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(IDENTITY.uid, {
      username: IDENTITY.username,
      accessToken: "tok-2",
    });

    const authFirst = await auth.authenticate("tok-1");
    if (!authFirst.ok)
      throw new Error(`expected success, got ${authFirst.failure}`);
    expect(authFirst).toMatchObject({
      ok: true,
      caller: { uid: IDENTITY.uid, points: 10 },
      session: { isLoggedIn: true },
    });
  });
});

describe("inactive User handling", () => {
  it("rejects inactive Users on authenticate and signIn without mutating or emitting", async () => {
    const inactive = storedUser({
      uid: "pi-inactive",
      username: "old-name",
      isActive: false,
    });
    const { auth, userStore, events } = setupAuth({
      tokens: {
        "tok-inactive": { uid: inactive.uid, username: "new-name" },
      },
      users: [inactive],
    });
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const authenticateResult = await auth.authenticate("tok-inactive");
    if (authenticateResult.ok) throw new Error("expected failure");
    expect(authenticateResult).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });

    const signInResult = await auth.signIn({ accessToken: "tok-inactive" });
    if (signInResult.ok) throw new Error("expected failure");
    expect(signInResult).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });

    expect(updateSpy).not.toHaveBeenCalled();
    expect(events.createdUserIds).toHaveLength(0);
    expect(userStore.getAll()).toEqual([inactive]);
  });
});

describe("Admin gate", () => {
  it("returns forbidden for a non-admin when admin is required", async () => {
    const { auth } = setupAuth({ users: [storedUser()] });

    const result = await auth.authenticate("tok-1", { requireAdmin: true });

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("computes isAdmin from the verified Pi identity username, not the stored User username", async () => {
    const spoofedIdentity: PiIdentity = {
      uid: "pi-uid-2",
      username: "alice",
    };
    const { auth } = setupAuth({
      tokens: { "tok-spoof": spoofedIdentity },
      users: [
        storedUser({
          id: "user-2",
          uid: spoofedIdentity.uid,
          username: "gshawn",
        }),
      ],
    });

    const result = await auth.authenticate("tok-spoof", {
      requireAdmin: true,
    });

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("matches admins case-insensitively and sets caller and session isAdmin flags", async () => {
    const adminIdentity: PiIdentity = {
      uid: "pi-admin",
      username: "  GSHawn ",
    };
    const { auth } = setupAuth({
      tokens: { "tok-admin": adminIdentity },
      users: [
        storedUser({
          id: "admin-1",
          uid: adminIdentity.uid,
          username: "legacy-name",
        }),
      ],
    });

    const result = await auth.authenticate("tok-admin", {
      requireAdmin: true,
    });

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(result.caller.isAdmin).toBe(true);
    expect(result.session.isAdmin).toBe(true);

    const nonAdminRequired = await auth.authenticate("tok-admin");
    if (!nonAdminRequired.ok)
      throw new Error(`expected success, got ${nonAdminRequired.failure}`);
    expect(nonAdminRequired.caller.isAdmin).toBe(true);
    expect(nonAdminRequired.session.isAdmin).toBe(true);
  });

  it("supports custom adminUsernames normalized case-insensitively", async () => {
    const { auth } = setupAuth({
      tokens: { "tok-1": IDENTITY },
      users: [storedUser()],
      adminUsernames: [" ALICE "],
    });

    const result = await auth.authenticate("tok-1", { requireAdmin: true });

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(result.caller.isAdmin).toBe(true);
    expect(result.session.isAdmin).toBe(true);
  });
});

describe("signIn referral sanitization and creation", () => {
  it("trims a referral, creates with starterPoints, and emits auth/user.created once", async () => {
    const { auth, userStore, events } = setupAuth({
      users: [],
      starterPoints: 10,
    });
    const createSpy = vi.spyOn(userStore, "create");

    const result = await auth.signIn({
      accessToken: "tok-1",
      referral: "  bob  ",
    });
    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);

    expect(result).toMatchObject({ ok: true, created: true });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith({
      uid: IDENTITY.uid,
      username: IDENTITY.username,
      accessToken: "tok-1",
      referrer: "bob",
      points: 10,
    });
    expect(result.caller.points).toBe(10);
    expect(events.createdUserIds).toEqual([result.caller.id]);
  });

  it.each(["", "   ", null, undefined])(
    "drops an empty referral (%j)",
    async (referral) => {
      const { auth, userStore } = setupAuth({ users: [] });
      const createSpy = vi.spyOn(userStore, "create");

      const result = await auth.signIn({ accessToken: "tok-1", referral });
      if (!result.ok)
        throw new Error(`expected success, got ${result.failure}`);

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(createSpy.mock.calls[0][0].referrer).toBeUndefined();
    },
  );

  it("drops a self-referral matching the verified username case-insensitively", async () => {
    const identity: PiIdentity = { uid: "pi-uid-1", username: "Alice" };
    const { auth, userStore } = setupAuth({
      tokens: { "tok-1": identity },
      users: [],
    });
    const createSpy = vi.spyOn(userStore, "create");

    const result = await auth.signIn({
      accessToken: "tok-1",
      referral: "  aLiCe ",
    });
    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0][0]).toMatchObject({
      uid: identity.uid,
      username: identity.username,
    });
    expect(createSpy.mock.calls[0][0].referrer).toBeUndefined();
  });
});

describe("signIn concurrent first-login race", () => {
  it("re-reads an existing active User after a create conflict, updates it, and does not emit", async () => {
    const existing = storedUser();
    const { auth, userStore, events } = setupAuth({ users: [existing] });
    vi.spyOn(userStore, "findByUid").mockResolvedValueOnce(null);
    const createSpy = vi.spyOn(userStore, "create");
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const result = await auth.signIn({ accessToken: "tok-1" });
    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);

    expect(result).toMatchObject({
      ok: true,
      created: false,
      caller: { id: existing.id, uid: IDENTITY.uid, points: existing.points },
    });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(IDENTITY.uid, {
      username: IDENTITY.username,
      accessToken: "tok-1",
    });
    expect(events.createdUserIds).toHaveLength(0);
    expect(userStore.getAll()).toHaveLength(1);
  });

  it("returns inactive after a create conflict when the re-read User is inactive", async () => {
    const inactive = storedUser({ isActive: false });
    const { auth, userStore, events } = setupAuth({ users: [inactive] });
    vi.spyOn(userStore, "findByUid").mockResolvedValueOnce(null);
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const result = await auth.signIn({ accessToken: "tok-1" });

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(events.createdUserIds).toHaveLength(0);
    expect(userStore.getAll()).toEqual([inactive]);
  });

  it("handles a forced create conflict for a newly seen uid", async () => {
    const { auth, userStore, events } = setupAuth({ users: [] });
    userStore.setConflictOnNextCreate(IDENTITY.uid);
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const result = await auth.signIn({ accessToken: "tok-1" });
    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);

    expect(result).toMatchObject({ ok: true, created: false });
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(events.createdUserIds).toHaveLength(0);
  });
});

describe("signIn event error handling", () => {
  it("reports event failures to onEventError without failing signIn", async () => {
    const eventError = new Error("inngest unavailable");
    const onEventError = vi.fn();
    const { auth, userStore } = setupAuth({
      users: [],
      failEventsWith: eventError,
      onEventError,
    });

    const result = await auth.signIn({ accessToken: "tok-1" });
    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);

    expect(result).toMatchObject({ ok: true, created: true });
    expect(onEventError).toHaveBeenCalledTimes(1);
    expect(onEventError).toHaveBeenCalledWith(eventError, {
      event: "auth/user.created",
      userId: result.caller.id,
    });
    expect(userStore.getAll()).toHaveLength(1);
  });
});

describe("in-memory testing stand-ins", () => {
  it("records Pi identity verify calls and distinguishes invalid from unavailable tokens", async () => {
    const piIdentity = createFakePiIdentity(
      { "tok-1": IDENTITY },
      { unavailableTokens: ["tok-outage"] },
    );

    await expect(piIdentity.verify("tok-1")).resolves.toEqual({
      ok: true,
      identity: IDENTITY,
    });
    await expect(piIdentity.verify("tok-outage")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    await expect(piIdentity.verify("tok-missing")).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(piIdentity.calls).toEqual(["tok-1", "tok-outage", "tok-missing"]);
  });

  it("supports deactivating seeded users and recording created event ids", async () => {
    const user = storedUser();
    const userStore = createInMemoryUserStore([user]);
    userStore.deactivate(user.uid);
    expect(userStore.getAll()).toEqual([{ ...user, isActive: false }]);

    const events = createRecordingAuthEvents();
    await events.userCreated({ userId: "user-1" });
    expect(events.createdUserIds).toEqual(["user-1"]);
  });
});
