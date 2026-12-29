import { describe, expect, it } from "vitest";

import { STARTER_POINTS } from "@/config/rules";
import {
  buildEventId,
  formatExchangeCreatedNotice,
} from "@/lib/payments/rules";
import {
  createSimulatedStepPort,
  createTestPaymentHarness,
  type InMemoryExchange,
  type InMemoryUser,
} from "@/lib/payments/testing";
import {
  PAYOUT_CONCURRENCY,
  createPaymentWorkers,
} from "@/lib/payments/workers";
import {
  NOW,
  makeWorkerExchange,
  makeWorkerUser,
} from "./fixtures";

describe("PAYOUT_CONCURRENCY", () => {
  it("serializes app-to-user payouts", () => {
    expect(PAYOUT_CONCURRENCY).toEqual({ limit: 1 });
  });
});

describe("PaymentWorkers.settleExchange", () => {
  function setup(overrides: {
    user?: InMemoryUser;
    exchange?: InMemoryExchange;
    potBalance?: number;
  }) {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [overrides.user ?? makeWorkerUser()],
        exchanges: [overrides.exchange ?? makeWorkerExchange()],
      },
    });
    harness.stores.setPotBalance(overrides.potBalance ?? 50);
    const workers = createPaymentWorkers(harness.deps);
    return { harness, workers };
  }

  it("debits mid-flight points, decrements the pot, and emits deduplicated payout + DEV_MODE notice", async () => {
    const { harness, workers } = setup({});
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "payment_created",
    });

    expect(harness.stores.users.get("user-1")?.points).toBe(100);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(45);
    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("PAYMENT_CREATED");

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.appToUser("POINTS_EXCHANGE", "ex-1"),
        name: "payments/app-to-user",
        data: {
          amount: 5,
          memo: "MitiMara Legacy Points Exchange Payout",
          purpose: "ex-1",
          type: "POINTS_EXCHANGE",
          uid: "uid-1",
        },
      },
      {
        id: buildEventId.tgExchangeCreated("ex-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatExchangeCreatedNotice(
            { id: "ex-1", username: "alice", pointsTraded: 100, amount: 5 },
            harness.config,
          ),
          type: "DEV_MODE",
        },
      },
    ]);

    // Replay: nothing re-emitted, nothing re-debited.
    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "payment_created",
    });
    expect(steps.emitted).toHaveLength(2);
    expect(harness.stores.users.get("user-1")?.points).toBe(100);
  });

  it("denies with zero debits and zero events when points were spent mid-flight", async () => {
    const { harness, workers } = setup({
      user: makeWorkerUser({ points: STARTER_POINTS + 100 - 1 }),
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "denied",
    });

    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("DENIED");
    expect(harness.stores.users.get("user-1")?.points).toBe(STARTER_POINTS + 99);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(50);
    expect(steps.emitted).toEqual([]);
    expect(harness.events.sent).toEqual([]);
  });

  it("denies with zero debits and zero events when the pot is short", async () => {
    const { harness, workers } = setup({ potBalance: 4.99 });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "denied",
    });

    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("DENIED");
    expect(harness.stores.users.get("user-1")?.points).toBe(200);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(4.99);
    expect(steps.emitted).toEqual([]);
  });

  it.each(["PAYMENT_CREATED", "DENIED"] as const)(
    "ignores an exchange already %s",
    async (status) => {
      const { harness, workers } = setup({ exchange: makeWorkerExchange({ status }) });
      const steps = createSimulatedStepPort({ events: harness.events });

      await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
        outcome: "ignored",
      });

      expect(harness.stores.users.get("user-1")?.points).toBe(200);
      expect(steps.emitted).toEqual([]);
    },
  );

  it("ignores an unknown exchange", async () => {
    const harness = createTestPaymentHarness({ seed: {} });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort();

    await expect(workers.settleExchange("missing", steps)).resolves.toEqual({
      outcome: "ignored",
    });
    expect(steps.emitted).toEqual([]);
  });
});
