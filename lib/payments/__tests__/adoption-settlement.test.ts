import { cellToParent } from "h3-js";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";

import {
  getPaymentDisplayLabel,
  isA2UPaymentType,
  isU2APaymentType,
} from "@/lib/payments/rules";
import { creditOpenPots } from "@/lib/payments/adapters/prisma-pot-reconcile";
import {
  createSimulatedStepPort,
  createTestPaymentHarness,
  type InMemoryAdoptionReward,
  type InMemoryHexAdoption,
  type InMemoryTreeAdoption,
} from "@/lib/payments/testing";
import { createPaymentWorkers } from "@/lib/payments/workers";
import type { PaymentEvent, PayoutRequest } from "@/lib/payments/types";
import {
  CALLER,
  NOW,
  TREE_REWARD_POT_NAME,
  completionHarness,
  makePiPayment,
  makeStoredPayment,
  makeUser,
  names,
} from "./fixtures";

const ADOPTER_ID = CALLER.id;
const ADOPTER_CALLER = { id: CALLER.id, uid: CALLER.uid };
const PLANTER_ID = "planter-1";
const VALID_RES8 = "882a100d29fffff";

function makeTreeAdoption(
  overrides: Partial<InMemoryTreeAdoption> = {},
): InMemoryTreeAdoption {
  return {
    id: "adoption-1",
    paymentId: null,
    status: "PENDING",
    adopterUserId: ADOPTER_ID,
    treeId: "tree-1",
    amountPi: 2,
    potSharePi: 0.2,
    escrowSharePi: 1.8,
    dedication: "For the canopy",
    createdAt: NOW,
    activatedAt: null,
    tree: {
      id: "tree-1",
      planterId: PLANTER_ID,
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
    adopterUserId: ADOPTER_ID,
    h3Res8: VALID_RES8,
    amountPi: 10,
    dedication: "Guardian of the block",
    badgeActive: false,
    createdAt: NOW,
    activatedAt: null,
    ...overrides,
  };
}

function makeAdoptionReward(
  overrides: Partial<InMemoryAdoptionReward> = {},
): InMemoryAdoptionReward {
  return {
    id: "adoption-reward-1",
    adoptionId: "adoption-1",
    treeId: "tree-1",
    planterUserId: CALLER.id,
    stage: "SURVIVAL_90D",
    amountPi: 0.9,
    status: "CLAIMABLE",
    unlockedAt: NOW,
    claimedAt: null,
    sweptAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

function adoptionUsers() {
  return [
    makeUser({ id: ADOPTER_ID, uid: CALLER.uid }),
    makeUser({ id: PLANTER_ID, uid: "uid-planter", username: "planter" }),
  ];
}

describe("adoption payment type rules", () => {
  it("recognizes ADOPT_TREE, ADOPT_HEX, and ADOPTION_BONUS with clean labels", () => {
    expect(isU2APaymentType("ADOPT_TREE")).toBe(true);
    expect(isU2APaymentType("ADOPT_HEX")).toBe(true);
    expect(isA2UPaymentType("ADOPTION_BONUS")).toBe(true);
    expect(getPaymentDisplayLabel("ADOPT_TREE")).toBe("Tree Adoption");
    expect(getPaymentDisplayLabel("ADOPT_HEX")).toBe("Hex Adoption");
    expect(getPaymentDisplayLabel("ADOPTION_BONUS")).toBe(
      "Adoption Survival Bonus",
    );
  });
});

describe("approveU2A for ADOPT_TREE / ADOPT_HEX", () => {
  it("reserves an INITIALIZED payment for a valid pending tree adoption", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { treeAdoptions: [makeTreeAdoption()], users: adoptionUsers() },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-adopt",
        uid: CALLER.uid,
        amount: 2,
        type: "ADOPT_TREE",
        purposeId: "adoption-1",
      }),
    );

    const result = await harness.settlement.approveU2A(
      ADOPTER_CALLER,
      "pay-adopt",
    );

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-adopt",
      alreadyApproved: false,
    });
    expect(harness.stores.payments.get("pay-adopt")).toMatchObject({
      type: "ADOPT_TREE",
      purposeId: "adoption-1",
      amount: 2,
      status: "INITIALIZED",
    });
    expect(
      harness.piPlatform.calls.some((call) => call.method === "approve"),
    ).toBe(true);
  });

  it("rejects self-adoption, wrong adopter, amount mismatch, and non-pending rows", async () => {
    const cases: Array<{
      adoption: InMemoryTreeAdoption;
      caller: { id: string; uid: string };
      amount: number;
      expected: { status: number; failure: string };
    }> = [
      {
        adoption: makeTreeAdoption({
          tree: { ...makeTreeAdoption().tree, planterId: ADOPTER_ID },
        }),
        caller: ADOPTER_CALLER,
        amount: 2,
        expected: { status: 403, failure: "forbidden" },
      },
      {
        adoption: makeTreeAdoption(),
        caller: { id: "other-user", uid: CALLER.uid },
        amount: 2,
        expected: { status: 403, failure: "forbidden" },
      },
      {
        adoption: makeTreeAdoption(),
        caller: ADOPTER_CALLER,
        amount: 3,
        expected: { status: 400, failure: "amount_mismatch" },
      },
      {
        adoption: makeTreeAdoption({ status: "ACTIVE" }),
        caller: ADOPTER_CALLER,
        amount: 2,
        expected: { status: 409, failure: "payment_conflict" },
      },
    ];

    for (const testCase of cases) {
      const harness = createTestPaymentHarness({
        now: NOW,
        seed: {
          treeAdoptions: [testCase.adoption],
          users: adoptionUsers(),
        },
      });
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: "pay-adopt",
          uid: CALLER.uid,
          amount: testCase.amount,
          type: "ADOPT_TREE",
          purposeId: testCase.adoption.id,
        }),
      );
      const result = await harness.settlement.approveU2A(
        testCase.caller,
        "pay-adopt",
      );
      expect(result).toMatchObject({
        ok: false,
        status: testCase.expected.status,
        failure: testCase.expected.failure,
      });
    }
  });

  it("rejects a hex adoption payment whose matching row is not pending", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        hexAdoptions: [makeHexAdoption({ status: "CANCELLED" })],
        users: adoptionUsers(),
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-hex",
        uid: CALLER.uid,
        amount: 10,
        type: "ADOPT_HEX",
        purposeId: "hex-adoption-1",
      }),
    );

    await expect(
      harness.settlement.approveU2A(ADOPTER_CALLER, "pay-hex"),
    ).resolves.toMatchObject({
      ok: false,
      status: 409,
      failure: "payment_conflict",
    });
  });
});

describe("completeU2A for ADOPT_TREE", () => {
  it("activates the adoption, persists the stroop-exact split, and creates LOCKED rewards once", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-adopt",
        type: "ADOPT_TREE",
        amount: 2,
        purposeId: "adoption-1",
      },
      seed: {
        treeAdoptions: [makeTreeAdoption()],
        users: adoptionUsers(),
      },
    });

    const first = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-adopt",
      txid: "abc123",
    });
    expect(first).toEqual({
      ok: true,
      paymentId: "pay-adopt",
      alreadyCompleted: false,
    });

    const adoption = harness.stores.treeAdoptions.get("adoption-1");
    expect(adoption).toMatchObject({
      status: "ACTIVE",
      paymentId: "pay-adopt",
      potSharePi: 0.2,
      escrowSharePi: 1.8,
      activatedAt: NOW,
    });

    const rewards = [...harness.stores.adoptionRewards.values()]
      .filter((reward) => reward.adoptionId === "adoption-1")
      .sort((a, b) =>
        a.stage === b.stage ? 0 : a.stage === "SURVIVAL_90D" ? -1 : 1,
      );
    expect(rewards).toHaveLength(2);
    expect(rewards[0]).toMatchObject({
      stage: "SURVIVAL_90D",
      amountPi: 0.9,
      status: "LOCKED",
      planterUserId: PLANTER_ID,
    });
    expect(rewards[1]).toMatchObject({
      stage: "SURVIVAL_365D",
      amountPi: 0.9,
      status: "LOCKED",
      planterUserId: PLANTER_ID,
    });

    const replay = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-adopt",
      txid: "abc123",
    });
    expect(replay).toEqual({
      ok: true,
      paymentId: "pay-adopt",
      alreadyCompleted: true,
    });
    expect(
      [...harness.stores.adoptionRewards.values()].filter(
        (reward) => reward.adoptionId === "adoption-1",
      ),
    ).toHaveLength(2);
    expect(names(harness.events.sent)).toEqual(["payments/payment-completed"]);
  });

  it("routes 100% of a MATURED tree adoption to open pots and creates no rewards", async () => {
    const adoption = makeTreeAdoption({
      amountPi: 5,
      tree: {
        ...makeTreeAdoption().tree,
        status: "MATURED",
      },
    });
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-adopt",
        type: "ADOPT_TREE",
        amount: 5,
        purposeId: "adoption-1",
      },
      seed: {
        treeAdoptions: [adoption],
        users: adoptionUsers(),
      },
    });

    await expect(
      harness.settlement.completeU2A(CALLER, {
        paymentId: "pay-adopt",
        txid: "abc123",
      }),
    ).resolves.toMatchObject({ ok: true });

    expect(harness.stores.treeAdoptions.get("adoption-1")).toMatchObject({
      status: "ACTIVE",
      potSharePi: 5,
      escrowSharePi: 0,
    });
    expect([...harness.stores.adoptionRewards.values()]).toHaveLength(0);
  });

  it.each(["FLAGGED", "archived"] as const)(
    "activates cleanly with 100%% to open pots and zero rewards when the tree becomes unadoptable (%s) between approval and completion",
    async (kind) => {
      const adoption = makeTreeAdoption({
        tree: {
          ...makeTreeAdoption().tree,
          ...(kind === "FLAGGED"
            ? { status: "FLAGGED" }
            : { archivedAt: NOW }),
        },
      });
      const { harness } = completionHarness({
        payment: {
          paymentId: "pay-adopt",
          type: "ADOPT_TREE",
          amount: 2,
          purposeId: "adoption-1",
        },
        seed: {
          treeAdoptions: [adoption],
          users: adoptionUsers(),
        },
      });

      await expect(
        harness.settlement.completeU2A(CALLER, {
          paymentId: "pay-adopt",
          txid: "abc123",
        }),
      ).resolves.toMatchObject({ ok: true, alreadyCompleted: false });

      expect(harness.stores.treeAdoptions.get("adoption-1")).toMatchObject({
        status: "ACTIVE",
        paymentId: "pay-adopt",
        potSharePi: 2,
        escrowSharePi: 0,
      });
      expect([...harness.stores.adoptionRewards.values()]).toHaveLength(0);
    },
  );
});

describe("completeU2A and cancelU2A for ADOPT_HEX", () => {
  it("activates the hex adoption and flips badgeActive true only on payment", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-hex",
        type: "ADOPT_HEX",
        amount: 10,
        purposeId: "hex-adoption-1",
      },
      seed: {
        hexAdoptions: [makeHexAdoption()],
        users: adoptionUsers(),
      },
    });

    expect(harness.stores.hexAdoptions.get("hex-adoption-1")?.badgeActive).toBe(
      false,
    );
    await expect(
      harness.settlement.completeU2A(CALLER, {
        paymentId: "pay-hex",
        txid: "abc123",
      }),
    ).resolves.toMatchObject({ ok: true, alreadyCompleted: false });
    expect(harness.stores.hexAdoptions.get("hex-adoption-1")).toMatchObject({
      status: "ACTIVE",
      paymentId: "pay-hex",
      badgeActive: true,
      activatedAt: NOW,
    });
  });

  it("cancels a PENDING adoption when the payment is cancelled", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-hex",
            type: "ADOPT_HEX",
            amount: 10,
            purposeId: "hex-adoption-1",
            status: "INITIALIZED",
          }),
        ],
        hexAdoptions: [makeHexAdoption()],
        users: adoptionUsers(),
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-hex",
        uid: CALLER.uid,
        amount: 10,
        type: "ADOPT_HEX",
        purposeId: "hex-adoption-1",
      }),
    );

    await expect(
      harness.settlement.cancelU2A(ADOPTER_CALLER, "pay-hex"),
    ).resolves.toEqual({
      ok: true,
      paymentId: "pay-hex",
      alreadyCancelled: false,
    });
    expect(harness.stores.payments.get("pay-hex")?.status).toBe("CANCELLED");
    expect(harness.stores.hexAdoptions.get("hex-adoption-1")?.status).toBe(
      "CANCELLED",
    );
  });
});

function createPotPrisma() {
  const delegates = {
    payment: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
      findMany: vi.fn(async (): Promise<unknown[]> => []),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    treeAdoption: {
      findUnique: vi.fn(async (): Promise<unknown> => null),
    },
    pot: {
      findMany: vi.fn(async () => [
        { id: "pot-a", name: TREE_REWARD_POT_NAME, revenueFraction: 1 },
      ]),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const $transaction = vi.fn(
    async (fn: unknown): Promise<unknown> =>
      (fn as (tx: typeof delegates) => Promise<unknown>)(delegates),
  );
  return { ...delegates, $transaction };
}

describe("open pot crediting for adoption payments", () => {
  it("credits ADOPT_TREE by the persisted potSharePi and marks potCreditedAt once", async () => {
    const prisma = createPotPrisma();
    prisma.payment.findUnique.mockResolvedValue({
      status: "COMPLETED",
      isRefunded: false,
      potCreditedAt: null,
      type: "ADOPT_TREE",
      amount: 2,
      purposeId: "adoption-1",
    });
    prisma.treeAdoption.findUnique.mockResolvedValue({ potSharePi: 0.2 });

    const result = await creditOpenPots(prisma as unknown as PrismaClient, {
      amount: 2,
      paymentId: "pay-adopt",
      now: () => NOW,
    });

    expect(result).toMatchObject({ status: "credited", creditedAmount: 0.2 });
    expect(prisma.treeAdoption.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "adoption-1" } }),
    );
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: { id: "pot-a" },
      data: { balance: { increment: 0.2 } },
    });
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        paymentId: "pay-adopt",
        status: "COMPLETED",
        isRefunded: false,
        potCreditedAt: null,
      },
      data: { potCreditedAt: NOW },
    });
  });

  it("credits ADOPT_HEX at 100% of the payment amount", async () => {
    const prisma = createPotPrisma();
    prisma.payment.findUnique.mockResolvedValue({
      status: "COMPLETED",
      isRefunded: false,
      potCreditedAt: null,
      type: "ADOPT_HEX",
      amount: 10,
      purposeId: "hex-adoption-1",
    });

    const result = await creditOpenPots(prisma as unknown as PrismaClient, {
      amount: 10,
      paymentId: "pay-hex",
      now: () => NOW,
    });

    expect(result).toMatchObject({ status: "credited", creditedAmount: 10 });
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: { id: "pot-a" },
      data: { balance: { increment: 10 } },
    });
  });

  it("marks potCreditedAt without crediting when potSharePi is zero", async () => {
    const prisma = createPotPrisma();
    prisma.payment.findUnique.mockResolvedValue({
      status: "COMPLETED",
      isRefunded: false,
      potCreditedAt: null,
      type: "ADOPT_TREE",
      amount: 2,
      purposeId: "adoption-1",
    });
    prisma.treeAdoption.findUnique.mockResolvedValue({ potSharePi: 0 });

    const result = await creditOpenPots(prisma as unknown as PrismaClient, {
      amount: 2,
      paymentId: "pay-adopt",
      now: () => NOW,
    });

    expect(result).toMatchObject({ status: "credited", creditedAmount: 0 });
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { potCreditedAt: NOW },
      }),
    );
  });
});

describe("post-completion worker for adoption payments", () => {
  it("emits pots events for ADOPT_TREE and ADOPT_HEX, and hex confirmation notify + h3 refresh for ADOPT_HEX", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-adopt",
            type: "ADOPT_TREE",
            amount: 2,
            purposeId: "adoption-1",
            status: "COMPLETED",
          }),
          makeStoredPayment({
            paymentId: "pay-hex",
            type: "ADOPT_HEX",
            amount: 10,
            purposeId: "hex-adoption-1",
            status: "COMPLETED",
          }),
        ],
        hexAdoptions: [
          makeHexAdoption({
            status: "ACTIVE",
            paymentId: "pay-hex",
            badgeActive: true,
            activatedAt: NOW,
          }),
        ],
        users: adoptionUsers(),
      },
    });
    const workers = createPaymentWorkers(harness.deps);

    const treeSteps = createSimulatedStepPort();
    await expect(
      workers.afterCompletion("pay-adopt", treeSteps),
    ).resolves.toEqual({ handled: true });
    expect(names(treeSteps.emitted)).toContain("pots/balance-updated");

    const hexSteps = createSimulatedStepPort();
    await expect(
      workers.afterCompletion("pay-hex", hexSteps),
    ).resolves.toEqual({ handled: true });
    expect(names(hexSteps.emitted)).toEqual(
      expect.arrayContaining([
        "pots/balance-updated",
        "notifications/user.notify",
        "h3/cell-stats.refresh",
        "notifications/telegram.post",
      ]),
    );
    const notify = hexSteps.emitted.find(
      (event) => event.name === "notifications/user.notify",
    ) as Extract<PaymentEvent, { name: "notifications/user.notify" }>;
    expect(notify.data.notifications).toEqual([
      expect.objectContaining({
        userId: ADOPTER_ID,
        type: "HEX_ADOPTION_CONFIRMED",
        dedupeKey: "hex-adoption:hex-adoption-1",
        subroute: "/trees",
      }),
    ]);
    const h3 = hexSteps.emitted.find(
      (event) => event.name === "h3/cell-stats.refresh",
    ) as Extract<PaymentEvent, { name: "h3/cell-stats.refresh" }>;
    expect(h3.data).toEqual({
      cells: [
        { h3Index: VALID_RES8, resolution: 8 },
        { h3Index: cellToParent(VALID_RES8, 7), resolution: 7 },
        { h3Index: cellToParent(VALID_RES8, 6), resolution: 6 },
      ],
    });
  });
});

describe("claimAdoptionBonus and ADOPTION_BONUS payout", () => {
  it("CAS-claims CLAIMABLE -> CLAIMED and emits an app-to-user payout event", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [makeAdoptionReward()],
      },
    });

    const result = await harness.settlement.claimAdoptionBonus(
      ADOPTER_CALLER,
      "adoption-reward-1",
    );
    expect(result).toEqual({
      ok: true,
      rewardId: "adoption-reward-1",
      amount: 0.9,
    });
    expect(harness.stores.adoptionRewards.get("adoption-reward-1")).toMatchObject({
      status: "CLAIMED",
      claimedAt: NOW,
    });
    expect(harness.events.sent).toEqual([
      {
        id: "payments/app-to-user:ADOPTION_BONUS:adoption-reward-1",
        name: "payments/app-to-user",
        data: {
          amount: 0.9,
          memo: "MitiMara Adoption Survival Bonus",
          purpose: "adoption-reward-1",
          type: "ADOPTION_BONUS",
          uid: CALLER.uid,
        },
      },
    ]);

    await expect(
      harness.settlement.claimAdoptionBonus(
        ADOPTER_CALLER,
        "adoption-reward-1",
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 409,
      failure: "not_claimable",
    });
  });

  it("rejects non-owner and locked rewards", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [makeAdoptionReward()],
      },
    });
    await expect(
      harness.settlement.claimAdoptionBonus(
        { id: "someone-else", uid: "uid-x" },
        "adoption-reward-1",
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 403,
      failure: "forbidden",
    });

    const locked = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [makeAdoptionReward({ status: "LOCKED" })],
      },
    });
    await expect(
      locked.settlement.claimAdoptionBonus(
        ADOPTER_CALLER,
        "adoption-reward-1",
      ),
    ).resolves.toMatchObject({
      ok: false,
      status: 409,
      failure: "not_claimable",
    });
  });

  it("rolls the reward back to CLAIMABLE when event emission fails", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [makeAdoptionReward()],
      },
    });
    harness.events.failNext(new Error("events down"));

    const result = await harness.settlement.claimAdoptionBonus(
      ADOPTER_CALLER,
      "adoption-reward-1",
    );
    expect(result).toMatchObject({
      ok: false,
      status: 503,
      failure: "provider_unavailable",
      retryable: true,
      committed: false,
    });
    expect(harness.stores.adoptionRewards.get("adoption-reward-1")).toMatchObject({
      status: "CLAIMABLE",
      claimedAt: null,
    });
  });

  it("pays ADOPTION_BONUS through the A2U payout worker and dedupes by (type, purpose)", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [makeAdoptionReward()],
      },
    });
    const workers = createPaymentWorkers(harness.deps);
    const request: PayoutRequest = {
      amount: 0.9,
      memo: "MitiMara Adoption Survival Bonus",
      purpose: "adoption-reward-1",
      uid: CALLER.uid,
      type: "ADOPTION_BONUS",
    };

    const steps = createSimulatedStepPort();
    const first = await workers.payout(request, steps);
    expect(first).toMatchObject({ outcome: "paid" });
    expect(harness.piPayouts.calls).toContainEqual({
      method: "createPayment",
      request: expect.objectContaining({
        type: "ADOPTION_BONUS",
        purpose: "adoption-reward-1",
      }),
    });

    const replaySteps = createSimulatedStepPort();
    const second = await workers.payout(request, replaySteps);
    expect(second.outcome).toBe("already_paid");
    expect(second.paymentId).toBe(first.paymentId);
  });

  it("restores a CLAIMED adoption bonus to CLAIMABLE when its ADOPTION_BONUS payout is cancelled after a submit failure", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [
          makeAdoptionReward({
            status: "CLAIMED",
            claimedAt: NOW,
          }),
        ],
      },
    });
    const workers = createPaymentWorkers(harness.deps);
    const request: PayoutRequest = {
      amount: 0.9,
      memo: "MitiMara Adoption Survival Bonus",
      purpose: "adoption-reward-1",
      uid: CALLER.uid,
      type: "ADOPTION_BONUS",
    };
    harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(request, steps)).rejects.toThrow(
      /Pi submit exploded/,
    );

    expect(harness.stores.adoptionRewards.get("adoption-reward-1")).toMatchObject(
      {
        status: "CLAIMABLE",
        claimedAt: null,
      },
    );
    const retry = await harness.settlement.claimAdoptionBonus(
      ADOPTER_CALLER,
      "adoption-reward-1",
    );
    expect(retry).toMatchObject({ ok: true, rewardId: "adoption-reward-1" });
  });

  it("does not restore a CLAIMED adoption bonus while another active ADOPTION_BONUS payment exists", async () => {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: adoptionUsers(),
        adoptionRewards: [
          makeAdoptionReward({
            status: "CLAIMED",
            claimedAt: NOW,
          }),
        ],
        payments: [
          makeStoredPayment({
            paymentId: "pay-bonus-other",
            type: "ADOPTION_BONUS",
            purposeId: "adoption-reward-1",
            amount: 0.9,
            status: "INITIALIZED",
          }),
        ],
      },
    });

    await expect(
      harness.stores.ports.adoptions.restoreAdoptionBonusClaim(
        "adoption-reward-1",
      ),
    ).resolves.toEqual({ restored: false });
    expect(harness.stores.adoptionRewards.get("adoption-reward-1")).toMatchObject(
      { status: "CLAIMED", claimedAt: NOW },
    );
  });
});
