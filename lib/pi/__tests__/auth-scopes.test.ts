import { describe, expect, it } from "vitest";

import {
  BASE_PI_AUTH_SCOPES,
  getPiAuthScopes,
} from "@/lib/pi/auth-scopes";

describe("Pi auth scope gate", () => {
  it("returns the exact base scopes when Pi notifications are disabled", () => {
    expect(getPiAuthScopes(false)).toEqual([
      "payments",
      "username",
      "wallet_address",
    ]);
    expect(getPiAuthScopes(false)).not.toContain("in_app_notifications");
  });

  it("appends in_app_notifications when Pi notifications are enabled", () => {
    expect(getPiAuthScopes(true)).toEqual([
      "payments",
      "username",
      "wallet_address",
      "in_app_notifications",
    ]);
  });

  it("keeps the exported base scopes scoped without notifications", () => {
    expect(BASE_PI_AUTH_SCOPES).toEqual([
      "payments",
      "username",
      "wallet_address",
    ]);
  });

  it("returns fresh arrays that cannot mutate the base scopes", () => {
    const scopes = getPiAuthScopes(false);
    scopes.push("in_app_notifications");

    expect(BASE_PI_AUTH_SCOPES).toEqual([
      "payments",
      "username",
      "wallet_address",
    ]);
  });
});
