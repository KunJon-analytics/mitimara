import type {
  AuthEventPort,
  PiIdentity,
  PiIdentityPort,
  PiIdentityResult,
  StoredUser,
  UserStorePort,
} from "./core";
import {
  createHmacSessionTokenCodec,
  type SessionTokenPort,
} from "./session-token";

const TEST_SESSION_SECRET = "test-session-secret-0123456789";

export function createTestSessionTokens(opts?: {
  secret?: string;
  ttlSeconds?: number;
  now?: () => number;
}): SessionTokenPort {
  return createHmacSessionTokenCodec({
    secret: opts?.secret ?? TEST_SESSION_SECRET,
    ...(opts?.ttlSeconds !== undefined ? { ttlSeconds: opts.ttlSeconds } : {}),
    ...(opts?.now !== undefined ? { now: opts.now } : {}),
  });
}

export function createFakePiIdentity(
  tokens: Record<string, PiIdentity>,
  opts?: { unavailableTokens?: string[]; allUnavailable?: boolean },
): PiIdentityPort & { calls: string[] } {
  const calls: string[] = [];
  const unavailable = new Set(opts?.unavailableTokens ?? []);

  return {
    calls,
    async verify(accessToken: string): Promise<PiIdentityResult> {
      calls.push(accessToken);
      if (opts?.allUnavailable || unavailable.has(accessToken)) {
        return { ok: false, reason: "unavailable" };
      }
      const identity = Object.prototype.hasOwnProperty.call(tokens, accessToken)
        ? tokens[accessToken]
        : undefined;
      if (!identity) {
        return { ok: false, reason: "invalid" };
      }
      return { ok: true, identity };
    },
  };
}

export function createInMemoryUserStore(initial: StoredUser[] = []): UserStorePort & {
  deactivate(uid: string): void;
  setConflictOnNextCreate(uid: string): void;
  getAll(): StoredUser[];
} {
  const users = new Map<string, StoredUser>();
  for (const user of initial) {
    users.set(user.uid, user);
  }
  const conflictOnNextCreate = new Set<string>();
  let nextId = 1;

  function nextUserId(): string {
    let id = `user-${nextId}`;
    nextId += 1;
    while (Array.from(users.values()).some((user) => user.id === id)) {
      id = `user-${nextId}`;
      nextId += 1;
    }
    return id;
  }

  function insertUser(data: {
    uid: string;
    username: string;
    points: number;
  }): StoredUser {
    const user: StoredUser = {
      id: nextUserId(),
      uid: data.uid,
      username: data.username,
      isActive: true,
      points: data.points,
      policingPoints: 0,
    };
    users.set(user.uid, user);
    return user;
  }

  return {
    async findByUid(uid: string): Promise<StoredUser | null> {
      return users.get(uid) ?? null;
    },
    async create(data: {
      uid: string;
      username: string;
      accessToken: string;
      referrer?: string;
      points: number;
    }): Promise<
      { status: "created"; user: StoredUser } | { status: "conflict" }
    > {
      if (conflictOnNextCreate.delete(data.uid)) {
        if (!users.has(data.uid)) {
          // Model a concurrent first-login request winning the unique-uid race.
          insertUser(data);
        }
        return { status: "conflict" };
      }
      if (users.has(data.uid)) {
        return { status: "conflict" };
      }
      const user = insertUser(data);
      return { status: "created", user };
    },
    async updateOnSignIn(
      uid: string,
      data: { username: string; accessToken: string },
    ): Promise<StoredUser> {
      const existing = users.get(uid);
      if (!existing) {
        throw new Error(`In-memory user store: unknown uid "${uid}"`);
      }
      const updated: StoredUser = {
        ...existing,
        username: data.username,
      };
      users.set(uid, updated);
      return updated;
    },
    deactivate(uid: string): void {
      const existing = users.get(uid);
      if (!existing) return;
      users.set(uid, { ...existing, isActive: false });
    },
    setConflictOnNextCreate(uid: string): void {
      conflictOnNextCreate.add(uid);
    },
    getAll(): StoredUser[] {
      return Array.from(users.values());
    },
  };
}

export function createRecordingAuthEvents(opts?: {
  failWith?: Error;
}): AuthEventPort & { createdUserIds: string[] } {
  const createdUserIds: string[] = [];

  return {
    createdUserIds,
    async userCreated(payload: { userId: string }): Promise<void> {
      createdUserIds.push(payload.userId);
      if (opts?.failWith) {
        throw opts.failWith;
      }
    },
  };
}
