import { vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  STARTER_POINTS,
  localBountyLogicConfig,
  subscriptionConfig,
} from "@/config/rules";
import type { Caller } from "@/lib/auth/core";
import { createPrismaPaymentStores } from "@/lib/payments/adapters";
import {
  createTestPaymentHarness,
  type InMemoryBounty,
  type InMemoryClaim,
  type InMemoryExchange,
  type InMemoryPaymentStoreSeed,
  type InMemoryTrancheReward,
  type InMemoryUser,
} from "@/lib/payments/testing";
import type {
  HorizonOperation,
  HorizonTransaction,
  PaymentCaller,
  PaymentEvent,
  PaymentSettlementDeps,
  PiPaymentSnapshot,
  PayoutRequest,
  StoredPayment,
} from "@/lib/payments/types";
import { createPaymentWorkers } from "@/lib/payments/workers";

export const TREE_REWARD_POT_NAME = "Planter / Verifier Rewards Pot";
export const NOW = new Date("2026-12-21T12:00:00.000Z");
export const APP_WALLET = "GAPPWALLET";
export const HORIZON_URL = "https://api.mainnet.minepi.com/transactions/abc123";
export const EXPLORER = "https://explorer.testnet.minepi.com";

export const CALLER: Caller = {
  id: "user-1",
  uid: "uid-1",
  username: "alice",
  points: 200,
  policingPoints: 1,
  isAdmin: false,
};

export const PAYMENT_CALLER: PaymentCaller = {
  id: CALLER.id,
  uid: CALLER.uid,
};

export function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

export type PiPaymentOverrides = Omit<
  Partial<PiPaymentSnapshot>,
  "status" | "transaction"
> & {
  status?: Partial<PiPaymentSnapshot["status"]>;
  transaction?: PiPaymentSnapshot["transaction"];
};

export function makePiPayment(overrides: PiPaymentOverrides = {}): PiPaymentSnapshot {
  const { status, transaction, ...rest } = overrides;
  return {
    paymentId: "pay-1",
    uid: CALLER.uid,
    amount: 10,
    direction: "user_to_app",
    type: "DONATE",
    purposeId: CALLER.id,
    toAddress: APP_WALLET,
    ...rest,
    status: {
      developerApproved: false,
      transactionVerified: false,
      developerCompleted: false,
      cancelled: false,
      userCancelled: false,
      ...status,
    },
    transaction: transaction === undefined ? null : transaction,
  };
}

export function makePayoutPayment(overrides: PiPaymentOverrides = {}): PiPaymentSnapshot {
  const { status, transaction, ...rest } = overrides;
  return {
    paymentId: "payout-1",
    uid: "uid-1",
    amount: 1.5,
    direction: "app_to_user",
    type: "CLAIM_REWARD",
    purposeId: "reward-1",
    toAddress: "",
    ...rest,
    status: {
      developerApproved: false,
      transactionVerified: false,
      developerCompleted: false,
      cancelled: false,
      userCancelled: false,
      ...status,
    },
    transaction: transaction === undefined ? null : transaction,
  };
}

export function makeSnapshot(
  overrides: Partial<PiPaymentSnapshot> = {},
): PiPaymentSnapshot {
  return {
    paymentId: "pay-1",
    uid: "uid-1",
    amount: 10,
    direction: "user_to_app",
    type: "DONATE",
    purposeId: "user-1",
    toAddress: "GAPPWALLET",
    status: {
      developerApproved: false,
      transactionVerified: false,
      developerCompleted: false,
      cancelled: false,
      userCancelled: false,
    },
    transaction: null,
    ...overrides,
  };
}

export function makePaymentDto(overrides: Record<string, unknown> = {}) {
  return {
    identifier: "pay-1",
    user_uid: "uid-1",
    amount: 10,
    memo: "memo",
    metadata: { type: "DONATE", purpose: "user-1" },
    from_address: "GFROM",
    to_address: "GAPPWALLET",
    direction: "user_to_app",
    created_at: "2026-12-21T00:00:00.000Z",
    network: "Pi Testnet",
    status: {
      developer_approved: false,
      transaction_verified: false,
      developer_completed: false,
      cancelled: false,
      user_cancelled: false,
    },
    transaction: null,
    ...overrides,
  };
}

export function makeStoredPayment(overrides: Partial<StoredPayment> = {}): StoredPayment {
  return {
    paymentId: "pay-1",
    amount: 10,
    type: "DONATE",
    purposeId: CALLER.id,
    status: "INITIALIZED",
    txId: null,
    isRefunded: false,
    ...overrides,
  };
}

export type HorizonOverrides = Partial<Omit<HorizonTransaction, "operations">> & {
  amount?: string;
  to?: string;
  operations?: readonly HorizonOperation[];
};

export function makeHorizonTx(overrides: HorizonOverrides = {}): HorizonTransaction {
  const { amount = "10.0000000", to = APP_WALLET, operations, ...rest } = overrides;
  return {
    hash: "abc123",
    successful: true,
    memoType: "text",
    memo: "pay-1",
    ...rest,
    operations: operations ?? [
      {
        type: "payment",
        assetType: "native",
        to,
        amount,
      },
    ],
  };
}

export function makeUser(overrides: Partial<InMemoryUser> = {}): InMemoryUser {
  return {
    id: CALLER.id,
    uid: CALLER.uid,
    username: "alice",
    points: 10,
    createdAt: daysAgo(100),
    lastExchangeAt: null,
    eligibleAuthTrees: 1,
    ...overrides,
  };
}

export function makeWorkerUser(overrides: Partial<InMemoryUser> = {}): InMemoryUser {
  return {
    id: "user-1",
    uid: "uid-1",
    username: "alice",
    points: 200,
    createdAt: new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000),
    lastExchangeAt: null,
    eligibleAuthTrees: 1,
    ...overrides,
  };
}

export function makeBounty(overrides: Partial<InMemoryBounty> = {}): InMemoryBounty {
  return {
    id: "bounty-1",
    title: "Bounty",
    totalBounty: 10,
    bountyClaimed: 0,
    paymentId: null,
    creatorId: CALLER.id,
    endDate: new Date("2099-01-01T00:00:00.000Z"),
    centerLatitude: 1.5,
    centerLongitude: 2.5,
    radius: 5,
    location: null,
    ...overrides,
  };
}

export function makeWorkerBounty(overrides: Partial<InMemoryBounty> = {}): InMemoryBounty {
  return {
    id: "bounty-1",
    title: "Plant trees in Nairobi",
    totalBounty: 100,
    bountyClaimed: 10,
    paymentId: "pay-1",
    creatorId: "user-1",
    endDate: NOW,
    centerLatitude: -1.2921,
    centerLongitude: 36.8219,
    radius: 5,
    location: null,
    ...overrides,
  };
}

export function makeClaim(overrides: Partial<InMemoryClaim> = {}): InMemoryClaim {
  return {
    id: "reward-1",
    localBountyId: "bounty-1",
    userId: CALLER.id,
    treesPlanted: 1,
    treesVerified: 0,
    isClaimed: false,
    ...overrides,
  };
}

export function makeTranche(
  overrides: Partial<InMemoryTrancheReward> = {},
): InMemoryTrancheReward {
  return {
    id: "tranche-1",
    localBountyId: "bounty-1",
    userId: CALLER.id,
    stage: "PLANTING",
    treesPlanted: 1,
    treesVerified: 0,
    isClaimed: false,
    claimedAmount: null,
    ...overrides,
  };
}

export function makeExchange(overrides: Partial<InMemoryExchange> = {}): InMemoryExchange {
  return {
    id: "exchange-1",
    userId: CALLER.id,
    amount: 20,
    pointsTraded: 200,
    status: "INITIATED",
    lastExchange: daysAgo(30),
    type: "PLANTER_VERIFIER",
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    ...overrides,
  };
}

export function makeWorkerExchange(overrides: Partial<InMemoryExchange> = {}): InMemoryExchange {
  return {
    id: "ex-1",
    userId: "user-1",
    amount: 5,
    pointsTraded: 100,
    status: "INITIATED",
    lastExchange: NOW,
    type: "PLANTER_VERIFIER",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function completionHarness(input: {
  payment?: Partial<StoredPayment>;
  pi?: PiPaymentOverrides;
  horizon?: HorizonOverrides;
  seed?: InMemoryPaymentStoreSeed;
  showOnEventError?: boolean;
} = {}) {
  const onEventError = vi.fn();
  const harness = createTestPaymentHarness({
    seed: input.seed,
    onEventError: input.showOnEventError === false ? undefined : onEventError,
  });
  const payment = makeStoredPayment({
    paymentId: "pay-1",
    status: "INITIALIZED",
    ...input.payment,
  });
  harness.stores.payments.set(payment.paymentId, payment);

  const piOverrides: PiPaymentOverrides = {
    paymentId: payment.paymentId,
    type: payment.type,
    purposeId: payment.purposeId,
    amount: payment.amount,
    ...input.pi,
  };
  if (piOverrides.transaction === undefined) {
    piOverrides.transaction = {
      txid: "abc123",
      verified: true,
      txUrl: HORIZON_URL,
    };
  }
  harness.piPlatform.setPayment(makePiPayment(piOverrides));
  harness.horizon.setTransaction(
    makeHorizonTx({
      hash: "abc123",
      memo: payment.paymentId,
      amount: String(payment.amount),
      ...input.horizon,
    }),
  );
  return { harness, onEventError };
}

export const CLAIM_REQUEST: PayoutRequest = {
  amount: 1.5,
  memo: "Reward Payment",
  purpose: "reward-1",
  uid: "uid-1",
  type: "CLAIM_REWARD",
};

export function names(events: readonly PaymentEvent[]): string[] {
  return events.map((event) => event.name);
}

export function setupPayoutWorkers(options: {
  seedPayments?: readonly StoredPayment[];
  incomplete?: readonly PiPaymentSnapshot[];
  payments?: readonly PiPaymentSnapshot[];
  paymentIds?: readonly string[];
  txids?: readonly string[];
} = {}) {
  const harness = createTestPaymentHarness({
    now: NOW,
    seed: { payments: options.seedPayments ?? [] },
  });
  harness.piPayouts.setIncomplete(options.incomplete ?? []);
  for (const payment of options.payments ?? []) {
    harness.piPayouts.setPayment(payment);
  }
  for (const paymentId of options.paymentIds ?? []) {
    harness.piPayouts.nextPaymentId(paymentId);
  }
  for (const txid of options.txids ?? []) {
    harness.piPayouts.nextTxid(txid);
  }
  const workers = createPaymentWorkers(harness.deps);
  return { harness, workers };
}

export function withPayoutPort(
  harness: ReturnType<typeof setupPayoutWorkers>["harness"],
  overrides: Partial<PaymentSettlementDeps["piPayouts"]>,
) {
  harness.deps.piPayouts = { ...harness.deps.piPayouts, ...overrides };
  return createPaymentWorkers(harness.deps);
}

export function payoutCalls(
  harness: ReturnType<typeof setupPayoutWorkers>["harness"],
  method: string,
) {
  return harness.piPayouts.calls.filter((call) => call.method === method);
}

export type FakePrisma = {
  payment: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
  };
  user: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    aggregate: ReturnType<typeof vi.fn>;
  };
  pot: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  localBounty: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  participantReward: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  bountyTrancheReward: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  epochShare: {
    create: ReturnType<typeof vi.fn>;
    createMany: ReturnType<typeof vi.fn>;
  };
  pointsForPiExchange: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  tree: { count: ReturnType<typeof vi.fn> };
  treeVerification: { count: ReturnType<typeof vi.fn> };
  milestoneVerification: { count: ReturnType<typeof vi.fn> };
  treeAdoption: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  hexAdoption: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  adoptionSurvivalReward: {
    createMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  $queryRaw: ReturnType<typeof vi.fn>;
  $transaction: ReturnType<typeof vi.fn>;
  transactionCalls: unknown[];
};

function mockAsync<T>(fallback: T) {
  return vi.fn(async (...args: unknown[]): Promise<T> => {
    void args;
    return fallback;
  });
}

export function createFakePrisma(): FakePrisma {
  const delegates = {
    payment: {
      findUnique: mockAsync<unknown>(null),
      findFirst: mockAsync<unknown>(null),
      findMany: mockAsync<unknown[]>([]),
      create: mockAsync<unknown>({}),
      updateMany: mockAsync<{ count: number }>({ count: 0 }),
      upsert: mockAsync<unknown>({}),
    },
    user: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
      aggregate: mockAsync<unknown>({ _sum: { points: 0 } }),
    },
    pot: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    localBounty: {
      findUnique: mockAsync<unknown>(null),
      findMany: mockAsync<unknown[]>([]),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
      update: mockAsync<unknown>({}),
    },
    participantReward: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    bountyTrancheReward: {
      findUnique: mockAsync<unknown>(null),
      findMany: mockAsync<unknown[]>([]),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    epochShare: {
      create: mockAsync<unknown>({}),
      createMany: mockAsync<unknown>({ count: 0 }),
    },
    pointsForPiExchange: {
      findUnique: mockAsync<unknown>(null),
      findFirst: mockAsync<unknown>(null),
      count: mockAsync<number>(0),
      create: mockAsync<unknown>({ id: "exchange-1" }),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    tree: { count: vi.fn(async () => 0) },
    treeVerification: { count: mockAsync<number>(0) },
    milestoneVerification: { count: mockAsync<number>(0) },
    treeAdoption: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    hexAdoption: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    adoptionSurvivalReward: {
      createMany: mockAsync<{ count: number }>({ count: 0 }),
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
  };
  const transactionCalls: unknown[] = [];
  const $transaction = vi.fn(async (fn: unknown, options?: unknown) => {
    transactionCalls.push(options);
    if (typeof fn !== "function") {
      throw new Error("Expected an interactive transaction");
    }
    return (fn as (tx: typeof delegates) => Promise<unknown>)(delegates);
  });
  const $queryRaw = mockAsync<unknown[]>([]);
  return { ...delegates, $queryRaw, $transaction, transactionCalls };
}

export function setupStores(
  prisma: FakePrisma = createFakePrisma(),
  options: { now?: () => Date } = {},
) {
  const stores = createPrismaPaymentStores(
    prisma as unknown as PrismaClient,
    {
      treeRewardPotName: TREE_REWARD_POT_NAME,
      starterPoints: STARTER_POINTS,
      localBountyTax: localBountyLogicConfig.tax,
      minCreatorPoints: localBountyLogicConfig.minCreatorPoints,
      subscriptionPoints: subscriptionConfig.userPointsPerPi,
      ...(options.now ? { now: options.now } : {}),
    },
  );
  return { stores, prisma };
}
