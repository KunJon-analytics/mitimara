import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildBountyFundedNotice,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";
import {
  buildEventId,
  floorToStroops,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
} from "@/lib/payments/rules";
import {
  createSimulatedStepPort,
  createTestPaymentHarness,
  type InMemoryBounty,
} from "@/lib/payments/testing";
import type { StoredPayment } from "@/lib/payments/types";
import {
  createPaymentWorkers,
  paymentStepId,
} from "@/lib/payments/workers";
import {
  NOW,
  makeStoredPayment,
  makeWorkerBounty,
  names,
} from "./fixtures";

describe("PaymentWorkers.afterCompletion", () => {
  function setup(payment: StoredPayment) {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments: [payment] },
    });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });
    return { harness, workers, steps };
  }

  it.each(["DONATE", "SUBSCRIBE"])(
    "emits deduplicated pots/balance-updated + TG broadcast for %s",
    async (type) => {
      const { harness, workers, steps } = setup(
        makeStoredPayment({ type, status: "COMPLETED", txId: "aa11", amount: 12.5 }),
      );

      await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });

      expect(steps.emitted).toEqual([
        {
          id: buildEventId.potsUpdatedForPayment("pay-1"),
          name: "pots/balance-updated",
          data: { amount: 12.5, paymentId: "pay-1" },
        },
        {
          id: buildEventId.tgPaymentCompleted("pay-1"),
          name: "notifications/telegram.post",
          data: {
            message: formatCompletedPaymentNotice(
              { amount: 12.5, type, txId: "aa11" },
              harness.config,
            ),
            type: "BROADCAST",
          },
        },
      ]);

      await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });
      expect(steps.emitted).toHaveLength(2);
      expect(harness.events.sent).toHaveLength(2);
    },
  );

  it("emits payments/bounty-deposited + TG broadcast for LOCAL_BOUNTY", async () => {
    const { workers, steps } = setup(
      makeStoredPayment({ type: "LOCAL_BOUNTY", purposeId: "bounty-1", status: "COMPLETED", txId: "aa11" }),
    );

    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.bountyDeposited("pay-1"),
        name: "payments/bounty-deposited",
        data: { localHuntId: "bounty-1", paymentId: "pay-1" },
      },
      {
        id: buildEventId.tgPaymentCompleted("pay-1"),
        name: "notifications/telegram.post",
        data: { message: expect.stringContaining("Local Bounty Deposit"), type: "BROADCAST" },
      },
    ]);
  });

  it("ignores CLAIM_REWARD / POINTS_EXCHANGE app-to-user rows beyond the TG notice", async () => {
    const { workers, steps } = setup(
      makeStoredPayment({ type: "CLAIM_REWARD", status: "COMPLETED", txId: "aa11" }),
    );
    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });
    expect(names(steps.emitted)).toEqual(["notifications/telegram.post"]);
  });

  it.each([
    ["missing", null],
    ["uncompleted", makeStoredPayment({ status: "INITIALIZED", txId: "aa11" })],
    ["cancelled", makeStoredPayment({ status: "CANCELLED", txId: "aa11" })],
    ["refunded", makeStoredPayment({ status: "COMPLETED", txId: "aa11", isRefunded: true })],
  ] as const)("ignores a %s row", async (_label, payment) => {
    const harness = createTestPaymentHarness({ seed: { payments: payment ? [payment] : [] } });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: false });
    expect(steps.emitted).toEqual([]);
    expect(steps.runCounts).toEqual({ [paymentStepId.afterCompletion.load("pay-1")]: 1 });
  });
});

describe("PaymentWorkers.finishDeposit", () => {
  function setup(options: { bounty?: InMemoryBounty | null; geocoder?: "ok" | "null" | "throw" } = {}) {
    const bounty = options.bounty === null ? undefined : (options.bounty ?? makeWorkerBounty());
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: bounty ? { bounties: [bounty] } : {},
    });
    harness.geocoder.setLocation("Nairobi, Kenya");
    if (options.geocoder === "null") harness.geocoder.setLocation(null);
    if (options.geocoder === "throw") harness.geocoder.failNext(new Error("locationiq down"));
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });
    return { harness, workers, steps, bounty };
  }

  function expectedFundedNotify(bounty: InMemoryBounty) {
    const notifications = [
      buildBountyFundedNotice({
        userId: bounty.creatorId,
        localBountyId: bounty.id,
        title: bounty.title,
        totalBounty: bounty.totalBounty,
        endDate: bounty.endDate,
      }),
    ];
    return {
      id: buildUserNotifyEventId(`bounty-funded:${bounty.id}`, notifications),
      name: "notifications/user.notify",
      data: { notifications },
    };
  }

  it("never increments bountyClaimed, updates location, and emits deduplicated tax pot + broadcast", async () => {
    const { harness, workers, steps, bounty } = setup();
    const tax = floorToStroops(bounty!.totalBounty * harness.config.localBountyTax);

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: true, location: "Nairobi, Kenya" });

    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      bountyClaimed: 10,
      location: "Nairobi, Kenya",
    });
    expect(harness.geocoder.calls).toEqual([{ latitude: -1.2921, longitude: 36.8219 }]);

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.potsUpdatedForBountyTax("pay-1"),
        name: "pots/balance-updated",
        data: { amount: tax, paymentId: "pay-1" },
      },
      {
        id: buildEventId.tgBountyDeposited("pay-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatBountyDepositNotice(
            { ...bounty!, location: null },
            "Nairobi, Kenya",
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
      expectedFundedNotify(bounty!),
    ]);
    expect(tax).toBeGreaterThan(0);

    await workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps);
    expect(steps.emitted).toHaveLength(3);
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(10);
  });

  it.each(["null", "throw"] as const)(
    "keeps location null and still emits tax pot + broadcast when the geocoder yields %s",
    async (mode) => {
      const { harness, workers, steps, bounty } = setup({ geocoder: mode });
      const tax = floorToStroops(bounty!.totalBounty * harness.config.localBountyTax);

      await expect(
        workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
      ).resolves.toEqual({ handled: true, location: null });

      expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
        bountyClaimed: 10,
        location: null,
      });
      expect(steps.emitted).toEqual([
        {
          id: buildEventId.potsUpdatedForBountyTax("pay-1"),
          name: "pots/balance-updated",
          data: { amount: tax, paymentId: "pay-1" },
        },
        {
          id: buildEventId.tgBountyDeposited("pay-1"),
          name: "notifications/telegram.post",
          data: { message: expect.stringContaining("Unknown"), type: "BROADCAST" },
        },
        expectedFundedNotify(bounty!),
      ]);
    },
  );

  it("keeps an existing stored location when the geocoder returns null", async () => {
    const { harness, workers, steps } = setup({
      bounty: makeWorkerBounty({ location: "Kiambu" }),
      geocoder: "null",
    });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: true, location: null });
    expect(harness.stores.bounties.get("bounty-1")?.location).toBe("Kiambu");
    expect(steps.emitted[1]?.data).toMatchObject({ message: expect.stringContaining("Kiambu") });
  });

  it("ignores a mismatched (localBountyId, paymentId) pair without geocoding or emitting", async () => {
    const { harness, workers, steps } = setup({ bounty: makeWorkerBounty({ paymentId: "pay-other" }) });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: false, location: null });

    expect(harness.geocoder.calls).toEqual([]);
    expect(steps.emitted).toEqual([]);
    expect(harness.stores.bounties.get("bounty-1")?.location).toBeNull();
  });

  it("ignores an unknown bounty", async () => {
    const { workers, steps } = setup({ bounty: null });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: false, location: null });
    expect(steps.emitted).toEqual([]);
  });

  it("floors the bounty tax to stroops", async () => {
    const { harness, workers, steps } = setup({ bounty: makeWorkerBounty({ totalBounty: 29.99 }) });

    await workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps);

    const [taxEvent] = steps.emitted;
    expect(taxEvent).toEqual({
      id: buildEventId.potsUpdatedForBountyTax("pay-1"),
      name: "pots/balance-updated",
      data: {
        amount: floorToStroops(29.99 * harness.config.localBountyTax),
        paymentId: "pay-1",
      },
    });
    expect(taxEvent?.name === "pots/balance-updated" && taxEvent.data.amount).toBe(2.999);
  });
});

describe("workers module hygiene", () => {
  it("does not import env-bound modules at runtime", () => {
    const dir = join(process.cwd(), "lib/payments/workers");
    const files = readdirSync(dir).filter((entry) => entry.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source).not.toMatch(
        /from\s+"@(\/env\.mjs|\/lib\/prisma|\/inngest\/client|\/lib\/auth\/index)"/,
      );
      expect(source).not.toMatch(/from\s+"next\//);
      expect(source).not.toMatch(/\.catch\(/);
    }
  });
});
