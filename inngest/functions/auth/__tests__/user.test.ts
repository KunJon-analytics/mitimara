import { beforeEach, describe, expect, it, vi } from "vitest";

type FakeUser = {
  id: string;
  username: string;
  referrer: string | null;
  noOfReferrals: number;
};

const ctx = vi.hoisted(() => {
  const users = new Map<string, FakeUser>();
  const createFunction = vi.fn((config: unknown, handler: unknown) => ({
    config,
    handler,
  }));
  let referralWrites = 0;
  let referrerLocks = 0;

  const tx = {
    user: {
      async findUnique(args: { where: { id: string } }) {
        const user = users.get(args.where.id);
        return user ? { ...user } : null;
      },
      async findFirst(args: { where: { username: string } }) {
        for (const user of users.values()) {
          if (user.username === args.where.username) {
            return { ...user };
          }
        }
        return null;
      },
      async count(args: { where: { referrer: string } }) {
        let count = 0;
        for (const user of users.values()) {
          if (user.referrer === args.where.referrer) {
            count += 1;
          }
        }
        return count;
      },
      async update(args: {
        where: { id: string };
        data: {
          referrer?: string | null;
          noOfReferrals?: number | { increment: number };
        };
      }) {
        const user = users.get(args.where.id);
        if (!user) {
          throw new Error(`missing user ${args.where.id}`);
        }
        if (args.data.referrer !== undefined) {
          user.referrer = args.data.referrer;
        }
        if (typeof args.data.noOfReferrals === "number") {
          user.noOfReferrals = args.data.noOfReferrals;
        } else if (args.data.noOfReferrals !== undefined) {
          referrerLocks += 1;
          user.noOfReferrals += args.data.noOfReferrals.increment;
        }
        return { ...user };
      },
      async updateMany(args: {
        where: { id: string; noOfReferrals?: { lt: number } };
        data: { noOfReferrals?: number };
      }) {
        const user = users.get(args.where.id);
        if (!user) {
          return { count: 0 };
        }
        const lt = args.where.noOfReferrals?.lt;
        if (typeof lt === "number" && !(user.noOfReferrals < lt)) {
          return { count: 0 };
        }
        if (typeof args.data.noOfReferrals === "number") {
          user.noOfReferrals = args.data.noOfReferrals;
          referralWrites += 1;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };

  return {
    users,
    createFunction,
    get referralWrites() {
      return referralWrites;
    },
    resetStats() {
      referralWrites = 0;
      referrerLocks = 0;
    },
    get referrerLocks() {
      return referrerLocks;
    },
    prisma: {
      $transaction: async <T>(fn: (client: typeof tx) => Promise<T>): Promise<T> =>
        fn(tx),
    },
  };
});

vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: ctx.createFunction,
  },
}));

vi.mock("@/lib/prisma", () => ({
  default: ctx.prisma,
}));

import { userCreatedEvent } from "@/inngest/functions/auth/user";

type HandlerStep = {
  run: <T>(id: string, fn: () => Promise<T>) => Promise<T>;
  sendEvent: (id: string, event: unknown) => Promise<void>;
};

type Handler = (args: {
  event: { data: { userId: string } };
  step: HandlerStep;
}) => Promise<{ message: string }>;

const handler = (
  userCreatedEvent as unknown as { handler: Handler }
).handler;

function seedUser(user: Partial<FakeUser> & { id: string; username: string }) {
  const full: FakeUser = {
    referrer: null,
    noOfReferrals: 0,
    ...user,
  };
  ctx.users.set(full.id, full);
  return full;
}

describe("new-user-created Inngest function", () => {
  beforeEach(() => {
    ctx.users.clear();
    ctx.resetStats();
  });

  it("syncs referral state in one idempotent step and sends one Telegram event", async () => {
    seedUser({ id: "new-user", username: "newbie", referrer: "alice" });
    seedUser({ id: "alice", username: "alice", noOfReferrals: 0 });

    const runIds: string[] = [];
    let sendEventCalls = 0;
    const step: HandlerStep = {
      async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
        runIds.push(id);
        return fn();
      },
      async sendEvent() {
        sendEventCalls += 1;
      },
    };

    const first = await handler({
      event: { data: { userId: "new-user" } },
      step,
    });

    expect(first.message).toContain("newbie");
    expect(runIds).toEqual(["sync-new-user-referral"]);
    expect(sendEventCalls).toBe(1);
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(1);
    expect(ctx.referralWrites).toBe(1);
    expect(ctx.referrerLocks).toBe(1);

    // Replaying the step logic after partial progress must not double count:
    // the derived count is unchanged, so the guarded update writes 0 rows.
    const replay = await handler({
      event: { data: { userId: "new-user" } },
      step,
    });
    expect(replay.message).toContain("newbie");
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(1);
    expect(ctx.referralWrites).toBe(1);
  });

  it("advances the referrer count atomically for each new referred user and never lowers it", async () => {
    seedUser({ id: "new-a", username: "new-a", referrer: "alice" });
    seedUser({ id: "alice", username: "alice", noOfReferrals: 0 });
    const step: HandlerStep = {
      async run<T>(_id: string, fn: () => Promise<T>): Promise<T> {
        return fn();
      },
      async sendEvent() {},
    };

    await handler({ event: { data: { userId: "new-a" } }, step });
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(1);

    seedUser({ id: "new-b", username: "new-b", referrer: "alice" });
    await handler({ event: { data: { userId: "new-b" } }, step });
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(2);
    expect(ctx.referralWrites).toBe(2);

    // A stored count ahead of the derived rows (e.g. legacy data) is preserved.
    ctx.users.get("alice")!.noOfReferrals = 5;
    await handler({ event: { data: { userId: "new-b" } }, step });
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(5);
    expect(ctx.referralWrites).toBe(2);
  });

  it("clears a missing referrer and returns early for an unknown user", async () => {
    seedUser({ id: "new-user", username: "newbie", referrer: "ghost" });
    let sendEventCalls = 0;
    const step: HandlerStep = {
      async run<T>(_id: string, fn: () => Promise<T>): Promise<T> {
        return fn();
      },
      async sendEvent() {
        sendEventCalls += 1;
      },
    };

    await handler({ event: { data: { userId: "new-user" } }, step });
    expect(ctx.users.get("new-user")?.referrer).toBeNull();
    expect(sendEventCalls).toBe(1);

    const missing = await handler({
      event: { data: { userId: "does-not-exist" } },
      step,
    });
    expect(missing).toEqual({ message: "Invalid User Id" });
    expect(sendEventCalls).toBe(1);
  });
});
