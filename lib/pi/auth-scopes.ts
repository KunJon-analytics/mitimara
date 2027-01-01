import type { Scope } from "@/types/pi";

export const BASE_PI_AUTH_SCOPES: readonly Scope[] = Object.freeze([
  "payments",
  "username",
  "wallet_address",
] as const);

export function getPiAuthScopes(piNotificationsEnabled: boolean): Scope[] {
  const scopes: Scope[] = [...BASE_PI_AUTH_SCOPES];
  if (piNotificationsEnabled) {
    scopes.push("in_app_notifications");
  }
  return scopes;
}
