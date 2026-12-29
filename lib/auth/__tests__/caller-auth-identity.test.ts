import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_ADMIN_USERNAMES,
  EMPTY_SESSION,
  parseAdminUsernames,
  toSession,
} from "@/lib/auth/core";
import {
  createFakePiIdentity,
  createInMemoryUserStore,
  createRecordingAuthEvents,
} from "@/lib/auth/testing";
import { IDENTITY, setupAuth, storedUser } from "./fixtures";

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

describe("authenticate local session token and user gates", () => {
  it("returns unauthenticated for an invalid mm1 token without calling Pi", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });

    const result = await auth.authenticate("tok-invalid");

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("rejects a raw Pi access token without calling Pi", async () => {
    const { auth, piIdentity } = setupAuth({ users: [storedUser()] });

    const result = await auth.authenticate("tok-1");

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("never calls Pi identity even when the Pi Platform would be unavailable", async () => {
    const user = storedUser();
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [user],
      unavailableTokens: ["tok-1"],
    });

    const result = await auth.authenticate(issueSessionToken(user).token);

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns unauthenticated when the token uid has no local User", async () => {
    const { auth, sessionTokens, piIdentity } = setupAuth({ users: [] });
    const token = sessionTokens.issue({
      uid: "pi-missing",
      userId: "user-missing",
      username: "ghost",
    }).token;

    const result = await auth.authenticate(token);

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("returns unauthenticated when claims.sub does not match the live User id", async () => {
    const user = storedUser({ id: "user-1" });
    const { auth, sessionTokens } = setupAuth({ users: [user] });
    const token = sessionTokens.issue({
      uid: user.uid,
      userId: "different-user-id",
      username: user.username,
    }).token;

    const result = await auth.authenticate(token);

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });
  });

  it("returns an active non-admin caller and session with zero Pi calls", async () => {
    const user = storedUser();
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [user],
    });

    const result = await auth.authenticate(issueSessionToken(user).token);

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
    expect(piIdentity.calls).toHaveLength(0);
  });

  it("rejects an inactive User with 403 even with a valid unexpired token", async () => {
    const inactive = storedUser({ isActive: false });
    const { auth, issueSessionToken, piIdentity } = setupAuth({
      users: [inactive],
    });

    const result = await auth.authenticate(issueSessionToken(inactive).token);

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });
    expect(piIdentity.calls).toHaveLength(0);
  });
});

describe("Admin gate", () => {
  it("returns forbidden for a non-admin when admin is required", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({ users: [user] });

    const result = await auth.authenticate(issueSessionToken(user).token, {
      requireAdmin: true,
    });

    if (result.ok) throw new Error("expected failure");
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("computes isAdmin from the live User username, not the token claims username", async () => {
    const liveAdmin = storedUser({
      id: "user-2",
      uid: "pi-uid-2",
      username: "gshawn",
    });
    const adminSetup = setupAuth({ users: [liveAdmin] });
    const claimsSayAlice = adminSetup.sessionTokens.issue({
      uid: liveAdmin.uid,
      userId: liveAdmin.id,
      username: "alice",
    }).token;

    const allowed = await adminSetup.auth.authenticate(claimsSayAlice, {
      requireAdmin: true,
    });
    if (!allowed.ok) throw new Error(`expected success, got ${allowed.failure}`);
    expect(allowed.caller.isAdmin).toBe(true);

    const liveAlice = storedUser({
      id: "user-3",
      uid: "pi-uid-3",
      username: "alice",
    });
    const deniedSetup = setupAuth({ users: [liveAlice] });
    const claimsSayAdmin = deniedSetup.sessionTokens.issue({
      uid: liveAlice.uid,
      userId: liveAlice.id,
      username: "gshawn",
    }).token;

    const denied = await deniedSetup.auth.authenticate(claimsSayAdmin, {
      requireAdmin: true,
    });
    if (denied.ok) throw new Error("expected failure");
    expect(denied).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("matches admins case-insensitively and sets caller and session isAdmin flags", async () => {
    const adminUser = storedUser({
      id: "admin-1",
      uid: "pi-admin",
      username: "  GSHawn ",
    });
    const { auth, issueSessionToken } = setupAuth({ users: [adminUser] });
    const token = issueSessionToken(adminUser).token;

    const result = await auth.authenticate(token, {
      requireAdmin: true,
    });

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(result.caller.isAdmin).toBe(true);
    expect(result.session.isAdmin).toBe(true);

    const nonAdminRequired = await auth.authenticate(token);
    if (!nonAdminRequired.ok)
      throw new Error(`expected success, got ${nonAdminRequired.failure}`);
    expect(nonAdminRequired.caller.isAdmin).toBe(true);
    expect(nonAdminRequired.session.isAdmin).toBe(true);
  });

  it("supports custom adminUsernames normalized case-insensitively", async () => {
    const user = storedUser();
    const { auth, issueSessionToken } = setupAuth({
      users: [user],
      adminUsernames: [" ALICE "],
    });

    const result = await auth.authenticate(issueSessionToken(user).token, {
      requireAdmin: true,
    });

    if (!result.ok) throw new Error(`expected success, got ${result.failure}`);
    expect(result.caller.isAdmin).toBe(true);
    expect(result.session.isAdmin).toBe(true);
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
