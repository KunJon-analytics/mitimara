import { describe, expect, it } from "vitest";

import {
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
} from "@/config/rules";
import { reconcileStuckAdoptionBonuses } from "@/lib/payments/adapters/prisma-payments";
import { floorToStroops } from "@/lib/payments/rules";
import { U2A_PAYMENT_TYPES } from "@/lib/payments/types";
import { NOW, makeSnapshot, setupStores } from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;

function p2034Error(): Error & { code: "P2034" } {
  return Object.assign(new Error("write conflict"), { code: "P2034" as const });
}

describe("createPrismaPaymentStores — payments", () => {
  it("findStaleInitializedU2A filters strictly to U2A types, status INITIALIZED, olderThan, ascending createdAt, and limit", async () => {
    const olderThan = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    const rows = [
      {
        paymentId: "pay-old-1",
        type: "DONATE",
        purposeId: "user-1",
        createdAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000),
      },
      {
        paymentId: "pay-old-2",
        type: "ADOPT_TREE",
        purposeId: "adoption-1",
        createdAt: new Date(NOW.getTime() - 36 * 60 * 60 * 1000),
      },
    ];
    const { stores, prisma } = setupStores();
    prisma.payment.findMany.mockResolvedValueOnce(rows);

    await expect(
      stores.payments.findStaleInitializedU2A({ olderThan, limit: 25 }),
    ).resolves.toEqual(rows);
    expect(prisma.payment.findMany).toHaveBeenCalledWith({
      where: {
        status: "INITIALIZED",
        type: { in: [...U2A_PAYMENT_TYPES] },
        createdAt: { lte: olderThan },
      },
      orderBy: { createdAt: "asc" },
      take: 25,
      select: {
        paymentId: true,
        type: true,
        purposeId: true,
        createdAt: true,
      },
    });
  });

  it("maps findById, findActiveByPurpose, and getCompleted", async () => {
    const row = {
      paymentId: "pay-1",
      amount: 10,
      type: "DONATE",
      purposeId: "user-1",
      status: "INITIALIZED",
      txId: null,
      isRefunded: false,
    };
    const { stores, prisma } = setupStores();
    prisma.payment.findUnique.mockResolvedValueOnce(row);
    await expect(stores.payments.findById("pay-1")).resolves.toEqual(row);
    expect(prisma.payment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { paymentId: "pay-1" } }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(stores.payments.findById("missing")).resolves.toBeNull();

    const completed = { ...row, paymentId: "pay-done", status: "COMPLETED" };
    prisma.payment.findMany.mockResolvedValueOnce([row, completed]);
    await expect(
      stores.payments.findActiveByPurpose("DONATE", "user-1"),
    ).resolves.toEqual(completed);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "DONATE",
          purposeId: "user-1",
          status: { not: "CANCELLED" },
        },
      }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(completed);
    await expect(stores.payments.getCompleted("pay-done")).resolves.toEqual(
      completed,
    );
    prisma.payment.findUnique.mockResolvedValueOnce(row);
    await expect(stores.payments.getCompleted("pay-1")).resolves.toBeNull();
  });

  it("reserves U2A payments idempotently and handles unique races", async () => {
    const { stores, prisma } = setupStores();
    const input = {
      paymentId: "pay-1",
      type: "DONATE" as const,
      purposeId: "user-1",
      amount: 10,
    };

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-1" });
    await expect(stores.payments.reserveU2A(input)).resolves.toBe("reserved");
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          paymentId: "pay-1",
          amount: 10,
          type: "DONATE",
          purposeId: "user-1",
          status: "INITIALIZED",
        },
      }),
    );

    const existing = {
      paymentId: "pay-1",
      amount: 10,
      type: "DONATE",
      purposeId: "user-1",
      status: "INITIALIZED",
      txId: null,
      isRefunded: false,
    };
    prisma.payment.findUnique.mockResolvedValueOnce(existing);
    await expect(stores.payments.reserveU2A(input)).resolves.toBe(
      "already_reserved",
    );

    prisma.payment.findUnique.mockResolvedValueOnce({
      ...existing,
      amount: 9,
    });
    await expect(stores.payments.reserveU2A(input)).resolves.toBe("conflict");

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    prisma.payment.findUnique.mockResolvedValueOnce(existing);
    await expect(stores.payments.reserveU2A(input)).resolves.toBe(
      "already_reserved",
    );
  });

  it("reserves LOCAL_BOUNTY payments inside a Serializable transaction after verifying bounty invariants", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      creatorId: "user-1",
      paymentId: null,
      totalBounty: 10,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-bounty" });

    const result = await stores.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      callerId: "user-1",
      now: NOW,
    });

    expect(result).toBe("reserved");
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      select: {
        creatorId: true,
        paymentId: true,
        totalBounty: true,
        endDate: true,
      },
    });
    expect(prisma.payment.findFirst).toHaveBeenCalledWith({
      where: {
        type: "LOCAL_BOUNTY",
        purposeId: "bounty-1",
        status: { not: "CANCELLED" },
        paymentId: { not: "pay-bounty" },
      },
      select: { paymentId: true },
    });
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          paymentId: "pay-bounty",
          amount: 10,
          type: "LOCAL_BOUNTY",
          purposeId: "bounty-1",
          status: "INITIALIZED",
        },
      }),
    );
  });

  it.each([
    {
      label: "missing bounty",
      bounty: null,
      expected: "bounty_not_found",
    },
    {
      label: "wrong creator",
      bounty: {
        creatorId: "other-user",
        paymentId: null,
        totalBounty: 10,
        endDate: new Date(NOW.getTime() + DAY_MS),
      },
      expected: "bounty_forbidden",
    },
    {
      label: "already deposited bounty",
      bounty: {
        creatorId: "user-1",
        paymentId: "pay-other",
        totalBounty: 10,
        endDate: new Date(NOW.getTime() + DAY_MS),
      },
      expected: "bounty_already_deposited",
    },
    {
      label: "mismatched totalBounty",
      bounty: {
        creatorId: "user-1",
        paymentId: null,
        totalBounty: 11,
        endDate: new Date(NOW.getTime() + DAY_MS),
      },
      expected: "bounty_amount_mismatch",
    },
    {
      label: "expired endDate",
      bounty: {
        creatorId: "user-1",
        paymentId: null,
        totalBounty: 10,
        endDate: NOW,
      },
      expected: "bounty_expired",
    },
  ])(
    "classifies LOCAL_BOUNTY reservation invariant: $label -> $expected",
    async ({ bounty, expected }) => {
      const { stores, prisma } = setupStores(undefined, { now: () => NOW });
      prisma.payment.findUnique.mockResolvedValueOnce(null);
      prisma.localBounty.findUnique.mockResolvedValueOnce(bounty);

      const result = await stores.payments.reserveU2A({
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        purposeId: "bounty-1",
        amount: 10,
        callerId: "user-1",
        now: NOW,
      });

      expect(result).toBe(expected);
      expect(prisma.payment.findFirst).not.toHaveBeenCalled();
      expect(prisma.payment.create).not.toHaveBeenCalled();
    },
  );

  it("fails closed as bounty_forbidden when LOCAL_BOUNTY reserveU2A omits callerId", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      creatorId: "user-1",
      paymentId: null,
      totalBounty: 10,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });

    const result = await stores.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      now: NOW,
    });

    expect(result).toBe("bounty_forbidden");
    expect(prisma.payment.findFirst).not.toHaveBeenCalled();
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it("returns active_payment_exists when another non-cancelled LOCAL_BOUNTY payment targets the bounty", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      creatorId: "user-1",
      paymentId: null,
      totalBounty: 10,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.payment.findFirst.mockResolvedValueOnce({ paymentId: "pay-other" });

    const result = await stores.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      callerId: "user-1",
      now: NOW,
    });

    expect(result).toBe("active_payment_exists");
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it("retries reserveU2A LOCAL_BOUNTY reservations on P2034 serialization conflicts", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.$transaction
      .mockRejectedValueOnce(p2034Error())
      .mockImplementationOnce(
        async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
      );
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      creatorId: "user-1",
      paymentId: null,
      totalBounty: 10,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-bounty" });

    const result = await stores.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      callerId: "user-1",
      now: NOW,
    });

    expect(result).toBe("reserved");
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      { isolationLevel: "Serializable" },
    );
    expect(prisma.$transaction).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      { isolationLevel: "Serializable" },
    );
  });

  it("classifies a P2002 race during LOCAL_BOUNTY reservation by re-reading the payment", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        paymentId: "pay-bounty",
        amount: 10,
        type: "LOCAL_BOUNTY",
        purposeId: "bounty-1",
        status: "INITIALIZED",
        txId: null,
        isRefunded: false,
      });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      creatorId: "user-1",
      paymentId: null,
      totalBounty: 10,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });

    const result = await stores.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      callerId: "user-1",
      now: NOW,
    });

    expect(result).toBe("already_reserved");
  });

  it("completes SUBSCRIBE payments in one interactive transaction", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    prisma.user.findUnique.mockResolvedValueOnce({ supporterUntil: null });

    const result = await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-1", status: "INITIALIZED" },
      data: { status: "COMPLETED", txId: "tx-1", updatedAt: NOW },
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: { supporterUntil: true },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1", supporterUntil: null },
      data: {
        points: { increment: subscriptionConfig.userPointsPerPi },
        supporterUntil: new Date(
          NOW.getTime() +
            operationalPointsConfig.supporterDurationDays * DAY_MS,
        ),
        freeAiRecsRemaining: {
          increment: operationalPointsConfig.supporterFreeAiRecs,
        },
      },
    });
    expect(prisma.localBounty.updateMany).not.toHaveBeenCalled();
    expect(prisma.epochShare.create).not.toHaveBeenCalled();
    expect(prisma.epochShare.createMany).not.toHaveBeenCalled();
  });

  it("reserves ADOPT_TREE and ADOPT_HEX inside a Serializable transaction after re-validating the adoption and blocks a second active payment for the same adoption", async () => {
    const pendingTreeAdoption = {
      id: "adoption-1",
      status: "PENDING",
      paymentId: null,
      adopterUserId: "adopter-1",
      amountPi: 2,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "ESTABLISHED",
        isAuthentic: true,
        archivedAt: null,
        milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
      },
    };
    const pendingHexAdoption = {
      id: "adoption-1",
      status: "PENDING",
      paymentId: null,
      adopterUserId: "adopter-1",
      amountPi: 2,
    };
    const mockAdoptionLookup = (
      target: ReturnType<typeof setupStores>["prisma"],
      type: "ADOPT_TREE" | "ADOPT_HEX",
      overrides: Record<string, unknown> = {},
    ) => {
      if (type === "ADOPT_TREE") {
        target.treeAdoption.findUnique.mockResolvedValueOnce({
          ...pendingTreeAdoption,
          ...overrides,
        });
      } else {
        target.hexAdoption.findUnique.mockResolvedValueOnce({
          ...pendingHexAdoption,
          ...overrides,
        });
      }
    };

    for (const type of ["ADOPT_TREE", "ADOPT_HEX"] as const) {
      const { stores, prisma } = setupStores(undefined, { now: () => NOW });
      prisma.payment.findUnique.mockResolvedValueOnce(null);
      mockAdoptionLookup(prisma, type);
      prisma.payment.findFirst.mockResolvedValueOnce(null);
      prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-adopt" });

      const result = await stores.payments.reserveU2A({
        paymentId: "pay-adopt",
        type,
        purposeId: "adoption-1",
        amount: 2,
        callerId: "adopter-1",
      });

      expect(result).toBe("reserved");
      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        { isolationLevel: "Serializable" },
      );
      expect(prisma.payment.findFirst).toHaveBeenCalledWith({
        where: {
          type,
          purposeId: "adoption-1",
          status: { not: "CANCELLED" },
          paymentId: { not: "pay-adopt" },
        },
        select: { paymentId: true },
      });
      expect(prisma.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            paymentId: "pay-adopt",
            amount: 2,
            type,
            purposeId: "adoption-1",
            status: "INITIALIZED",
          },
        }),
      );

      const raced = setupStores(undefined, { now: () => NOW });
      raced.prisma.payment.findUnique.mockResolvedValueOnce(null);
      mockAdoptionLookup(raced.prisma, type);
      raced.prisma.payment.findFirst.mockResolvedValueOnce({
        paymentId: "pay-other",
      });
      await expect(
        raced.stores.payments.reserveU2A({
          paymentId: "pay-adopt-2",
          type,
          purposeId: "adoption-1",
          amount: 2,
          callerId: "adopter-1",
        }),
      ).resolves.toBe("conflict");
      expect(raced.prisma.payment.create).not.toHaveBeenCalled();
    }
  });

  it("blocks reserveU2A for a CANCELLED adoption so an approve+cancel TOCTOU race cannot create an INITIALIZED payment", async () => {
    for (const type of ["ADOPT_TREE", "ADOPT_HEX"] as const) {
      const { stores, prisma } = setupStores(undefined, { now: () => NOW });
      prisma.payment.findUnique.mockResolvedValueOnce(null);
      if (type === "ADOPT_TREE") {
        prisma.treeAdoption.findUnique.mockResolvedValueOnce({
          id: "adoption-1",
          status: "CANCELLED",
          paymentId: null,
          adopterUserId: "adopter-1",
          amountPi: 2,
          tree: {
            id: "tree-1",
            planterId: "planter-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            archivedAt: null,
            milestones: [],
          },
        });
      } else {
        prisma.hexAdoption.findUnique.mockResolvedValueOnce({
          id: "adoption-1",
          status: "CANCELLED",
          paymentId: null,
          adopterUserId: "adopter-1",
          amountPi: 2,
        });
      }

      await expect(
        stores.payments.reserveU2A({
          paymentId: "pay-adopt",
          type,
          purposeId: "adoption-1",
          amount: 2,
          callerId: "adopter-1",
        }),
      ).resolves.toBe("conflict");
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(prisma.payment.findFirst).not.toHaveBeenCalled();
    }
  });

  it("re-validates pending adoption ownership, amount, and adoptable tree invariants inside reserveU2A", async () => {
    const baseTreeAdoption = {
      id: "adoption-1",
      status: "PENDING",
      paymentId: null,
      adopterUserId: "adopter-1",
      amountPi: 2,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "ESTABLISHED",
        isAuthentic: true,
        archivedAt: null,
        milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
      },
    };
    const treeCases: Array<{
      label: string;
      adoption: Record<string, unknown> | null;
      callerId?: string;
      amount?: number;
    }> = [
      { label: "missing adoption", adoption: null },
      {
        label: "active adoption",
        adoption: { ...baseTreeAdoption, status: "ACTIVE" },
      },
      {
        label: "already paid adoption",
        adoption: { ...baseTreeAdoption, paymentId: "pay-existing" },
      },
      { label: "wrong caller", adoption: baseTreeAdoption, callerId: "other" },
      { label: "missing caller", adoption: baseTreeAdoption, callerId: undefined },
      { label: "amount mismatch", adoption: baseTreeAdoption, amount: 3 },
      {
        label: "missing tree",
        adoption: { ...baseTreeAdoption, tree: null },
      },
      {
        label: "self-adoption",
        adoption: {
          ...baseTreeAdoption,
          tree: { ...baseTreeAdoption.tree, planterId: "adopter-1" },
        },
      },
      {
        label: "unadoptable tree",
        adoption: {
          ...baseTreeAdoption,
          tree: { ...baseTreeAdoption.tree, status: "FLAGGED" },
        },
      },
      {
        label: "archived tree",
        adoption: {
          ...baseTreeAdoption,
          tree: { ...baseTreeAdoption.tree, archivedAt: NOW },
        },
      },
    ];

    for (const testCase of treeCases) {
      const { stores, prisma } = setupStores(undefined, { now: () => NOW });
      prisma.payment.findUnique.mockResolvedValueOnce(null);
      prisma.treeAdoption.findUnique.mockResolvedValueOnce(testCase.adoption);
      await expect(
        stores.payments.reserveU2A({
          paymentId: "pay-adopt",
          type: "ADOPT_TREE",
          purposeId: "adoption-1",
          amount: testCase.amount ?? 2,
          ...(testCase.label === "missing caller"
            ? {}
            : { callerId: testCase.callerId ?? "adopter-1" }),
        }),
      ).resolves.toBe("conflict");
      expect(prisma.payment.create, testCase.label).not.toHaveBeenCalled();
    }

    const hexCases: Array<{
      adoption: Record<string, unknown> | null;
      callerId?: string | null;
      amount?: number;
    }> = [
      { adoption: null },
      {
        adoption: {
          id: "adoption-1",
          status: "ACTIVE",
          paymentId: null,
          adopterUserId: "adopter-1",
          amountPi: 2,
        },
      },
      {
        adoption: {
          id: "adoption-1",
          status: "PENDING",
          paymentId: null,
          adopterUserId: "adopter-1",
          amountPi: 2,
        },
        callerId: "other",
      },
      {
        adoption: {
          id: "adoption-1",
          status: "PENDING",
          paymentId: null,
          adopterUserId: "adopter-1",
          amountPi: 2,
        },
        amount: 3,
      },
    ];
    for (const testCase of hexCases) {
      const { stores, prisma } = setupStores(undefined, { now: () => NOW });
      prisma.payment.findUnique.mockResolvedValueOnce(null);
      prisma.hexAdoption.findUnique.mockResolvedValueOnce(testCase.adoption);
      await expect(
        stores.payments.reserveU2A({
          paymentId: "pay-hex",
          type: "ADOPT_HEX",
          purposeId: "adoption-1",
          amount: testCase.amount ?? 2,
          callerId: testCase.callerId === null ? undefined : (testCase.callerId ?? "adopter-1"),
        }),
      ).resolves.toBe("conflict");
      expect(prisma.payment.create).not.toHaveBeenCalled();
    }
  });

  it("does not cancel a pending adoption while another non-cancelled payment still exists", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "ADOPT_TREE",
      purposeId: "adoption-1",
    });
    prisma.payment.findFirst.mockResolvedValueOnce({ paymentId: "pay-other" });

    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe("cancelled");
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: "Serializable" },
    );
    expect(prisma.treeAdoption.updateMany).not.toHaveBeenCalled();

    const solo = setupStores(undefined, { now: () => NOW });
    solo.prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    solo.prisma.payment.findUnique.mockResolvedValueOnce({
      type: "ADOPT_TREE",
      purposeId: "adoption-1",
    });
    solo.prisma.payment.findFirst.mockResolvedValueOnce(null);
    await expect(solo.stores.payments.cancelU2A("pay-1")).resolves.toBe(
      "cancelled",
    );
    expect(solo.prisma.treeAdoption.updateMany).toHaveBeenCalledWith({
      where: { id: "adoption-1", status: "PENDING", paymentId: null },
      data: { status: "CANCELLED" },
    });
  });

  it("restores a CLAIMED adoption bonus through the adoption port only when no active payment remains", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.findFirst.mockResolvedValueOnce({ paymentId: "pay-active" });
    await expect(
      stores.adoptions.restoreAdoptionBonusClaim("reward-1"),
    ).resolves.toEqual({ restored: false });
    expect(prisma.adoptionSurvivalReward.updateMany).not.toHaveBeenCalled();

    prisma.payment.findFirst.mockResolvedValueOnce(null);
    prisma.adoptionSurvivalReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      status: "CLAIMED",
    });
    prisma.adoptionSurvivalReward.updateMany.mockResolvedValueOnce({
      count: 1,
    });
    await expect(
      stores.adoptions.restoreAdoptionBonusClaim("reward-1"),
    ).resolves.toEqual({ restored: true });
    expect(prisma.adoptionSurvivalReward.updateMany).toHaveBeenCalledWith({
      where: { id: "reward-1", status: "CLAIMED" },
      data: { status: "CLAIMABLE", claimedAt: null },
    });
  });

  it("reconciles stuck CLAIMED adoption bonuses after the grace period only when no active ADOPTION_BONUS payment remains", async () => {
    const { prisma } = setupStores(undefined, { now: () => NOW });
    const old = new Date(NOW.getTime() - 20 * 60_000);
    const cutoff = new Date(NOW.getTime() - 15 * 60_000);
    prisma.$queryRaw.mockResolvedValueOnce([
      { id: "adoption-reward-stuck" },
      { id: "adoption-reward-active" },
    ]);
    prisma.payment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ paymentId: "pay-bonus-active" });
    prisma.adoptionSurvivalReward.findUnique.mockResolvedValueOnce({
      id: "adoption-reward-stuck",
      status: "CLAIMED",
      claimedAt: old,
    });
    prisma.adoptionSurvivalReward.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await reconcileStuckAdoptionBonuses(
      prisma as unknown as Parameters<typeof reconcileStuckAdoptionBonuses>[0],
      { graceMinutes: 15, limit: 50, now: () => NOW },
    );

    expect(result).toEqual({ restoredCount: 1, skippedCount: 1 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    for (const options of prisma.transactionCalls) {
      expect(options).toEqual({ isolationLevel: "Serializable" });
    }
    expect(prisma.payment.findFirst).toHaveBeenNthCalledWith(1, {
      where: {
        type: "ADOPTION_BONUS",
        purposeId: "adoption-reward-stuck",
        status: { not: "CANCELLED" },
      },
      select: { paymentId: true },
    });
    expect(prisma.adoptionSurvivalReward.findUnique).toHaveBeenCalledWith({
      where: { id: "adoption-reward-stuck" },
      select: { id: true, status: true, claimedAt: true },
    });
    expect(prisma.adoptionSurvivalReward.updateMany).toHaveBeenCalledWith({
      where: {
        id: "adoption-reward-stuck",
        status: "CLAIMED",
        claimedAt: { lte: cutoff },
      },
      data: { status: "CLAIMABLE", claimedAt: null },
    });
    expect(prisma.adoptionSurvivalReward.findUnique).toHaveBeenCalledTimes(1);
  });

  it("re-checks full adoptable status at ADOPT_TREE completion and routes 100% to open pots when the tree was flagged after approval", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "ADOPT_TREE",
      purposeId: "adoption-1",
      amount: 2,
    });
    prisma.treeAdoption.findUnique.mockResolvedValueOnce({
      id: "adoption-1",
      status: "PENDING",
      paymentId: null,
      adopterUserId: "adopter-1",
      treeId: "tree-1",
      amountPi: 2,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "FLAGGED",
        isAuthentic: true,
        archivedAt: null,
        milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
      },
    });
    prisma.treeAdoption.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-adopt", txid: "tx-1" }),
    ).resolves.toEqual({
      transitioned: true,
      type: "ADOPT_TREE",
      purposeId: "adoption-1",
      amount: 2,
    });

    expect(prisma.treeAdoption.updateMany).toHaveBeenCalledWith({
      where: { id: "adoption-1", status: "PENDING", paymentId: null },
      data: {
        status: "ACTIVE",
        paymentId: "pay-adopt",
        potSharePi: 2,
        escrowSharePi: 0,
        activatedAt: NOW,
      },
    });
    expect(prisma.adoptionSurvivalReward.createMany).not.toHaveBeenCalled();
  });

  it("retries completeU2A on a P2034 serialization conflict inside Serializable isolation", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    prisma.user.findUnique.mockResolvedValueOnce({ supporterUntil: null });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.$transaction
      .mockRejectedValueOnce(p2034Error())
      .mockImplementationOnce(
        async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
      );

    const result = await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      { isolationLevel: "Serializable" },
    );
    expect(prisma.$transaction).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      { isolationLevel: "Serializable" },
    );
  });

  it("throws a conflict when a concurrent writer changes supporterUntil before the guarded update", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    const existingUntil = new Date(NOW.getTime() + 5 * DAY_MS);
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    prisma.user.findUnique.mockResolvedValueOnce({
      supporterUntil: existingUntil,
    });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
      message: "Subscriber changed during completion",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1", supporterUntil: existingUntil },
      data: {
        points: { increment: subscriptionConfig.userPointsPerPi },
        supporterUntil: new Date(
          existingUntil.getTime() +
            operationalPointsConfig.supporterDurationDays * DAY_MS,
        ),
        freeAiRecsRemaining: {
          increment: operationalPointsConfig.supporterFreeAiRecs,
        },
      },
    });
  });

  it("completes LOCAL_BOUNTY payments and books the floored tax + exact creator stake refund", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 29.99,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 29.99,
      creatorId: "creator-1",
      paymentId: null,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 29.99,
    });
    expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      select: {
        totalBounty: true,
        creatorId: true,
        paymentId: true,
        taxRateApplied: true,
      },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1", paymentId: null },
      data: {
        paymentId: "pay-1",
        bountyClaimed: {
          increment: floorToStroops(29.99 * localBountyLogicConfig.tax),
        },
      },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "creator-1" },
      data: {
        points: {
          increment: localBountyLogicConfig.minCreatorPoints,
        },
      },
    });
  });

  it("rolls back when a SUBSCRIBE user row is missing", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "missing-user",
      amount: 1,
    });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "missing-user", supporterUntil: null },
      data: {
        points: { increment: subscriptionConfig.userPointsPerPi },
        supporterUntil: new Date(
          NOW.getTime() +
            operationalPointsConfig.supporterDurationDays * DAY_MS,
        ),
        freeAiRecsRemaining: {
          increment: operationalPointsConfig.supporterFreeAiRecs,
        },
      },
    });
  });

  it("rolls back when a LOCAL_BOUNTY creator row is missing", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "missing-creator",
      paymentId: null,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "missing-creator" },
      data: {
        points: {
          increment: localBountyLogicConfig.minCreatorPoints,
        },
      },
    });
  });

  it("rolls back when the bounty was already deposited", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
      paymentId: null,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("completes and funds LOCAL_BOUNTY even when endDate has passed", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
      paymentId: null,
      endDate: NOW,
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({
      transitioned: true,
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      select: {
        totalBounty: true,
        creatorId: true,
        paymentId: true,
        taxRateApplied: true,
      },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1", paymentId: null },
      data: {
        paymentId: "pay-1",
        bountyClaimed: {
          increment: floorToStroops(10 * localBountyLogicConfig.tax),
        },
      },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "creator-1" },
      data: {
        points: {
          increment: localBountyLogicConfig.minCreatorPoints,
        },
      },
    });
  });

  it("rejects LOCAL_BOUNTY completion when totalBounty changed and rolls back the transaction", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 12,
      creatorId: "creator-1",
      paymentId: null,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
      message: "Payment amount does not match the local bounty total",
    });
    expect(prisma.localBounty.updateMany).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("rejects LOCAL_BOUNTY completion when the bounty already has a paymentId", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
      paymentId: "pay-other",
      endDate: new Date(NOW.getTime() + DAY_MS),
    });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
      message: "Local bounty already has a deposit",
    });
    expect(prisma.localBounty.updateMany).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("reports non-transitioned completion states and missing payments", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "COMPLETED" });
    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({ transitioned: false, status: "COMPLETED" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "CANCELLED" });
    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({ transitioned: false, status: "CANCELLED" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(
      stores.payments.completeU2A({ paymentId: "missing", txid: "tx-1" }),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });

  it("soft-cancels only INITIALIZED payments and reports race outcomes", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe("cancelled");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-1", status: "INITIALIZED" },
      data: { status: "CANCELLED" },
    });
    expect("delete" in (prisma.payment as unknown as Record<string, unknown>)).toBe(
      false,
    );

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "COMPLETED" });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe("completed");

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "CANCELLED" });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe(
      "already_cancelled",
    );

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(stores.payments.cancelU2A("missing")).resolves.toBe("not_found");
  });

  it("inserts, syncs, marks submitted/completed payments", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });

    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-1" });
    await stores.payments.insertA2U({
      paymentId: "pay-1",
      type: "CLAIM_REWARD",
      purposeId: "reward-1",
      amount: 2,
    });
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentId: "pay-1",
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          amount: 2,
          status: "INITIALIZED",
        }),
      }),
    );

    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    await expect(
      stores.payments.insertA2U({
        paymentId: "pay-1",
        type: "CLAIM_REWARD",
        purposeId: "reward-1",
        amount: 2,
      }),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });

    const snapshot = makeSnapshot({
      paymentId: "pay-2",
      transaction: {
        txid: "tx-pi",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-pi",
      },
    });
    prisma.payment.findUnique.mockResolvedValueOnce({
      status: "INITIALIZED",
      txId: "tx-existing",
    });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.syncFromPi(snapshot, "INITIALIZED");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2", status: { not: "COMPLETED" } },
      data: {
        amount: snapshot.amount,
        type: snapshot.type,
        purposeId: snapshot.purposeId,
        status: "INITIALIZED",
        txId: "tx-existing",
      },
    });

    prisma.payment.findUnique.mockResolvedValueOnce({ status: "INITIALIZED" });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.markSubmitted("pay-2", "tx-submitted");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2", status: "INITIALIZED" },
      data: { txId: "tx-submitted" },
    });

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(
      stores.payments.markSubmitted("missing", "tx"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.markCompleted("pay-2", "tx-done");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2" },
      data: { status: "COMPLETED", txId: "tx-done", updatedAt: NOW },
    });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.payments.markCompleted("missing", "tx-done"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });

  it.each(["INITIALIZED", "CANCELLED"] as const)(
    "syncFromPi leaves an existing COMPLETED row untouched when called with %s",
    async (status) => {
      const { stores, prisma } = setupStores();
      prisma.payment.findUnique.mockResolvedValueOnce({
        status: "COMPLETED",
        txId: "tx-done",
      });

      await stores.payments.syncFromPi(
        makeSnapshot({ paymentId: "pay-done", transaction: null }),
        status,
      );

      expect(prisma.payment.updateMany).not.toHaveBeenCalled();
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(prisma.payment.upsert).not.toHaveBeenCalled();
    },
  );

  it("syncFromPi creates a missing row and handles a racing insert with a guarded update", async () => {
    const { stores, prisma } = setupStores();
    const snapshot = makeSnapshot({
      paymentId: "pay-new",
      transaction: {
        txid: "tx-new",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-new",
      },
    });

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-new" });
    await stores.payments.syncFromPi(snapshot, "INITIALIZED");
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          paymentId: "pay-new",
          amount: snapshot.amount,
          type: snapshot.type,
          purposeId: snapshot.purposeId,
          status: "INITIALIZED",
          txId: "tx-new",
        },
      }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    prisma.payment.findUnique.mockResolvedValueOnce({
      status: "INITIALIZED",
      txId: "tx-raced",
    });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.syncFromPi(snapshot, "CANCELLED");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-new", status: { not: "COMPLETED" } },
      data: {
        amount: snapshot.amount,
        type: snapshot.type,
        purposeId: snapshot.purposeId,
        status: "CANCELLED",
        txId: "tx-raced",
      },
    });
  });
});
