import type { NextRequest } from "next/server";
import { expect, vi } from "vitest";

import {
  createCallerAuth,
  type Caller,
  type CallerAuthDeps,
  type PiIdentity,
  type StoredUser,
} from "@/lib/auth/core";
import {
  createFakePiIdentity,
  createInMemoryUserStore,
  createRecordingAuthEvents,
  createTestSessionTokens,
} from "@/lib/auth/testing";

export const IDENTITY: PiIdentity = { uid: "pi-uid-1", username: "alice" };
export const BASE_URL = "https://api.minepi.com";

export function storedUser(overrides: Partial<StoredUser> = {}): StoredUser {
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

export function makeRequest(
  input: {
    url?: string;
    method?: string;
    header?: string;
    contentType?: string;
    body?: string;
  } = {},
): NextRequest {
  const headers = new Headers();
  if (input.header !== undefined) {
    headers.set("Authorization", input.header);
  }
  if (input.contentType !== undefined) {
    headers.set("Content-Type", input.contentType);
  }
  return new Request(input.url ?? "http://localhost/api/test", {
    method: input.method ?? "GET",
    headers,
    ...(input.body !== undefined ? { body: input.body } : {}),
  }) as unknown as NextRequest;
}

export function sessionPost(payload: unknown): NextRequest {
  return makeRequest({
    method: "POST",
    url: "http://localhost/api/session",
    contentType: "application/json",
    body: JSON.stringify(payload),
  });
}

export type SetupAuthOptions = {
  tokens?: Record<string, PiIdentity>;
  unavailableTokens?: string[];
  users?: StoredUser[];
  adminUsernames?: readonly string[];
  starterPoints?: number;
  failEventsWith?: Error;
  onEventError?: CallerAuthDeps["onEventError"];
  now?: () => number;
  ttlSeconds?: number;
};

export function setupAuth(options: SetupAuthOptions = {}) {
  const piIdentity = createFakePiIdentity(
    options.tokens ?? { "tok-1": IDENTITY },
    { unavailableTokens: options.unavailableTokens },
  );
  const userStore = createInMemoryUserStore(options.users);
  const events = createRecordingAuthEvents(
    options.failEventsWith ? { failWith: options.failEventsWith } : undefined,
  );
  const onEventError = options.onEventError ?? vi.fn();
  const sessionTokens = createTestSessionTokens({
    ...(options.now ? { now: options.now } : {}),
    ...(options.ttlSeconds !== undefined
      ? { ttlSeconds: options.ttlSeconds }
      : {}),
  });
  const auth = createCallerAuth({
    piIdentity,
    sessionTokens,
    userStore,
    events,
    adminUsernames: options.adminUsernames,
    starterPoints: options.starterPoints ?? 10,
    onEventError,
  });
  const issueSessionToken = (user: StoredUser) =>
    sessionTokens.issue({
      uid: user.uid,
      userId: user.id,
      username: user.username,
    });
  return {
    auth,
    piIdentity,
    userStore,
    events,
    onEventError,
    sessionTokens,
    issueSessionToken,
  };
}

export function setupInactiveAuth() {
  const inactive = storedUser({
    uid: "pi-inactive",
    username: "old-name",
    isActive: false,
  });
  return {
    inactive,
    ...setupAuth({
      tokens: {
        "tok-inactive": { uid: inactive.uid, username: "new-name" },
      },
      users: [inactive],
    }),
  };
}

export function setupAdminAuth() {
  const adminIdentity: PiIdentity = { uid: "pi-admin", username: "gshawn" };
  const adminUser = storedUser({
    id: "admin-1",
    uid: adminIdentity.uid,
    username: "gshawn",
  });
  return {
    adminUser,
    adminIdentity,
    ...setupAuth({
      tokens: { "tok-admin": adminIdentity },
      users: [adminUser],
    }),
  };
}

export function assertActionFailure(
  result:
    | { readonly ok: true; readonly caller: Caller }
    | {
        readonly ok: false;
        readonly result: { readonly success: false; readonly error: string };
      },
): void {
  if (result.ok) {
    throw new Error("expected action auth failure");
  }
  expect(result.result.success).toBe(false);
  expect(result.result.error.length).toBeGreaterThan(0);
}

function describeLoggedValue(value: unknown): string {
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function loggedConsoleText(
  calls: readonly (readonly unknown[])[],
): string {
  return calls.flat().map(describeLoggedValue).join(" ");
}
