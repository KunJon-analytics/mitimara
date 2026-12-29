import { describe, expect, it } from "vitest";

import {
  defaultSession,
  isSessionToken,
  loginPayloadSchema,
  sessionSchema,
  signInResponseSchema,
} from "@/lib/validations/session";

describe("session validation schemas", () => {
  it("defaults to a logged-out non-admin session", () => {
    expect(defaultSession).toEqual({
      id: "",
      username: "",
      isLoggedIn: false,
      isAdmin: false,
    });
  });

  it("requires boolean isAdmin on sessionSchema", () => {
    const missingIsAdmin = sessionSchema.safeParse({
      id: "u1",
      username: "gshawn",
      isLoggedIn: true,
    });
    expect(missingIsAdmin.success).toBe(false);

    const nonBooleanIsAdmin = sessionSchema.safeParse({
      id: "u1",
      username: "gshawn",
      isLoggedIn: true,
      isAdmin: "yes",
    });
    expect(nonBooleanIsAdmin.success).toBe(false);

    expect(
      sessionSchema.parse({
        id: "u1",
        username: "gshawn",
        isLoggedIn: true,
        isAdmin: true,
      }),
    ).toEqual({
      id: "u1",
      username: "gshawn",
      isLoggedIn: true,
      isAdmin: true,
    });
  });

  it("accepts login payloads and strips extra client-supplied user keys", () => {
    expect(
      loginPayloadSchema.parse({ accessToken: "tok", referral: "alice" }),
    ).toEqual({ accessToken: "tok", referral: "alice" });

    const parsed = loginPayloadSchema.parse({
      accessToken: "tok",
      user: { uid: "victim-uid", username: "gshawn" },
    });
    expect(parsed).toEqual({ accessToken: "tok" });
    expect("user" in parsed).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, "user")).toBe(false);
  });

  it("rejects an empty access token", () => {
    expect(loginPayloadSchema.safeParse({ accessToken: "" }).success).toBe(
      false,
    );
  });

  it("parses a sign-in response with a required sessionToken and optional expiresAt", () => {
    const base = {
      id: "u1",
      username: "alice",
      isLoggedIn: true,
      isAdmin: false,
    };
    expect(
      signInResponseSchema.parse({
        ...base,
        sessionToken: "mm1.payload.signature",
      }),
    ).toEqual({
      ...base,
      sessionToken: "mm1.payload.signature",
    });
    expect(
      signInResponseSchema.parse({
        ...base,
        sessionToken: "mm1.payload.signature",
        expiresAt: 1_700_000_000_000,
      }),
    ).toEqual({
      ...base,
      sessionToken: "mm1.payload.signature",
      expiresAt: 1_700_000_000_000,
    });
    expect(
      signInResponseSchema.safeParse({ ...base, sessionToken: "" }).success,
    ).toBe(false);
    expect(signInResponseSchema.safeParse(base).success).toBe(false);
  });

  it("recognizes only mm1-prefixed session tokens", () => {
    expect(isSessionToken("mm1.abc.def")).toBe(true);
    expect(isSessionToken("mm1.")).toBe(true);
    expect(isSessionToken("tok-1")).toBe(false);
    expect(isSessionToken("mm2.abc.def")).toBe(false);
    expect(isSessionToken("")).toBe(false);
    expect(isSessionToken(null)).toBe(false);
    expect(isSessionToken(undefined)).toBe(false);
  });
});
