import type { PrismaClient } from "@/generated/prisma/client";

import type {
  AuthEventPort,
  PiIdentityPort,
  PiIdentityResult,
  StoredUser,
  UserStorePort,
} from "./core";

const DEFAULT_TIMEOUT_MS = 10_000;
const TIMEOUT_SENTINEL = Symbol("pi-platform-identity-timeout");

export function createPiPlatformIdentity(opts: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): PiIdentityPort {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const meUrl = `${opts.baseUrl.replace(/\/+$/, "")}/me`;

  return {
    async verify(accessToken: string): Promise<PiIdentityResult> {
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<typeof TIMEOUT_SENTINEL>((resolve) => {
          timer = setTimeout(() => {
            controller.abort();
            resolve(TIMEOUT_SENTINEL);
          }, timeoutMs);
        });
        const raced = await Promise.race([
          fetchImpl(meUrl, {
            method: "GET",
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: controller.signal,
          }),
          timeout,
        ]);
        if (typeof raced === "symbol") {
          return { ok: false, reason: "unavailable" };
        }
        const response = raced;

        if (response.status === 401 || response.status === 403) {
          return { ok: false, reason: "invalid" };
        }
        if (!response.ok) {
          return { ok: false, reason: "unavailable" };
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          return { ok: false, reason: "unavailable" };
        }

        if (typeof payload !== "object" || payload === null) {
          return { ok: false, reason: "invalid" };
        }
        const { uid, username } = payload as {
          uid?: unknown;
          username?: unknown;
        };
        if (
          typeof uid !== "string" ||
          uid.length === 0 ||
          typeof username !== "string" ||
          username.trim().length === 0
        ) {
          return { ok: false, reason: "invalid" };
        }
        return { ok: true, identity: { uid, username } };
      } catch {
        return { ok: false, reason: "unavailable" };
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    },
  };
}

const USER_SELECT = {
  id: true,
  uid: true,
  username: true,
  isActive: true,
  points: true,
  policingPoints: true,
} as const;

type StoredUserRecord = {
  id: string;
  uid: string;
  username: string;
  isActive: boolean;
  points: number;
  policingPoints: number;
};

function toStoredUser(user: StoredUserRecord): StoredUser {
  return {
    id: user.id,
    uid: user.uid,
    username: user.username,
    isActive: user.isActive,
    points: user.points,
    policingPoints: user.policingPoints,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2002"
  );
}

export function createPrismaUserStore(
  userDelegate: Pick<PrismaClient["user"], "findUnique" | "create" | "update">,
): UserStorePort {
  return {
    async findByUid(uid: string): Promise<StoredUser | null> {
      const user = await userDelegate.findUnique({
        where: { uid },
        select: USER_SELECT,
      });
      return user ? toStoredUser(user) : null;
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
      try {
        const user = await userDelegate.create({
          data: {
            uid: data.uid,
            username: data.username,
            accessToken: data.accessToken,
            ...(data.referrer !== undefined ? { referrer: data.referrer } : {}),
            points: data.points,
          },
          select: USER_SELECT,
        });
        return { status: "created", user: toStoredUser(user) };
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          return { status: "conflict" };
        }
        throw error;
      }
    },

    async updateOnSignIn(
      uid: string,
      data: { username: string; accessToken: string },
    ): Promise<StoredUser> {
      const user = await userDelegate.update({
        where: { uid },
        data: {
          username: data.username,
          accessToken: data.accessToken,
        },
        select: USER_SELECT,
      });
      return toStoredUser(user);
    },
  };
}

export function createInngestAuthEvents(sender: {
  send: (event: {
    name: "auth/user.created";
    data: { userId: string };
  }) => Promise<unknown>;
}): AuthEventPort {
  return {
    async userCreated(payload: { userId: string }): Promise<void> {
      await sender.send({
        name: "auth/user.created",
        data: { userId: payload.userId },
      });
    },
  };
}
