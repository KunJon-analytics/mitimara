import { describe, expect, it } from "vitest";

import {
  defaultSession,
  loginPayloadSchema,
  sessionSchema,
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
});
