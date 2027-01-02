import { describe, expect, it, vi } from "vitest";

import {
  createTestPaymentHarness,
  type FakePiPlatform,
  type InMemoryHexAdoption,
  type InMemoryTreeAdoption,
} from "@/lib/payments/testing";
import {
  PaymentPortError,
  type PiPlatformPort,
  type PiPaymentSnapshot,
} from "@/lib/payments/types";
import { createPaymentWorkers } from "@/lib/payments/workers";
import {
  CONSECUTIVE_UNAVAILABLE_LIMIT,
  PURGE_404_GRACE_HOURS,
  STALE_U2A_BATCH_SIZE,
  STALE_U2A_THRESHOLD_HOURS,
  reconcileStaleInitializedU2A,
} from "@/lib/payments/workers/reconcile-stale-u2a";
import {
  CALLER,
  HORIZON_URL,
  NOW,
  completionHarness,
  daysAgo,
  makeBounty,
  makePiPayment,
  makeStoredPayment,
} from "./fixtures";

const VALID_RES8 = "882a100d29fffff";

function makeTreeAdoption(
  overrides: Partial<InMemoryTreeAdoption> = {},
): InMemoryTreeAdoption {
  return {
    id: "adoption-1",
    paymentId: null,
    status: "PENDING",
    adopterUserId: CALLER.id,
    treeId: "tree-1",
    amountPi: 2,
    potSharePi: 0.2,
    escrowSharePi: 1.8,
    dedication: "For the canopy",
    createdAt: NOW,
    activatedAt: null,
    tree: {
      id: "tree-1",
      planterId: "planter-1",
      status: "ESTABLISHED",
      isAuthentic: true,
      archivedAt: null,
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    },
    ...overrides,
  };
}

function makeHexAdoption(
  overrides: Partial<InMemoryHexAdoption> = {},
): InMemoryHexAdoption {
  return {
    id: "hex-adoption-1",
    paymentId: null,
    status: "PENDING",
    adopterUserId: CALLER.id,
    h3Res8: VALID_RES8,
    amountPi: 10,
    dedication: "Guardian of the block",
    badgeActive: false,
    createdAt: NOW,
    activatedAt: null,
    ...overrides,
  };
}

function scriptedPiPlatform(input: {
  getPayment: (paymentId: string) => Promise<PiPaymentSnapshot>;
  cancel?: (paymentId: string) => Promise<void>;
}): FakePiPlatform {
  const platform: PiPlatformPort = {
    getPayment: vi.fn(input.getPayment),
    approve: vi.fn(async () => {}),
    complete: vi.fn(async () => {}),
    cancel: vi.fn(input.cancel ?? (async () => {})),
  };
  return platform as unknown as FakePiPlatform;
}

function failedSummary(scanned: number, overrides: Record<string, number> = {}) {
  return {
    scanned,
    completed: 0,
    alreadyCompleted: 0,
    cancelled: 0,
    cancelledNotFound: 0,
    deferred: 0,
    failed: 0,
    ...overrides,
  };
}

describe("reconcileStaleInitializedU2A", () => {
  it("exports the bounded fail-closed defaults and wires PaymentWorkers", () => {
    expect(STALE_U2A_THRESHOLD_HOURS).toBe(24);
    expect(PURGE_404_GRACE_HOURS).toBe(72);
    expect(STALE_U2A_BATCH_SIZE).toBe(25);
    expect(CONSECUTIVE_UNAVAILABLE_LIMIT).toBe(3);

    const harness = createTestPaymentHarness({ now: NOW });
    const workers = createPaymentWorkers(harness.deps);
    expect(typeof workers.reconcileStaleInitializedU2A).toBe("function");
  });

  it("auto-completes a stale INITIALIZED payment that was paid on-chain and never cancels it", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-paid",
        type: "DONATE",
        amount: 10,
        purposeId: CALLER.id,
        createdAt: daysAgo(2),
      },
    });
    const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");
    const recover = vi.spyOn(harness.settlement, "recoverIncomplete");

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(1, { completed: 1 }));
    expect(recover).toHaveBeenCalledWith("pay-paid");
    expect(cancelLocal).not.toHaveBeenCalled();
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(0);
    expect(harness.stores.payments.get("pay-paid")?.status).toBe("COMPLETED");
  });

  it("counts alreadyCompleted when recoverIncomplete reports an already completed payment", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-already",
            type: "DONATE",
            purposeId: CALLER.id,
            createdAt: daysAgo(2),
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-already",
        type: "DONATE",
        purposeId: CALLER.id,
        transaction: { txid: "abc123", verified: true, txUrl: HORIZON_URL },
      }),
    );
    const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");
    const settlement = {
      recoverIncomplete: vi.fn(async () => ({
        ok: true as const,
        paymentId: "pay-already",
        outcome: "already_completed" as const,
      })),
    };

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(1, { alreadyCompleted: 1 }));
    expect(settlement.recoverIncomplete).toHaveBeenCalledWith("pay-already");
    expect(cancelLocal).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "ADOPT_TREE",
      paymentId: "pay-tree",
      purposeId: "adoption-1",
      seed: { treeAdoptions: [makeTreeAdoption()] },
      adoptionStatus: (harness: ReturnType<typeof createTestPaymentHarness>) =>
        harness.stores.treeAdoptions.get("adoption-1")?.status,
    },
    {
      label: "ADOPT_HEX",
      paymentId: "pay-hex",
      purposeId: "hex-adoption-1",
      seed: { hexAdoptions: [makeHexAdoption()] },
      adoptionStatus: (harness: ReturnType<typeof createTestPaymentHarness>) =>
        harness.stores.hexAdoptions.get("hex-adoption-1")?.status,
    },
  ])(
    "cancels abandoned $label on Pi, the payment row, and its linked PENDING adoption",
    async ({ label, paymentId, purposeId, seed, adoptionStatus }) => {
      const amount = label === "ADOPT_HEX" ? 10 : 2;
      const harness = createTestPaymentHarness({
        now: NOW,
        seed: {
          ...seed,
          payments: [
            makeStoredPayment({
              paymentId,
              type: label,
              amount,
              purposeId,
              status: "INITIALIZED",
              createdAt: daysAgo(2),
            }),
          ],
        },
      });
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId,
          type: label,
          amount,
          purposeId,
          transaction: null,
        }),
      );
      const recover = vi.spyOn(harness.settlement, "recoverIncomplete");

      const result = await reconcileStaleInitializedU2A(
        { ...harness.deps, settlement: harness.settlement },
        { now: NOW },
      );

      expect(result).toEqual(failedSummary(1, { cancelled: 1 }));
      expect(recover).toHaveBeenCalledWith(paymentId);
      expect(
        harness.piPlatform.calls.filter((call) => call.method === "cancel"),
      ).toEqual([{ method: "cancel", paymentId }]);
      expect(harness.stores.payments.get(paymentId)?.status).toBe("CANCELLED");
      expect(adoptionStatus(harness)).toBe("CANCELLED");
    },
  );

  it("cancels an abandoned LOCAL_BOUNTY payment row without touching the bounty", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-bounty",
            type: "LOCAL_BOUNTY",
            amount: 10,
            purposeId: "bounty-1",
            status: "INITIALIZED",
            createdAt: daysAgo(2),
          }),
        ],
        bounties: [
          makeBounty({
            id: "bounty-1",
            paymentId: null,
            bountyClaimed: 0,
            creatorId: CALLER.id,
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
        transaction: null,
      }),
    );

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(1, { cancelled: 1 }));
    expect(harness.stores.payments.get("pay-bounty")?.status).toBe("CANCELLED");
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: null,
      bountyClaimed: 0,
    });
  });

  it.each(["conflict", "not_found"] as const)(
    "re-verifies Pi once after a cancel %s race and cancels locally only when confirmed cancelled",
    async (failureReason) => {
      const snapshot = (overrides: Partial<PiPaymentSnapshot> = {}) =>
        makePiPayment({
          paymentId: "pay-race",
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
          ...overrides,
        });
      const getPayment = vi
        .fn<PiPlatformPort["getPayment"]>()
        .mockResolvedValueOnce(snapshot())
        .mockResolvedValueOnce(snapshot())
        .mockResolvedValueOnce(
          snapshot({
            status: {
              developerApproved: false,
              transactionVerified: false,
              developerCompleted: false,
              cancelled: true,
              userCancelled: false,
            },
          }),
        );
      const piPlatform = scriptedPiPlatform({
        getPayment,
        cancel: async () => {
          throw new PaymentPortError("pi_platform", failureReason);
        },
      });
      const harness = createTestPaymentHarness({
        now: NOW,
        piPlatform,
        seed: {
          payments: [
            makeStoredPayment({
              paymentId: "pay-race",
              type: "DONATE",
              purposeId: CALLER.id,
              status: "INITIALIZED",
              createdAt: daysAgo(2),
            }),
          ],
        },
      });
      const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");

      const result = await reconcileStaleInitializedU2A(
        { ...harness.deps, settlement: harness.settlement },
        { now: NOW },
      );

      expect(result).toEqual(failedSummary(1, { cancelled: 1 }));
      expect(getPayment).toHaveBeenCalledTimes(3);
      expect(cancelLocal).toHaveBeenCalledTimes(1);
      expect(cancelLocal).toHaveBeenCalledWith("pay-race");
      expect(harness.stores.payments.get("pay-race")?.status).toBe("CANCELLED");
    },
  );

  it.each([
    {
      label: "is still uncancelled",
      finalSnapshot: makePiPayment({
        paymentId: "pay-race",
        type: "DONATE",
        purposeId: CALLER.id,
        transaction: null,
      }),
    },
    {
      label: "has an on-chain transaction",
      finalSnapshot: makePiPayment({
        paymentId: "pay-race",
        type: "DONATE",
        purposeId: CALLER.id,
        transaction: { txid: "abc123", verified: true, txUrl: HORIZON_URL },
        status: { cancelled: true, userCancelled: true },
      }),
    },
  ])(
    "leaves the row INITIALIZED and fails closed when cancel-race re-check $label",
    async ({ finalSnapshot }) => {
      const baseSnapshot = makePiPayment({
        paymentId: "pay-race",
        type: "DONATE",
        purposeId: CALLER.id,
        transaction: null,
      });
      const getPayment = vi
        .fn<PiPlatformPort["getPayment"]>()
        .mockResolvedValueOnce(baseSnapshot)
        .mockResolvedValueOnce(baseSnapshot)
        .mockResolvedValueOnce(finalSnapshot);
      const piPlatform = scriptedPiPlatform({
        getPayment,
        cancel: async () => {
          throw new PaymentPortError("pi_platform", "conflict");
        },
      });
      const harness = createTestPaymentHarness({
        now: NOW,
        piPlatform,
        seed: {
          payments: [
            makeStoredPayment({
              paymentId: "pay-race",
              type: "DONATE",
              purposeId: CALLER.id,
              status: "INITIALIZED",
              createdAt: daysAgo(2),
            }),
          ],
        },
      });
      const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await reconcileStaleInitializedU2A(
        { ...harness.deps, settlement: harness.settlement },
        { now: NOW },
      );

      warn.mockRestore();
      expect(result).toEqual(failedSummary(1, { failed: 1 }));
      expect(getPayment).toHaveBeenCalledTimes(3);
      expect(cancelLocal).not.toHaveBeenCalled();
      expect(harness.stores.payments.get("pay-race")?.status).toBe(
        "INITIALIZED",
      );
    },
  );

  it.each([
    {
      label: "older than 72h",
      createdAt: daysAgo(4),
      expected: failedSummary(1, { cancelledNotFound: 1 }),
      status: "CANCELLED",
    },
    {
      label: "exactly 72h old",
      createdAt: daysAgo(3),
      expected: failedSummary(1, { cancelledNotFound: 1 }),
      status: "CANCELLED",
    },
    {
      label: "younger than 72h",
      createdAt: daysAgo(2),
      expected: failedSummary(1, { deferred: 1 }),
      status: "INITIALIZED",
    },
  ])(
    "handles a Pi 404 for a row $label by local cancel vs deferral",
    async ({ createdAt, expected, status }) => {
      const harness = createTestPaymentHarness({
        now: NOW,
        seed: {
          payments: [
            makeStoredPayment({
              paymentId: "pay-404",
              type: "DONATE",
              purposeId: CALLER.id,
              status: "INITIALIZED",
              createdAt,
            }),
          ],
        },
      });
      const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");

      const result = await reconcileStaleInitializedU2A(
        { ...harness.deps, settlement: harness.settlement },
        { now: NOW },
      );

      expect(result).toEqual(expected);
      expect(cancelLocal).toHaveBeenCalledTimes(
        status === "CANCELLED" ? 1 : 0,
      );
      expect(harness.stores.payments.get("pay-404")?.status).toBe(status);
    },
  );

  it("fails closed on unavailable Pi errors and resets the consecutive counter on a non-unavailable result", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-1",
            createdAt: daysAgo(10),
          }),
          makeStoredPayment({
            paymentId: "pay-2",
            createdAt: daysAgo(9),
          }),
          makeStoredPayment({
            paymentId: "pay-3",
            createdAt: daysAgo(8),
          }),
          makeStoredPayment({
            paymentId: "pay-4",
            createdAt: daysAgo(7),
          }),
          makeStoredPayment({
            paymentId: "pay-5",
            createdAt: daysAgo(6),
          }),
        ],
      },
    });
    const unavailable = new Set(["pay-1", "pay-2", "pay-4", "pay-5"]);
    const getPayment = vi.fn(async (paymentId: string) => {
      if (unavailable.has(paymentId)) {
        throw new PaymentPortError("pi_platform", "unavailable");
      }
      throw new PaymentPortError("pi_platform", "not_found");
    });
    harness.deps.piPlatform = scriptedPiPlatform({ getPayment });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    warn.mockRestore();
    error.mockRestore();
    expect(result).toEqual(
      failedSummary(5, { failed: 4, cancelledNotFound: 1 }),
    );
    expect(getPayment).toHaveBeenCalledTimes(5);
    for (const paymentId of ["pay-1", "pay-2", "pay-4", "pay-5"]) {
      expect(harness.stores.payments.get(paymentId)?.status).toBe(
        "INITIALIZED",
      );
    }
  });

  it("breaks early after three consecutive unavailable errors and returns partial counts", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: Array.from({ length: 5 }, (_, index) =>
          makeStoredPayment({
            paymentId: `pay-${index + 1}`,
            createdAt: daysAgo(10 - index),
          }),
        ),
      },
    });
    const getPayment = vi.fn<PiPlatformPort["getPayment"]>(async () => {
      throw new PaymentPortError("pi_platform", "unavailable");
    });
    harness.deps.piPlatform = scriptedPiPlatform({ getPayment });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    error.mockRestore();
    warn.mockRestore();
    expect(result).toEqual(failedSummary(3, { failed: 3 }));
    expect(getPayment).toHaveBeenCalledTimes(3);
    expect(getPayment.mock.calls.map(([paymentId]) => paymentId)).toEqual([
      "pay-1",
      "pay-2",
      "pay-3",
    ]);
    for (const paymentId of ["pay-1", "pay-2", "pay-3", "pay-4", "pay-5"]) {
      expect(harness.stores.payments.get(paymentId)?.status).toBe(
        "INITIALIZED",
      );
    }
  });

  it("breaks early after three consecutive unavailable cancel outcomes even when getPayment snapshots succeed", async () => {
    const payments = Array.from({ length: 5 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${index + 1}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: daysAgo(10 - index),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    for (const payment of payments) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }
    for (let index = 0; index < 3; index += 1) {
      harness.piPlatform.failNext(
        "cancel",
        new PaymentPortError("pi_platform", "unavailable"),
      );
    }
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    warn.mockRestore();
    error.mockRestore();
    expect(result).toEqual(failedSummary(3, { failed: 3 }));
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toEqual([
      { method: "cancel", paymentId: "pay-1" },
      { method: "cancel", paymentId: "pay-2" },
      { method: "cancel", paymentId: "pay-3" },
    ]);
    for (const payment of payments) {
      expect(harness.stores.payments.get(payment.paymentId)?.status).toBe(
        "INITIALIZED",
      );
    }
  });

  it.each([
    {
      label: "paid branch 503 outcome",
      transaction: { txid: "abc123", verified: true, txUrl: HORIZON_URL },
    },
    {
      label: "abandoned branch 503 outcome",
      transaction: null,
    },
  ])(
    "breaks early after three consecutive unavailable recoverIncomplete $label",
    async ({ transaction }) => {
      const payments = Array.from({ length: 5 }, (_, index) =>
        makeStoredPayment({
          paymentId: `pay-${index + 1}`,
          type: "DONATE",
          purposeId: CALLER.id,
          status: "INITIALIZED",
          createdAt: daysAgo(10 - index),
        }),
      );
      const harness = createTestPaymentHarness({
        now: NOW,
        seed: { payments },
      });
      for (const payment of payments) {
        harness.piPlatform.setPayment(
          makePiPayment({
            paymentId: payment.paymentId,
            type: "DONATE",
            purposeId: CALLER.id,
            transaction,
          }),
        );
      }
      const settlement = {
        recoverIncomplete: vi.fn(async () => ({
          ok: false as const,
          failure: "provider_unavailable" as const,
          status: 503 as const,
          message: "Pi unavailable",
          retryable: true,
        })),
      };
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await reconcileStaleInitializedU2A(
        { ...harness.deps, settlement },
        { now: NOW },
      );

      warn.mockRestore();
      error.mockRestore();
      expect(result).toEqual(failedSummary(3, { failed: 3 }));
      expect(settlement.recoverIncomplete).toHaveBeenCalledTimes(3);
      for (const payment of payments) {
        expect(harness.stores.payments.get(payment.paymentId)?.status).toBe(
          "INITIALIZED",
        );
      }
    },
  );

  it("breaks early after three consecutive thrown unavailable recoverIncomplete errors", async () => {
    const payments = Array.from({ length: 5 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${index + 1}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: daysAgo(10 - index),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    for (const payment of payments) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }
    const settlement = {
      recoverIncomplete: vi.fn(async () => {
        throw new PaymentPortError("pi_platform", "unavailable");
      }),
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement },
      { now: NOW },
    );

    warn.mockRestore();
    error.mockRestore();
    expect(result).toEqual(failedSummary(3, { failed: 3 }));
    expect(settlement.recoverIncomplete).toHaveBeenCalledTimes(3);
  });

  it("breaks early after three consecutive unavailable race-recheck failures", async () => {
    const payments = Array.from({ length: 5 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${index + 1}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: daysAgo(10 - index),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    const snapshots = new Map(
      payments.map((payment) => [
        payment.paymentId,
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      ]),
    );
    const getPayment = vi.fn<PiPlatformPort["getPayment"]>(
      async (paymentId) => {
        const calls = getPayment.mock.calls.filter(
          ([id]) => id === paymentId,
        ).length;
        if (calls > 1) {
          throw new PaymentPortError("pi_platform", "unavailable");
        }
        return snapshots.get(paymentId)!;
      },
    );
    harness.deps.piPlatform = scriptedPiPlatform({ getPayment });
    const settlement = {
      recoverIncomplete: vi.fn(async () => ({
        ok: false as const,
        failure: "payment_conflict" as const,
        status: 409 as const,
        message: "Payment is already cancelled",
      })),
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement },
      { now: NOW },
    );

    warn.mockRestore();
    error.mockRestore();
    expect(result).toEqual(failedSummary(3, { failed: 3 }));
    expect(getPayment).toHaveBeenCalledTimes(6);
    expect(getPayment).not.toHaveBeenCalledWith("pay-4");
    expect(settlement.recoverIncomplete).toHaveBeenCalledTimes(3);
  });

  it("resets the unavailable counter only after a non-unavailable whole-row outcome", async () => {
    const payments = Array.from({ length: 5 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${index + 1}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: daysAgo(10 - index),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    for (const payment of payments) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }
    const settlement = {
      recoverIncomplete: vi.fn(async (paymentId: string) => {
        if (paymentId === "pay-3") {
          return {
            ok: true as const,
            paymentId,
            outcome: "cancelled" as const,
          };
        }
        return {
          ok: false as const,
          failure: "provider_unavailable" as const,
          status: 503 as const,
          message: "Pi unavailable",
          retryable: true,
        };
      }),
    };
    const getPayment = vi.spyOn(harness.piPlatform, "getPayment");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement },
      { now: NOW },
    );

    warn.mockRestore();
    error.mockRestore();
    expect(result).toEqual(failedSummary(5, { failed: 4, cancelled: 1 }));
    expect(getPayment).toHaveBeenCalledTimes(5);
    expect(settlement.recoverIncomplete).toHaveBeenCalledTimes(5);
  });

  it("cancels the linked PENDING TreeAdoption when a >=72h 404 ADOPT_TREE row is cancelled locally", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        treeAdoptions: [makeTreeAdoption()],
        payments: [
          makeStoredPayment({
            paymentId: "pay-404-tree",
            type: "ADOPT_TREE",
            amount: 2,
            purposeId: "adoption-1",
            status: "INITIALIZED",
            createdAt: daysAgo(4),
          }),
        ],
      },
    });
    const cancelLocal = vi.spyOn(harness.deps.stores.payments, "cancelU2A");

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(1, { cancelledNotFound: 1 }));
    expect(cancelLocal).toHaveBeenCalledWith("pay-404-tree");
    expect(harness.stores.payments.get("pay-404-tree")?.status).toBe(
      "CANCELLED",
    );
    expect(harness.stores.treeAdoptions.get("adoption-1")?.status).toBe(
      "CANCELLED",
    );
  });

  it("fails the >=72h 404 prune when cancelU2A does not confirm local cancellation", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-404-store",
            type: "DONATE",
            purposeId: CALLER.id,
            status: "INITIALIZED",
            createdAt: daysAgo(4),
          }),
        ],
      },
    });
    vi.spyOn(harness.deps.stores.payments, "cancelU2A").mockResolvedValue(
      "completed",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    warn.mockRestore();
    expect(result).toEqual(failedSummary(1, { failed: 1 }));
  });

  it("excludes A2U payment types from reconciliation", async () => {
    const a2uTypes = [
      "EPOCH_PAYOUT",
      "CLAIM_REWARD",
      "ADOPTION_BONUS",
      "POINTS_EXCHANGE",
    ] as const;
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          ...a2uTypes.map((type, index) =>
            makeStoredPayment({
              paymentId: `pay-a2u-${index}`,
              type,
              purposeId: `purpose-${index}`,
              status: "INITIALIZED",
              createdAt: daysAgo(5 - index),
            }),
          ),
          makeStoredPayment({
            paymentId: "pay-u2a",
            type: "DONATE",
            purposeId: CALLER.id,
            status: "INITIALIZED",
            createdAt: daysAgo(2),
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-u2a",
        type: "DONATE",
        purposeId: CALLER.id,
        transaction: null,
      }),
    );
    const getPayment = vi.spyOn(harness.piPlatform, "getPayment");

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(1, { cancelled: 1 }));
    expect(getPayment.mock.calls.map(([paymentId]) => paymentId)).toEqual([
      "pay-u2a",
      "pay-u2a",
    ]);
    for (let index = 0; index < a2uTypes.length; index += 1) {
      expect(harness.stores.payments.get(`pay-a2u-${index}`)?.status).toBe(
        "INITIALIZED",
      );
    }
  });

  it("processes at most STALE_U2A_BATCH_SIZE oldest rows per run", async () => {
    const payments = Array.from({ length: 30 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${String(index).padStart(2, "0")}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000 + index * 60_000),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    for (const payment of payments) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }
    const getPayment = vi.spyOn(harness.piPlatform, "getPayment");

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW },
    );

    expect(result).toEqual(failedSummary(STALE_U2A_BATCH_SIZE, {
      cancelled: STALE_U2A_BATCH_SIZE,
    }));
    for (let index = 0; index < 25; index += 1) {
      expect(
        harness.stores.payments.get(`pay-${String(index).padStart(2, "0")}`)
          ?.status,
      ).toBe("CANCELLED");
    }
    for (let index = 25; index < 30; index += 1) {
      expect(
        harness.stores.payments.get(`pay-${String(index).padStart(2, "0")}`)
          ?.status,
      ).toBe("INITIALIZED");
    }
    expect(getPayment).not.toHaveBeenCalledWith("pay-29");
  });

  it("hard-clamps options.limit to STALE_U2A_BATCH_SIZE", async () => {
    const payments = Array.from({ length: 30 }, (_, index) =>
      makeStoredPayment({
        paymentId: `pay-${String(index).padStart(2, "0")}`,
        type: "DONATE",
        purposeId: CALLER.id,
        status: "INITIALIZED",
        createdAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000 + index * 60_000),
      }),
    );
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments },
    });
    for (const payment of payments) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: payment.paymentId,
          type: "DONATE",
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }
    const findStale = vi.spyOn(
      harness.deps.stores.payments,
      "findStaleInitializedU2A",
    );
    const getPayment = vi.spyOn(harness.piPlatform, "getPayment");

    const result = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW, limit: 100 },
    );

    expect(findStale).toHaveBeenCalledWith(
      expect.objectContaining({ limit: STALE_U2A_BATCH_SIZE }),
    );
    expect(result).toEqual(
      failedSummary(STALE_U2A_BATCH_SIZE, {
        cancelled: STALE_U2A_BATCH_SIZE,
      }),
    );
    expect(getPayment).not.toHaveBeenCalledWith("pay-29");
    for (let index = 25; index < 30; index += 1) {
      expect(
        harness.stores.payments.get(`pay-${String(index).padStart(2, "0")}`)
          ?.status,
      ).toBe("INITIALIZED");
    }
  });

  it("honors thresholdHours and limit options", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-recent",
            purposeId: CALLER.id,
            createdAt: new Date(NOW.getTime() - 12 * 60 * 60 * 1000),
          }),
          makeStoredPayment({
            paymentId: "pay-old-1",
            purposeId: CALLER.id,
            createdAt: daysAgo(4),
          }),
          makeStoredPayment({
            paymentId: "pay-old-2",
            purposeId: CALLER.id,
            createdAt: daysAgo(3),
          }),
        ],
      },
    });
    for (const paymentId of ["pay-recent", "pay-old-1", "pay-old-2"]) {
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId,
          purposeId: CALLER.id,
          transaction: null,
        }),
      );
    }

    const defaultRun = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW, limit: 1 },
    );
    expect(defaultRun).toEqual(failedSummary(1, { cancelled: 1 }));
    expect(harness.stores.payments.get("pay-old-1")?.status).toBe("CANCELLED");
    expect(harness.stores.payments.get("pay-old-2")?.status).toBe(
      "INITIALIZED",
    );

    const widened = await reconcileStaleInitializedU2A(
      { ...harness.deps, settlement: harness.settlement },
      { now: NOW, thresholdHours: 6, limit: 5 },
    );
    expect(widened).toEqual(failedSummary(2, { cancelled: 2 }));
    expect(harness.stores.payments.get("pay-recent")?.status).toBe("CANCELLED");
    expect(harness.stores.payments.get("pay-old-2")?.status).toBe("CANCELLED");
  });
});
