import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_ADMIN_USERNAMES,
  EMPTY_SESSION,
  parseAdminUsernames,
  toSession,
  type PiIdentity,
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
