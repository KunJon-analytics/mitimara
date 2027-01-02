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
        data: { referrer?: string | null; noOfReferrals?: number };
      }) {
        const user = users.get(args.where.id);
        if (!user) {
          throw new Error(`missing user ${args.where.id}`);
        }
        if (args.data.referrer !== undefined) {
          user.referrer = args.data.referrer;
        }
        if (args.data.noOfReferrals !== undefined) {
          user.noOfReferrals = args.data.noOfReferrals;
        }
        return { ...user };
      },
    },
  };

  return {
    users,
    createFunction,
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

    // Replaying the step logic after partial progress must not double count.
    const replay = await handler({
      event: { data: { userId: "new-user" } },
      step,
    });
    expect(replay.message).toContain("newbie");
    expect(ctx.users.get("alice")?.noOfReferrals).toBe(1);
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
