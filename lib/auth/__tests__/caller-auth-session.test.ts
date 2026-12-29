import { describe, expect, it, vi } from "vitest";

import type { PiIdentity } from "@/lib/auth/core";
import { IDENTITY, setupAuth, storedUser } from "./fixtures";

describe("signIn multi-device behavior", () => {
  it("rotates stored token without duplicating the User or re-emitting auth/user.created", async () => {
    const { auth, userStore, events, piIdentity } = setupAuth({
      tokens: { "tok-1": IDENTITY, "tok-2": IDENTITY },
      users: [],
      starterPoints: 10,
    });
    const createSpy = vi.spyOn(userStore, "create");
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const first = await auth.signIn({ accessToken: "tok-1" });
    if (!first.ok) throw new Error(`expected success, got ${first.failure}`);
    expect(first).toMatchObject({
      ok: true,
      created: true,
      caller: { uid: IDENTITY.uid, points: 10 },
    });
    expect(first.sessionToken).toMatch(/^mm1\./);
    expect(typeof first.expiresAt).toBe("number");
    expect(first.expiresAt).toBeGreaterThan(Date.now());
    expect(events.createdUserIds).toEqual([first.caller.id]);
    expect(userStore.getAll()).toHaveLength(1);
    expect(createSpy).toHaveBeenCalledWith({
      uid: IDENTITY.uid,
      username: IDENTITY.username,
      accessToken: "redacted",
      points: 10,
    });
    expect(piIdentity.calls).toEqual(["tok-1"]);

    const second = await auth.signIn({ accessToken: "tok-2" });
    if (!second.ok) throw new Error(`expected success, got ${second.failure}`);
    expect(second).toMatchObject({
      ok: true,
      created: false,
      caller: { uid: IDENTITY.uid, points: 10 },
      session: { isLoggedIn: true },
    });
    expect(second.sessionToken).toMatch(/^mm1\./);
    expect(second.caller.id).toBe(first.caller.id);
    expect(userStore.getAll()).toHaveLength(1);
    expect(events.createdUserIds).toHaveLength(1);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(IDENTITY.uid, {
      username: IDENTITY.username,
      accessToken: "redacted",
    });
    expect(piIdentity.calls).toEqual(["tok-1", "tok-2"]);

    const rawTokenAuth = await auth.authenticate("tok-1");
    if (rawTokenAuth.ok) throw new Error("expected raw Pi token to fail");
    expect(rawTokenAuth).toMatchObject({
      ok: false,
      failure: "unauthenticated",
      status: 401,
    });

    const authFirst = await auth.authenticate(second.sessionToken);
    if (!authFirst.ok)
      throw new Error(`expected success, got ${authFirst.failure}`);
    expect(authFirst).toMatchObject({
      ok: true,
      caller: { uid: IDENTITY.uid, points: 10 },
      session: { isLoggedIn: true },
    });
    expect(piIdentity.calls).toEqual(["tok-1", "tok-2"]);
  });

  it("calls Pi identity once at signIn and verifies the issued token locally with zero Pi calls", async () => {
    const { auth, piIdentity } = setupAuth({ users: [] });

    const signedIn = await auth.signIn({ accessToken: "tok-1" });
    if (!signedIn.ok)
      throw new Error(`expected success, got ${signedIn.failure}`);
    expect(piIdentity.calls).toEqual(["tok-1"]);

    const authenticated = await auth.authenticate(signedIn.sessionToken);
    if (!authenticated.ok)
      throw new Error(`expected success, got ${authenticated.failure}`);
    expect(authenticated.session).toMatchObject({
      id: signedIn.caller.id,
      username: IDENTITY.username,
      isLoggedIn: true,
    });
    expect(piIdentity.calls).toEqual(["tok-1"]);
  });
});

describe("inactive User handling", () => {
  it("rejects inactive Users on authenticate and signIn without mutating or emitting", async () => {
    const inactive = storedUser({
      uid: "pi-inactive",
      username: "old-name",
      isActive: false,
    });
    const { auth, userStore, events, issueSessionToken, piIdentity } =
      setupAuth({
        tokens: {
          "tok-inactive": { uid: inactive.uid, username: "new-name" },
        },
        users: [inactive],
      });
    const updateSpy = vi.spyOn(userStore, "updateOnSignIn");

    const authenticateResult = await auth.authenticate(
      issueSessionToken(inactive).token,
    );
    if (authenticateResult.ok) throw new Error("expected failure");
    expect(authenticateResult).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });
    expect(piIdentity.calls).toHaveLength(0);

    const signInResult = await auth.signIn({ accessToken: "tok-inactive" });
    if (signInResult.ok) throw new Error("expected failure");
    expect(signInResult).toMatchObject({
      ok: false,
      failure: "inactive",
      status: 403,
    });
    expect(piIdentity.calls).toEqual(["tok-inactive"]);

    expect(updateSpy).not.toHaveBeenCalled();
    expect(events.createdUserIds).toHaveLength(0);
    expect(userStore.getAll()).toEqual([inactive]);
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
    expect(result.sessionToken).toMatch(/^mm1\./);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith({
      uid: IDENTITY.uid,
      username: IDENTITY.username,
      accessToken: "redacted",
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
      expect(createSpy.mock.calls[0][0].accessToken).toBe("redacted");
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
      accessToken: "redacted",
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
    expect(result.sessionToken).toMatch(/^mm1\./);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "redacted" }),
    );
    expect(updateSpy).toHaveBeenCalledWith(IDENTITY.uid, {
      username: IDENTITY.username,
      accessToken: "redacted",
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
    expect(result.sessionToken).toMatch(/^mm1\./);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(IDENTITY.uid, {
      username: IDENTITY.username,
      accessToken: "redacted",
    });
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
    expect(result.sessionToken).toMatch(/^mm1\./);
    expect(onEventError).toHaveBeenCalledTimes(1);
    expect(onEventError).toHaveBeenCalledWith(eventError, {
      event: "auth/user.created",
      userId: result.caller.id,
    });
    expect(userStore.getAll()).toHaveLength(1);
  });
});
