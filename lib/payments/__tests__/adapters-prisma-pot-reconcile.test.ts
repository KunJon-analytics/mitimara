import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  creditOpenPots,
  reconcileUncreditedPots,
} from "@/lib/payments/adapters/prisma-pot-reconcile";
import { STROOP_SCALE, floorToStroops } from "@/lib/payments/rules";

const NOW = new Date("2027-03-01T12:00:00.000Z");
const GRACE_MINUTES = 15;
const CUTOFF = new Date(NOW.getTime() - GRACE_MINUTES * 60_000);

const POTS = [
  { id: "pot-a", name: "Planter / Verifier Rewards Pot", revenueFraction: 0.6 },
  { id: "pot-b", name: "Policing Rewards Pot", revenueFraction: 0.4 },
];

function mockAsync<T>(fallback: T) {
  return vi.fn(async (...args: unknown[]): Promise<T> => {
    void args;
    return fallback;
  });
}

function createFakePrisma() {
  const delegates = {
    payment: {
      findMany: mockAsync<unknown[]>([]),
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    pot: {
      findMany: mockAsync<unknown[]>([]),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    localBounty: {
      findUnique: mockAsync<unknown>(null),
    },
    treeAdoption: {
      findUnique: mockAsync<unknown>(null),
    },
  };
  const transactionCalls: unknown[] = [];
  const $transaction = vi.fn(
    async (fn: unknown, options?: unknown): Promise<unknown> => {
      transactionCalls.push(options);
      if (typeof fn !== "function") {
        throw new Error("Expected an interactive transaction");
      }
      return (fn as (tx: typeof delegates) => Promise<unknown>)(delegates);
    },
  );
  return { ...delegates, $transaction, transactionCalls };
}

function eligiblePayment(overrides: Record<string, unknown>) {
  return {
    status: "COMPLETED",
    isRefunded: false,
    potCreditedAt: null,
    updatedAt: new Date(CUTOFF.getTime()),
    ...overrides,
  };
}

describe("reconcileUncreditedPots", () => {
  it("credits DONATE/SUBSCRIBE full amount and LOCAL_BOUNTY tax once with Serializable CAS", async () => {
    const prisma = createFakePrisma();
    prisma.payment.findMany.mockResolvedValueOnce([
      {
        paymentId: "pay-donate",
        type: "DONATE",
        amount: 10,
        purposeId: "user-1",
      },
      {
        paymentId: "pay-subscribe",
        type: "SUBSCRIBE",
        amount: 1,
        purposeId: "user-1",
      },
      {
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        amount: 29.99,
        purposeId: "bounty-1",
      },
    ]);
    prisma.payment.findUnique
      .mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-donate",
          type: "DONATE",
          amount: 10,
          purposeId: "user-1",
        }),
      )
      .mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-subscribe",
          type: "SUBSCRIBE",
          amount: 1,
          purposeId: "user-1",
        }),
      )
      .mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-bounty",
          type: "LOCAL_BOUNTY",
          amount: 29.99,
          purposeId: "bounty-1",
        }),
      );
    prisma.pot.findMany.mockResolvedValue(POTS);

    const result = await reconcileUncreditedPots(
      prisma as unknown as PrismaClient,
      {
        localBountyTax: 0.1,
        graceMinutes: GRACE_MINUTES,
        now: () => NOW,
      },
    );

    const tax = floorToStroops(29.99 * 0.1);
    expect(tax).toBe(2.999);
    expect(result.creditedCount).toBe(3);
    expect(result.skippedCount).toBe(0);
    expect(result.totalCreditedPi).toBeCloseTo(10 + 1 + tax, 7);

    expect(prisma.payment.findMany).toHaveBeenCalledWith({
      where: {
        status: "COMPLETED",
        isRefunded: false,
        potCreditedAt: null,
        type: {
          in: [
            "DONATE",
            "SUBSCRIBE",
            "LOCAL_BOUNTY",
            "ADOPT_TREE",
            "ADOPT_HEX",
          ],
        },
        updatedAt: { lte: CUTOFF },
      },
      orderBy: [{ updatedAt: "asc" }, { paymentId: "asc" }],
      take: 100,
      select: {
        paymentId: true,
        type: true,
        amount: true,
        purposeId: true,
      },
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    for (const options of prisma.transactionCalls) {
      expect(options).toEqual({ isolationLevel: "Serializable" });
    }

    for (const paymentId of ["pay-donate", "pay-subscribe", "pay-bounty"]) {
      expect(prisma.payment.updateMany).toHaveBeenCalledWith({
        where: {
          paymentId,
          status: "COMPLETED",
          isRefunded: false,
          potCreditedAt: null,
        },
        data: { potCreditedAt: NOW },
      });
    }

    expect(prisma.localBounty.findUnique).not.toHaveBeenCalled();

    expect(prisma.pot.findMany).toHaveBeenCalledTimes(3);
    expect(prisma.pot.findMany).toHaveBeenCalledWith({
      where: { isOpen: true },
      orderBy: { id: "asc" },
      select: { id: true, name: true, revenueFraction: true },
    });
    expect(prisma.pot.updateMany).toHaveBeenCalledTimes(6);
    expect(prisma.pot.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "pot-a" },
      data: { balance: { increment: 6 } },
    });
    expect(prisma.pot.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "pot-b" },
      data: { balance: { increment: 4 } },
    });

    const updateCalls = prisma.pot.updateMany.mock.calls;
    const taxPotIncrements = updateCalls.slice(4).map((call) => {
      const args = call[0] as {
        data: { balance: { increment: number } };
      };
      return args.data.balance.increment;
    });
    const taxStroops = Math.round(tax * STROOP_SCALE);
    expect(
      taxPotIncrements.map((pi) => Math.round(pi * STROOP_SCALE)),
    ).toEqual([Math.floor(taxStroops * 0.6), taxStroops - Math.floor(taxStroops * 0.6)]);
  });

  it("skips rows already credited in the transaction or losing the CAS race", async () => {
    const prisma = createFakePrisma();
    prisma.payment.findMany.mockResolvedValueOnce([
      {
        paymentId: "pay-credited-elsewhere",
        type: "DONATE",
        amount: 5,
        purposeId: "user-1",
      },
      {
        paymentId: "pay-cas-lost",
        type: "SUBSCRIBE",
        amount: 1,
        purposeId: "user-1",
      },
    ]);
    prisma.payment.findUnique
      .mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-credited-elsewhere",
          type: "DONATE",
          amount: 5,
          purposeId: "user-1",
          potCreditedAt: new Date(NOW.getTime() - 1_000),
        }),
      )
      .mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-cas-lost",
          type: "SUBSCRIBE",
          amount: 1,
          purposeId: "user-1",
        }),
      );
    prisma.pot.findMany.mockResolvedValue(POTS);
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });

    const result = await reconcileUncreditedPots(
      prisma as unknown as PrismaClient,
      {
        localBountyTax: 0.1,
        graceMinutes: GRACE_MINUTES,
        batchSize: 2,
        now: () => NOW,
      },
    );

    expect(result).toEqual({
      creditedCount: 0,
      totalCreditedPi: 0,
      skippedCount: 2,
    });
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 2 }),
    );
    expect(prisma.payment.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        paymentId: "pay-cas-lost",
        status: "COMPLETED",
        isRefunded: false,
        potCreditedAt: null,
      },
      data: { potCreditedAt: NOW },
    });
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
  });

  it("re-checks payment.updatedAt against the cutoff inside the transaction", async () => {
    const prisma = createFakePrisma();
    prisma.payment.findMany.mockResolvedValueOnce([
      {
        paymentId: "pay-too-fresh",
        type: "DONATE",
        amount: 10,
        purposeId: "user-1",
      },
    ]);
    prisma.payment.findUnique.mockResolvedValueOnce(
      eligiblePayment({
        paymentId: "pay-too-fresh",
        type: "DONATE",
        amount: 10,
        purposeId: "user-1",
        updatedAt: new Date(CUTOFF.getTime() + 1),
      }),
    );

    const result = await reconcileUncreditedPots(
      prisma as unknown as PrismaClient,
      {
        localBountyTax: 0.1,
        graceMinutes: GRACE_MINUTES,
        now: () => NOW,
      },
    );

    expect(result).toEqual({
      creditedCount: 0,
      totalCreditedPi: 0,
      skippedCount: 1,
    });
    expect(prisma.payment.findUnique).toHaveBeenCalledWith({
      where: { paymentId: "pay-too-fresh" },
      select: {
        paymentId: true,
        type: true,
        amount: true,
        purposeId: true,
        status: true,
        isRefunded: true,
        potCreditedAt: true,
        updatedAt: true,
      },
    });
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
  });

  it("throws a retryable error and does not stamp potCreditedAt when an ADOPT_TREE adoption row is missing", async () => {
    const prisma = createFakePrisma();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      prisma.payment.findMany.mockResolvedValueOnce([
        {
          paymentId: "pay-adopt-missing",
          type: "ADOPT_TREE",
          amount: 2,
          purposeId: "adoption-missing",
        },
      ]);
      prisma.payment.findUnique.mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-adopt-missing",
          type: "ADOPT_TREE",
          amount: 2,
          purposeId: "adoption-missing",
        }),
      );
      prisma.treeAdoption.findUnique.mockResolvedValueOnce(null);

      const result = await reconcileUncreditedPots(
        prisma as unknown as PrismaClient,
        {
          localBountyTax: 0.1,
          graceMinutes: GRACE_MINUTES,
          now: () => NOW,
        },
      );

      expect(result).toEqual({
        creditedCount: 0,
        totalCreditedPi: 0,
        skippedCount: 1,
      });
      expect(prisma.payment.updateMany).not.toHaveBeenCalled();
      expect(prisma.pot.updateMany).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        "[payments] pot reconcile row failed",
        { paymentId: "pay-adopt-missing" },
        expect.objectContaining({
          message: expect.stringContaining("adoption-missing"),
        }),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("rolls back without stamping potCreditedAt when there are no open pots", async () => {
    const prisma = createFakePrisma();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      prisma.payment.findMany.mockResolvedValueOnce([
        {
          paymentId: "pay-no-pots",
          type: "DONATE",
          amount: 10,
          purposeId: "user-1",
        },
      ]);
      prisma.payment.findUnique.mockResolvedValueOnce(
        eligiblePayment({
          paymentId: "pay-no-pots",
          type: "DONATE",
          amount: 10,
          purposeId: "user-1",
        }),
      );
      prisma.pot.findMany.mockResolvedValueOnce([]);

      const result = await reconcileUncreditedPots(
        prisma as unknown as PrismaClient,
        {
          localBountyTax: 0.1,
          graceMinutes: GRACE_MINUTES,
          now: () => NOW,
        },
      );

      expect(result).toEqual({
        creditedCount: 0,
        totalCreditedPi: 0,
        skippedCount: 1,
      });
      expect(prisma.payment.updateMany).not.toHaveBeenCalled();
      expect(prisma.pot.updateMany).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        "[payments] pot reconcile row failed",
        { paymentId: "pay-no-pots" },
        expect.objectContaining({
          message: "No open pots available to reconcile payment pay-no-pots",
        }),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("isolates per-row errors so a poison row never aborts the sweep", async () => {
    const prisma = createFakePrisma();
    const poisonError = new Error("poison payment row");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      prisma.payment.findMany.mockResolvedValueOnce([
        {
          paymentId: "pay-poison",
          type: "DONATE",
          amount: 5,
          purposeId: "user-1",
        },
        {
          paymentId: "pay-ok",
          type: "DONATE",
          amount: 10,
          purposeId: "user-1",
        },
      ]);
      prisma.payment.findUnique
        .mockResolvedValueOnce(
          eligiblePayment({
            paymentId: "pay-poison",
            type: "DONATE",
            amount: 5,
            purposeId: "user-1",
          }),
        )
        .mockResolvedValueOnce(
          eligiblePayment({
            paymentId: "pay-ok",
            type: "DONATE",
            amount: 10,
            purposeId: "user-1",
          }),
        );
      prisma.pot.findMany.mockResolvedValue(POTS);
      prisma.payment.updateMany
        .mockRejectedValueOnce(poisonError)
        .mockResolvedValueOnce({ count: 1 });

      const result = await reconcileUncreditedPots(
        prisma as unknown as PrismaClient,
        {
          localBountyTax: 0.1,
          graceMinutes: GRACE_MINUTES,
          now: () => NOW,
        },
      );

      expect(result).toEqual({
        creditedCount: 1,
        totalCreditedPi: 10,
        skippedCount: 1,
      });
      expect(errorSpy).toHaveBeenCalledWith(
        "[payments] pot reconcile row failed",
        { paymentId: "pay-poison" },
        poisonError,
      );
      expect(prisma.payment.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.pot.updateMany).toHaveBeenCalledTimes(2);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("creditOpenPots", () => {
  it("stamps potCreditedAt once, credits exact stroop-conserved shares, and treats duplicates as strict no-ops", async () => {
    const prisma = createFakePrisma();
    const paymentRow: {
      paymentId: string;
      type: string;
      amount: number;
      status: string;
      isRefunded: boolean;
      potCreditedAt: Date | null;
    } = {
      paymentId: "pay-1",
      type: "DONATE",
      amount: 10,
      status: "COMPLETED",
      isRefunded: false,
      potCreditedAt: null,
    };
    prisma.payment.findUnique.mockImplementation(async () => ({
      ...paymentRow,
    }));
    prisma.payment.updateMany.mockImplementation(async (args: unknown) => {
      const { where, data } = args as {
        where: {
          paymentId: string;
          status: string;
          isRefunded: boolean;
          potCreditedAt: Date | null;
        };
        data: { potCreditedAt: Date };
      };
      if (
        paymentRow.potCreditedAt === null &&
        where.paymentId === paymentRow.paymentId &&
        where.status === "COMPLETED" &&
        where.isRefunded === false &&
        where.potCreditedAt === null
      ) {
        paymentRow.potCreditedAt = data.potCreditedAt;
        return { count: 1 };
      }
      return { count: 0 };
    });
    prisma.pot.findMany.mockResolvedValue(POTS);

    const first = await creditOpenPots(prisma as unknown as PrismaClient, {
      amount: 999,
      paymentId: "pay-1",
      now: () => NOW,
    });

    expect(first).toEqual({
      status: "credited",
      message: "All 2 open pots have received share of: 10 payment",
      creditedAmount: 10,
    });
    expect(paymentRow.potCreditedAt).toEqual(NOW);
    expect(prisma.payment.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        paymentId: "pay-1",
        status: "COMPLETED",
        isRefunded: false,
        potCreditedAt: null,
      },
      data: { potCreditedAt: NOW },
    });
    expect(prisma.pot.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.pot.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "pot-a" },
      data: { balance: { increment: 6 } },
    });
    expect(prisma.pot.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "pot-b" },
      data: { balance: { increment: 4 } },
    });

    const increments = prisma.pot.updateMany.mock.calls.map((call) => {
      const args = call[0] as { data: { balance: { increment: number } } };
      return Math.round(
        floorToStroops(args.data.balance.increment) * STROOP_SCALE,
      );
    });
    expect(increments).toEqual([60_000_000, 40_000_000]);

    prisma.pot.updateMany.mockClear();
    const duplicate = await creditOpenPots(
      prisma as unknown as PrismaClient,
      {
        amount: 10,
        paymentId: "pay-1",
        now: () => NOW,
      },
    );
    expect(duplicate).toEqual({
      status: "skipped",
      skipped: true,
      reason: "already_credited_or_ineligible",
    });
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).toHaveBeenCalledTimes(1);
  });

  it("derives LOCAL_BOUNTY tax from immutable Payment.amount even when the event amount drifted", async () => {
    const prisma = createFakePrisma();
    prisma.payment.findUnique.mockResolvedValueOnce(
      eligiblePayment({
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        amount: 29.99,
        purposeId: "bounty-1",
      }),
    );
    prisma.pot.findMany.mockResolvedValue(POTS);

    const result = await creditOpenPots(prisma as unknown as PrismaClient, {
      amount: 999,
      paymentId: "pay-bounty",
      localBountyTax: 0.1,
      now: () => NOW,
    });

    const tax = floorToStroops(29.99 * 0.1);
    expect(tax).toBe(2.999);
    expect(result).toEqual({
      status: "credited",
      message: "All 2 open pots have received share of: 2.999 payment",
      creditedAmount: tax,
    });
    expect(prisma.localBounty.findUnique).not.toHaveBeenCalled();

    const taxStroops = Math.round(tax * STROOP_SCALE);
    const increments = prisma.pot.updateMany.mock.calls.map((call) => {
      const args = call[0] as { data: { balance: { increment: number } } };
      return Math.round(args.data.balance.increment * STROOP_SCALE);
    });
    expect(increments).toEqual([
      Math.floor(taxStroops * 0.6),
      taxStroops - Math.floor(taxStroops * 0.6),
    ]);
  });

  it("throws and does not stamp potCreditedAt when paymentId has no open pots", async () => {
    const prisma = createFakePrisma();
    prisma.payment.findUnique.mockResolvedValueOnce(
      eligiblePayment({
        paymentId: "pay-no-pots",
        type: "DONATE",
        amount: 10,
        purposeId: "user-1",
      }),
    );
    prisma.pot.findMany.mockResolvedValueOnce([]);

    await expect(
      creditOpenPots(prisma as unknown as PrismaClient, {
        amount: 10,
        paymentId: "pay-no-pots",
        now: () => NOW,
      }),
    ).rejects.toThrow("No open pots available to credit payment pay-no-pots");
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
  });
});
