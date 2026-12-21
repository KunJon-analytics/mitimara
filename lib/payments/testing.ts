import {
  localBountyLogicConfig,
  subscriptionConfig,
} from "@/config/rules";

import { createPaymentSettlement } from "./core";
import {
  ALLOWED_HORIZON_ORIGINS,
  AMOUNT_TOLERANCE,
  floorToStroops,
} from "./rules";
import {
  PaymentPortError,
  type BountyClaimDecision,
  type BountyClaimSnapshot,
  type DepositBountyRecord,
  type ExchangeReserveDecision,
  type ExchangeReserveSnapshot,
  type ExchangeSettleDecision,
  type ExchangeSettleSnapshot,
  type ExchangeStatus,
  type GeocoderPort,
  type HorizonPort,
  type HorizonTransaction,
  type LocalBountyDepositState,
  type PaymentConfig,
  type PaymentEvent,
  type PaymentEventPort,
  type PaymentPortName,
  type PaymentSettlementDeps,
  type PaymentStores,
  type PayoutRequest,
  type PiPaymentSnapshot,
  type PiPayoutPort,
  type PiPlatformPort,
  type StepPort,
  type StoredPayment,
} from "./types";

export const DEFAULT_TREE_REWARD_POT_NAME = "Planter / Verifier Rewards Pot";

const MAX_SERIALIZABLE_RETRIES = 3;

function clonePiPayment(payment: PiPaymentSnapshot): PiPaymentSnapshot {
  return {
    ...payment,
    status: { ...payment.status },
    transaction: payment.transaction ? { ...payment.transaction } : null,
  };
}

function cloneStoredPayment(payment: StoredPayment): StoredPayment {
  return { ...payment };
}

function cloneUser(user: InMemoryUser): InMemoryUser {
  return {
    ...user,
    createdAt: new Date(user.createdAt.getTime()),
    lastExchangeAt: user.lastExchangeAt
      ? new Date(user.lastExchangeAt.getTime())
      : null,
  };
}

function cloneBounty(bounty: InMemoryBounty): InMemoryBounty {
  return { ...bounty, endDate: new Date(bounty.endDate.getTime()) };
}

function cloneClaim(claim: InMemoryClaim): InMemoryClaim {
  return { ...claim };
}

function cloneExchange(exchange: InMemoryExchange): InMemoryExchange {
  return {
    ...exchange,
    lastExchange: new Date(exchange.lastExchange.getTime()),
    createdAt: new Date(exchange.createdAt.getTime()),
    updatedAt: new Date(exchange.updatedAt.getTime()),
  };
}

function normalizePortFailure(
  port: PaymentPortName,
  value: unknown,
): unknown {
  if (
    typeof value === "string" &&
    (value === "not_found" || value === "unavailable" || value === "conflict")
  ) {
    return new PaymentPortError(port, value);
  }
  if (value === undefined) {
    return new PaymentPortError(port, "unavailable");
  }
  return value;
}

export type FakePiPlatformMethod =
  | "getPayment"
  | "approve"
  | "complete"
  | "cancel";

export type FakePiPlatformCall = {
  method: FakePiPlatformMethod;
  paymentId: string;
  txid?: string;
};

export type FakePiPlatform = PiPlatformPort & {
  payments: Map<string, PiPaymentSnapshot>;
  calls: FakePiPlatformCall[];
  setPayment(payment: PiPaymentSnapshot): void;
  getPaymentSnapshot(paymentId: string): PiPaymentSnapshot | undefined;
  failNext(method: FakePiPlatformMethod, error?: unknown): void;
};

export function createFakePiPlatform(
  initialPayments: readonly PiPaymentSnapshot[] = [],
): FakePiPlatform {
  const payments = new Map<string, PiPaymentSnapshot>();
  const calls: FakePiPlatformCall[] = [];
  const failures = new Map<FakePiPlatformMethod, unknown[]>();

  for (const payment of initialPayments) {
    payments.set(payment.paymentId, clonePiPayment(payment));
  }

  function record(
    method: FakePiPlatformMethod,
    paymentId: string,
    txid?: string,
  ): void {
    calls.push(
      txid === undefined
        ? { method, paymentId }
        : { method, paymentId, txid },
    );
  }

  function throwIfFailure(method: FakePiPlatformMethod): void {
    const queue = failures.get(method);
    if (queue && queue.length > 0) {
      throw queue.shift();
    }
  }

  function requirePayment(paymentId: string): PiPaymentSnapshot {
    const payment = payments.get(paymentId);
    if (!payment) {
      throw new PaymentPortError(
        "pi_platform",
        "not_found",
        `Pi payment ${paymentId} not found`,
      );
    }
    return payment;
  }

  return {
    payments,
    calls,
    setPayment(payment) {
      payments.set(payment.paymentId, clonePiPayment(payment));
    },
    getPaymentSnapshot(paymentId) {
      const payment = payments.get(paymentId);
      return payment ? clonePiPayment(payment) : undefined;
    },
    failNext(method, error) {
      const queue = failures.get(method) ?? [];
      queue.push(normalizePortFailure("pi_platform", error));
      failures.set(method, queue);
    },
    async getPayment(paymentId) {
      record("getPayment", paymentId);
      throwIfFailure("getPayment");
      return clonePiPayment(requirePayment(paymentId));
    },
    async approve(paymentId) {
      record("approve", paymentId);
      throwIfFailure("approve");
      const payment = requirePayment(paymentId);
      payments.set(paymentId, {
        ...payment,
        status: { ...payment.status, developerApproved: true },
      });
    },
    async complete(paymentId, txid) {
      record("complete", paymentId, txid);
      throwIfFailure("complete");
      const payment = requirePayment(paymentId);
      payments.set(paymentId, {
        ...payment,
        status: { ...payment.status, developerCompleted: true },
      });
    },
    async cancel(paymentId) {
      record("cancel", paymentId);
      throwIfFailure("cancel");
      const payment = requirePayment(paymentId);
      payments.set(paymentId, {
        ...payment,
        status: { ...payment.status, cancelled: true },
      });
    },
  };
}

export type FakePiPayoutsMethod =
  | "listIncomplete"
  | "getPayment"
  | "createPayment"
  | "submitPayment"
  | "completePayment"
  | "cancelPayment";

export type FakePiPayoutsCall =
  | { method: "listIncomplete" }
  | { method: "getPayment"; paymentId: string }
  | { method: "createPayment"; request: PayoutRequest }
  | { method: "submitPayment"; paymentId: string }
  | { method: "completePayment"; paymentId: string; txid: string }
  | { method: "cancelPayment"; paymentId: string };

export type FakePiPayoutsOptions = {
  incomplete?: readonly PiPaymentSnapshot[];
  payments?: readonly PiPaymentSnapshot[];
  paymentIds?: readonly string[];
  txids?: readonly string[];
};

export type FakePiPayouts = PiPayoutPort & {
  payments: Map<string, PiPaymentSnapshot>;
  incomplete: PiPaymentSnapshot[];
  calls: FakePiPayoutsCall[];
  setIncomplete(payments: readonly PiPaymentSnapshot[]): void;
  setPayment(payment: PiPaymentSnapshot): void;
  nextPaymentId(paymentId: string): void;
  nextTxid(txid: string): void;
  failNext(method: FakePiPayoutsMethod, error?: unknown): void;
};

export function createFakePiPayouts(
  options: FakePiPayoutsOptions = {},
): FakePiPayouts {
  const payments = new Map<string, PiPaymentSnapshot>();
  const incomplete: PiPaymentSnapshot[] = (
    options.incomplete ?? []
  ).map(clonePiPayment);
  const calls: FakePiPayoutsCall[] = [];
  const failures = new Map<FakePiPayoutsMethod, unknown[]>();
  const paymentIdQueue = [...(options.paymentIds ?? [])];
  const txidQueue = [...(options.txids ?? [])];
  let paymentSequence = 0;
  let txSequence = 0;

  for (const payment of options.payments ?? []) {
    payments.set(payment.paymentId, clonePiPayment(payment));
  }
  for (const payment of incomplete) {
    payments.set(payment.paymentId, clonePiPayment(payment));
  }

  function throwIfFailure(method: FakePiPayoutsMethod): void {
    const queue = failures.get(method);
    if (queue && queue.length > 0) {
      throw queue.shift();
    }
  }

  function findPayment(paymentId: string): PiPaymentSnapshot | undefined {
    const stored = payments.get(paymentId);
    if (stored) return stored;
    return incomplete.find((payment) => payment.paymentId === paymentId);
  }

  return {
    payments,
    incomplete,
    calls,
    setIncomplete(next) {
      incomplete.splice(0, incomplete.length, ...next.map(clonePiPayment));
    },
    setPayment(payment) {
      payments.set(payment.paymentId, clonePiPayment(payment));
    },
    nextPaymentId(paymentId) {
      paymentIdQueue.push(paymentId);
    },
    nextTxid(txid) {
      txidQueue.push(txid);
    },
    failNext(method, error) {
      const queue = failures.get(method) ?? [];
      queue.push(normalizePortFailure("pi_payouts", error));
      failures.set(method, queue);
    },
    async listIncomplete() {
      calls.push({ method: "listIncomplete" });
      throwIfFailure("listIncomplete");
      return incomplete.map(clonePiPayment);
    },
    async getPayment(paymentId) {
      calls.push({ method: "getPayment", paymentId });
      throwIfFailure("getPayment");
      const payment = findPayment(paymentId);
      if (!payment) {
        throw new PaymentPortError(
          "pi_payouts",
          "not_found",
          `Pi payout payment ${paymentId} not found`,
        );
      }
      return clonePiPayment(payment);
    },
    async createPayment(request) {
      calls.push({ method: "createPayment", request });
      throwIfFailure("createPayment");
      paymentSequence += 1;
      const paymentId =
        paymentIdQueue.shift() ?? `payout-${paymentSequence}`;
      payments.set(paymentId, {
        paymentId,
        uid: request.uid,
        amount: request.amount,
        direction: "app_to_user",
        type: request.type,
        purposeId: request.purpose,
        toAddress: "",
        status: {
          developerApproved: false,
          transactionVerified: false,
          developerCompleted: false,
          cancelled: false,
          userCancelled: false,
        },
        transaction: null,
      });
      return paymentId;
    },
    async submitPayment(paymentId) {
      calls.push({ method: "submitPayment", paymentId });
      throwIfFailure("submitPayment");
      txSequence += 1;
      const txid =
        txidQueue.shift() ?? txSequence.toString(16).padStart(64, "0");
      const payment = findPayment(paymentId);
      if (payment) {
        const updated: PiPaymentSnapshot = {
          ...payment,
          status: { ...payment.status, transactionVerified: true },
          transaction: {
            txid,
            verified: true,
            txUrl: `https://api.mainnet.minepi.com/transactions/${txid}`,
          },
        };
        payments.set(paymentId, updated);
        const incompleteIndex = incomplete.findIndex(
          (candidate) => candidate.paymentId === paymentId,
        );
        if (incompleteIndex >= 0) {
          incomplete[incompleteIndex] = clonePiPayment(updated);
        }
      }
      return txid;
    },
    async completePayment(paymentId, txid) {
      calls.push({ method: "completePayment", paymentId, txid });
      throwIfFailure("completePayment");
      const payment = findPayment(paymentId);
      if (payment) {
        const updated: PiPaymentSnapshot = {
          ...payment,
          status: { ...payment.status, developerCompleted: true },
        };
        payments.set(paymentId, updated);
        const incompleteIndex = incomplete.findIndex(
          (candidate) => candidate.paymentId === paymentId,
        );
        if (incompleteIndex >= 0) {
          incomplete[incompleteIndex] = clonePiPayment(updated);
        }
      }
      return { txid };
    },
    async cancelPayment(paymentId) {
      calls.push({ method: "cancelPayment", paymentId });
      throwIfFailure("cancelPayment");
      const index = incomplete.findIndex(
        (payment) => payment.paymentId === paymentId,
      );
      if (index >= 0) {
        incomplete.splice(index, 1);
      }
      const payment = findPayment(paymentId);
      if (payment) {
        payments.set(paymentId, {
          ...payment,
          status: { ...payment.status, cancelled: true },
        });
      }
    },
  };
}

export type FakeHorizon = HorizonPort & {
  calls: string[];
  setTransaction(transaction: HorizonTransaction | null): void;
  setTransactionResolver(
    resolver: ((url: string) => HorizonTransaction | Promise<HorizonTransaction>) | null,
  ): void;
  failNext(error?: unknown): void;
};

export function createFakeHorizon(
  initial: HorizonTransaction | null = null,
): FakeHorizon {
  const calls: string[] = [];
  const failures: unknown[] = [];
  let transaction: HorizonTransaction | null = initial
    ? { ...initial, operations: initial.operations.map((op) => ({ ...op })) }
    : null;
  let resolver:
    | ((url: string) => HorizonTransaction | Promise<HorizonTransaction>)
    | null = null;

  function cloneTransaction(tx: HorizonTransaction): HorizonTransaction {
    return {
      ...tx,
      operations: tx.operations.map((operation) => ({ ...operation })),
    };
  }

  return {
    calls,
    setTransaction(next) {
      transaction = next ? cloneTransaction(next) : null;
    },
    setTransactionResolver(next) {
      resolver = next;
    },
    failNext(error) {
      failures.push(
        normalizePortFailure("horizon", error),
      );
    },
    async getTransaction(txUrl) {
      calls.push(txUrl);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (resolver) {
        return cloneTransaction(await resolver(txUrl));
      }
      if (!transaction) {
        throw new PaymentPortError(
          "horizon",
          "not_found",
          "No fake Horizon transaction configured",
        );
      }
      return cloneTransaction(transaction);
    },
  };
}

export type FakeGeocoder = GeocoderPort & {
  calls: { latitude: number; longitude: number }[];
  setLocation(location: string | null): void;
  failNext(error?: unknown): void;
};

export function createFakeGeocoder(
  initialLocation: string | null = null,
): FakeGeocoder {
  const calls: { latitude: number; longitude: number }[] = [];
  const failures: unknown[] = [];
  let location: string | null = initialLocation;

  return {
    calls,
    setLocation(next) {
      location = next;
    },
    failNext(error) {
      failures.push(error ?? new Error("Geocoder unavailable"));
    },
    async reverse(coords) {
      calls.push({ latitude: coords.latitude, longitude: coords.longitude });
      if (failures.length > 0) {
        throw failures.shift();
      }
      return location;
    },
  };
}

export type RecordingPaymentEvents = PaymentEventPort & {
  sent: PaymentEvent[];
  attempted: PaymentEvent[];
  failNext(error?: unknown): void;
};

export function createRecordingPaymentEvents(): RecordingPaymentEvents {
  const sent: PaymentEvent[] = [];
  const attempted: PaymentEvent[] = [];
  const sentIds = new Set<string>();
  const failures: unknown[] = [];

  return {
    sent,
    attempted,
    failNext(error) {
      failures.push(error ?? new Error("Event send failed"));
    },
    async send(event) {
      attempted.push(event);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (sentIds.has(event.id)) {
        return;
      }
      sentIds.add(event.id);
      sent.push(event);
    },
  };
}

export class SimulatedStepCrash extends Error {
  readonly stepId: string;
  readonly kind: "run" | "emit";

  constructor(stepId: string, kind: "run" | "emit") {
    super(`Simulated crash at ${kind} step "${stepId}"`);
    this.name = "SimulatedStepCrash";
    this.stepId = stepId;
    this.kind = kind;
  }
}

export type SimulatedStepPortOptions = {
  failAt?: string | readonly string[] | null;
  failError?: unknown;
  events?: PaymentEventPort;
};

export type SimulatedStepPort = StepPort & {
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
  emitCounts: Record<string, number>;
  emitted: PaymentEvent[];
  lastCrashStep: string | null;
  setFailAt(failAt: string | readonly string[] | null): void;
  resetFailures(): void;
};

export function createSimulatedStepPort(
  options: SimulatedStepPortOptions = {},
): SimulatedStepPort {
  const runMemo = new Map<string, unknown>();
  const emitMemo = new Map<string, true>();
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};
  const emitCounts: Record<string, number> = {};
  const emitted: PaymentEvent[] = [];
  let pendingFailAt = new Set<string>(
    options.failAt == null
      ? []
      : typeof options.failAt === "string"
        ? [options.failAt]
        : options.failAt,
  );
  let lastCrashStep: string | null = null;

  function maybeCrash(stepId: string, kind: "run" | "emit"): void {
    if (!pendingFailAt.has(stepId)) return;
    pendingFailAt.delete(stepId);
    lastCrashStep = stepId;
    throw options.failError ?? new SimulatedStepCrash(stepId, kind);
  }

  const port: SimulatedStepPort = {
    runCounts,
    runAttempts,
    emitCounts,
    emitted,
    get lastCrashStep() {
      return lastCrashStep;
    },
    setFailAt(failAt) {
      pendingFailAt = new Set<string>(
        failAt == null
          ? []
          : typeof failAt === "string"
            ? [failAt]
            : failAt,
      );
    },
    resetFailures() {
      pendingFailAt = new Set<string>();
    },
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      if (runMemo.has(id)) {
        return runMemo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      runMemo.set(id, result);
      maybeCrash(id, "run");
      return result;
    },
    async emit(stepId, event) {
      if (emitMemo.has(stepId)) {
        return;
      }
      if (options.events) {
        await options.events.send(event);
      }
      emitted.push(event);
      emitMemo.set(stepId, true);
      emitCounts[stepId] = (emitCounts[stepId] ?? 0) + 1;
      maybeCrash(stepId, "emit");
    },
  };

  return port;
}

export type InMemoryUser = {
  id: string;
  uid: string;
  username: string;
  points: number;
  createdAt: Date;
  lastExchangeAt: Date | null;
  eligibleAuthTrees: number;
};

export type InMemoryBounty = {
  id: string;
  title: string;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  creatorId: string;
  endDate: Date;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  location: string | null;
};

export type InMemoryClaim = {
  id: string;
  localBountyId: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
};

export type InMemoryExchange = {
  id: string;
  userId: string;
  amount: number;
  pointsTraded: number;
  status: ExchangeStatus;
  lastExchange: Date;
  type: "PLANTER_VERIFIER";
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryPot = {
  name: string;
  balance: number;
};

export type InMemoryPaymentStoreSeed = {
  payments?: readonly StoredPayment[];
  bounties?: readonly InMemoryBounty[];
  claims?: readonly InMemoryClaim[];
  exchanges?: readonly InMemoryExchange[];
  users?: readonly InMemoryUser[];
  pots?: readonly InMemoryPot[];
};

export type InMemoryPaymentStoresOptions = {
  subscriptionPoints?: number;
  minCreatorPoints?: number;
  localBountyTax?: number;
  treeRewardPotName?: string;
  amountTolerance?: number;
  now?: () => Date;
};

export type InMemoryPaymentStoresSnapshot = {
  payments: StoredPayment[];
  bounties: InMemoryBounty[];
  claims: InMemoryClaim[];
  exchanges: InMemoryExchange[];
  users: InMemoryUser[];
  pots: InMemoryPot[];
};

export type InMemoryPaymentStores = {
  payments: Map<string, StoredPayment>;
  bounties: Map<string, InMemoryBounty>;
  claims: Map<string, InMemoryClaim>;
  exchanges: Map<string, InMemoryExchange>;
  users: Map<string, InMemoryUser>;
  pots: Map<string, InMemoryPot>;
  ports: PaymentStores;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryPaymentStoresSnapshot;
  setPotBalance(balance: number): void;
};

type P2034Error = Error & { code: "P2034" };

function createP2034Error(): P2034Error {
  const error = new Error(
    "Transaction failed due to a write conflict or a deadlock",
  ) as P2034Error;
  error.code = "P2034";
  return error;
}

function isP2034Error(error: unknown): error is P2034Error {
  return (
    error instanceof Error &&
    (error as Partial<P2034Error>).code === "P2034"
  );
}

export function createInMemoryPaymentStores(
  seed: InMemoryPaymentStoreSeed = {},
  options: InMemoryPaymentStoresOptions = {},
): InMemoryPaymentStores {
  const subscriptionPoints =
    options.subscriptionPoints ?? subscriptionConfig.userPointsPerPi;
  const minCreatorPoints =
    options.minCreatorPoints ?? localBountyLogicConfig.minCreatorPoints;
  const localBountyTax =
    options.localBountyTax ?? localBountyLogicConfig.tax;
  const treeRewardPotName =
    options.treeRewardPotName ?? DEFAULT_TREE_REWARD_POT_NAME;
  const amountTolerance = options.amountTolerance ?? AMOUNT_TOLERANCE;
  const clock = options.now ?? (() => new Date());

  const payments = new Map<string, StoredPayment>();
  const bounties = new Map<string, InMemoryBounty>();
  const claims = new Map<string, InMemoryClaim>();
  const exchanges = new Map<string, InMemoryExchange>();
  const users = new Map<string, InMemoryUser>();
  const pots = new Map<string, InMemoryPot>();
  const stats = { p2034Injected: 0, p2034Retries: 0 };
  let pendingP2034 = 0;
  let exchangeSequence = 0;

  for (const payment of seed.payments ?? []) {
    payments.set(payment.paymentId, cloneStoredPayment(payment));
  }
  for (const bounty of seed.bounties ?? []) {
    bounties.set(bounty.id, cloneBounty(bounty));
  }
  for (const claim of seed.claims ?? []) {
    claims.set(claim.id, cloneClaim(claim));
  }
  for (const exchange of seed.exchanges ?? []) {
    exchanges.set(exchange.id, cloneExchange(exchange));
  }
  for (const user of seed.users ?? []) {
    users.set(user.id, cloneUser(user));
  }
  for (const pot of seed.pots ?? []) {
    pots.set(pot.name, { ...pot });
  }
  if (!pots.has(treeRewardPotName)) {
    pots.set(treeRewardPotName, { name: treeRewardPotName, balance: 0 });
  }

  function injectP2034IfPending(): void {
    if (pendingP2034 <= 0) return;
    pendingP2034 -= 1;
    stats.p2034Injected += 1;
    throw createP2034Error();
  }

  async function withSerializableRetry<T>(
    fn: () => Promise<T> | T,
  ): Promise<T> {
    let attempt = 0;
    for (;;) {
      try {
        return await fn();
      } catch (error) {
        if (isP2034Error(error) && attempt < MAX_SERIALIZABLE_RETRIES) {
          attempt += 1;
          stats.p2034Retries += 1;
          continue;
        }
        throw error;
      }
    }
  }

  function nextExchangeId(): string {
    let candidate: string;
    do {
      exchangeSequence += 1;
      candidate = `exchange-${exchangeSequence}`;
    } while (exchanges.has(candidate));
    return candidate;
  }

  function buildClaimSnapshot(rewardId: string): BountyClaimSnapshot {
    const claim = claims.get(rewardId);
    if (!claim) {
      return { reward: null };
    }
    const bounty = bounties.get(claim.localBountyId);
    if (!bounty) {
      return { reward: null };
    }
    const user = users.get(claim.userId);
    const unclaimed = [...claims.values()]
      .filter(
        (candidate) =>
          candidate.localBountyId === bounty.id && !candidate.isClaimed,
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((candidate) => ({
        treesPlanted: candidate.treesPlanted,
        treesVerified: candidate.treesVerified,
      }));

    return {
      reward: {
        id: claim.id,
        userId: claim.userId,
        uid: user?.uid ?? "",
        isClaimed: claim.isClaimed,
        treesPlanted: claim.treesPlanted,
        treesVerified: claim.treesVerified,
        bounty: {
          id: bounty.id,
          totalBounty: bounty.totalBounty,
          bountyClaimed: bounty.bountyClaimed,
          paymentId: bounty.paymentId,
          endDate: new Date(bounty.endDate.getTime()),
          unclaimed,
        },
      },
    };
  }

  function buildExchangeReserveSnapshot(
    callerId: string,
  ): ExchangeReserveSnapshot {
    const user = users.get(callerId);
    const totalUserPoints = [...users.values()].reduce(
      (sum, candidate) =>
        sum + (Number.isFinite(candidate.points) ? candidate.points : 0),
      0,
    );
    const potBalance = pots.get(treeRewardPotName)?.balance ?? 0;
    if (!user) {
      return {
        user: null,
        pendingExchangeCount: 0,
        potBalance,
        totalUserPoints,
      };
    }
    const pendingExchangeCount = [...exchanges.values()].filter(
      (exchange) =>
        exchange.userId === callerId && exchange.status === "INITIATED",
    ).length;

    return {
      user: {
        points: user.points,
        createdAt: new Date(user.createdAt.getTime()),
        lastExchangeAt: user.lastExchangeAt
          ? new Date(user.lastExchangeAt.getTime())
          : null,
        eligibleAuthTrees: user.eligibleAuthTrees,
      },
      pendingExchangeCount,
      potBalance,
      totalUserPoints,
    };
  }

  function buildExchangeSettleSnapshot(
    exchangeId: string,
  ): ExchangeSettleSnapshot {
    const exchange = exchanges.get(exchangeId);
    if (!exchange) {
      return { exchange: null };
    }
    const user = users.get(exchange.userId);
    return {
      exchange: {
        id: exchange.id,
        status: exchange.status,
        amount: exchange.amount,
        pointsTraded: exchange.pointsTraded,
        userId: exchange.userId,
        userPoints: user?.points ?? 0,
        potBalance: pots.get(treeRewardPotName)?.balance ?? 0,
        uid: user?.uid ?? "",
        username: user?.username ?? "",
      },
    };
  }

  function applyU2AFulfillment(payment: StoredPayment): void {
    if (payment.type === "SUBSCRIBE") {
      const user = users.get(payment.purposeId);
      if (user) {
        users.set(user.id, {
          ...user,
          points: user.points + subscriptionPoints,
        });
      }
    }

    if (payment.type === "LOCAL_BOUNTY") {
      const bounty = bounties.get(payment.purposeId);
      if (bounty && bounty.paymentId === null) {
        const tax = floorToStroops(bounty.totalBounty * localBountyTax);
        bounties.set(bounty.id, {
          ...bounty,
          paymentId: payment.paymentId,
          bountyClaimed: bounty.bountyClaimed + tax,
        });
        const creator = users.get(bounty.creatorId);
        if (creator) {
          users.set(creator.id, {
            ...creator,
            points: creator.points + minCreatorPoints * 3,
          });
        }
      }
    }
  }

  const ports: PaymentStores = {
    payments: {
      async findById(paymentId) {
        const payment = payments.get(paymentId);
        return payment ? cloneStoredPayment(payment) : null;
      },
      async findActiveByPurpose(type, purposeId) {
        const matches = [...payments.values()].filter(
          (payment) =>
            payment.type === type &&
            payment.purposeId === purposeId &&
            payment.status !== "CANCELLED",
        );
        const match =
          matches.find((payment) => payment.status === "COMPLETED") ??
          matches[0];
        return match ? cloneStoredPayment(match) : null;
      },
      async reserveU2A(input) {
        const existing = payments.get(input.paymentId);
        if (existing) {
          const matches =
            existing.status === "INITIALIZED" &&
            existing.type === input.type &&
            existing.purposeId === input.purposeId &&
            Math.abs(existing.amount - input.amount) <= amountTolerance;
          return matches ? "already_reserved" : "conflict";
        }
        payments.set(input.paymentId, {
          paymentId: input.paymentId,
          amount: input.amount,
          type: input.type,
          purposeId: input.purposeId,
          status: "INITIALIZED",
          txId: null,
          isRefunded: false,
        });
        return "reserved";
      },
      async completeU2A(input) {
        const payment = payments.get(input.paymentId);
        if (!payment) {
          throw new PaymentPortError(
            "store",
            "not_found",
            "Payment not found",
          );
        }
        if (payment.status === "COMPLETED") {
          return { transitioned: false, status: "COMPLETED" };
        }
        if (payment.status === "CANCELLED") {
          return { transitioned: false, status: "CANCELLED" };
        }
        const completed: StoredPayment = {
          ...payment,
          status: "COMPLETED",
          txId: input.txid,
        };
        payments.set(input.paymentId, completed);
        applyU2AFulfillment(completed);
        return {
          transitioned: true,
          type: completed.type,
          purposeId: completed.purposeId,
          amount: completed.amount,
        };
      },
      async cancelU2A(paymentId) {
        const payment = payments.get(paymentId);
        if (!payment) {
          return "not_found";
        }
        if (payment.status === "COMPLETED") {
          return "completed";
        }
        if (payment.status === "CANCELLED") {
          return "already_cancelled";
        }
        payments.set(paymentId, { ...payment, status: "CANCELLED" });
        return "cancelled";
      },
      async insertA2U(input) {
        if (payments.has(input.paymentId)) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment already exists",
          );
        }
        payments.set(input.paymentId, {
          paymentId: input.paymentId,
          amount: input.amount,
          type: input.type,
          purposeId: input.purposeId,
          status: "INITIALIZED",
          txId: null,
          isRefunded: false,
        });
      },
      async syncFromPi(payment, status, txid) {
        const existing = payments.get(payment.paymentId);
        if (existing?.status === "COMPLETED") {
          return;
        }
        payments.set(payment.paymentId, {
          paymentId: payment.paymentId,
          amount: payment.amount,
          type: payment.type,
          purposeId: payment.purposeId,
          status,
          txId: txid ?? existing?.txId ?? payment.transaction?.txid ?? null,
          isRefunded: existing?.isRefunded ?? false,
        });
      },
      async markSubmitted(paymentId, txid) {
        const existing = payments.get(paymentId);
        if (!existing) {
          throw new PaymentPortError(
            "store",
            "not_found",
            "Payment not found",
          );
        }
        if (existing.status === "INITIALIZED") {
          payments.set(paymentId, { ...existing, txId: txid });
        }
      },
      async markCompleted(paymentId, txid) {
        const existing = payments.get(paymentId);
        if (!existing) {
          throw new PaymentPortError(
            "store",
            "not_found",
            "Payment not found",
          );
        }
        payments.set(paymentId, {
          ...existing,
          status: "COMPLETED",
          txId: txid,
        });
      },
      async getCompleted(paymentId) {
        const payment = payments.get(paymentId);
        if (!payment || payment.status !== "COMPLETED") return null;
        return cloneStoredPayment(payment);
      },
    },
    bounties: {
      async getDepositState(localBountyId): Promise<LocalBountyDepositState | null> {
        const bounty = bounties.get(localBountyId);
        if (!bounty) return null;
        return {
          id: bounty.id,
          totalBounty: bounty.totalBounty,
          paymentId: bounty.paymentId,
          creatorId: bounty.creatorId,
        };
      },
      async getForDeposit(
        localBountyId,
        paymentId,
      ): Promise<DepositBountyRecord | null> {
        const bounty = bounties.get(localBountyId);
        if (!bounty) return null;
        const depositPaymentId = bounty.paymentId;
        if (depositPaymentId === null || depositPaymentId !== paymentId) {
          return null;
        }
        return {
          id: bounty.id,
          title: bounty.title,
          totalBounty: bounty.totalBounty,
          centerLatitude: bounty.centerLatitude,
          centerLongitude: bounty.centerLongitude,
          radius: bounty.radius,
          location: bounty.location,
          paymentId: depositPaymentId,
        };
      },
      async setLocation(localBountyId, location) {
        const bounty = bounties.get(localBountyId);
        if (!bounty) {
          throw new PaymentPortError(
            "store",
            "not_found",
            "Local bounty not found",
          );
        }
        bounties.set(localBountyId, { ...bounty, location });
      },
    },
    claims: {
      async claim(rewardId, callerId, now, decide) {
        return withSerializableRetry(() => {
          const snapshot = buildClaimSnapshot(rewardId);
          const decision: BountyClaimDecision = decide(snapshot);
          injectP2034IfPending();
          if (decision.action === "claim") {
            const claim = claims.get(rewardId);
            const bounty = claim
              ? bounties.get(claim.localBountyId)
              : undefined;
            if (!claim || !bounty) {
              throw new PaymentPortError(
                "store",
                "not_found",
                "Reward not found",
              );
            }
            claims.set(rewardId, { ...claim, isClaimed: true });
            bounties.set(bounty.id, {
              ...bounty,
              bountyClaimed: bounty.bountyClaimed + decision.amount,
            });
          }
          void callerId;
          void now;
          return decision;
        });
      },
    },
    exchanges: {
      async reserve(callerId, now, decide) {
        return withSerializableRetry<
          ExchangeReserveDecision & { readonly exchangeId?: string }
        >(() => {
          const snapshot = buildExchangeReserveSnapshot(callerId);
          const decision: ExchangeReserveDecision = decide(snapshot);
          injectP2034IfPending();
          if (decision.action === "reject") {
            return decision;
          }
          const exchangeId = nextExchangeId();
          exchanges.set(exchangeId, {
            id: exchangeId,
            userId: callerId,
            amount: decision.amount,
            pointsTraded: decision.pointsTraded,
            status: "INITIATED",
            lastExchange: new Date(decision.lastExchange.getTime()),
            type: decision.type,
            createdAt: new Date(now.getTime()),
            updatedAt: new Date(now.getTime()),
          });
          const user = users.get(callerId);
          if (user) {
            users.set(user.id, {
              ...user,
              lastExchangeAt: new Date(now.getTime()),
            });
          }
          return { ...decision, exchangeId };
        });
      },
      async settle(exchangeId, decide) {
        return withSerializableRetry<ExchangeSettleDecision>(() => {
          const snapshot = buildExchangeSettleSnapshot(exchangeId);
          const decision: ExchangeSettleDecision = decide(snapshot);
          injectP2034IfPending();
          if (decision.action === "ignore") {
            return decision;
          }
          const exchange = exchanges.get(exchangeId);
          if (!exchange) {
            return decision;
          }
          const currentNow = clock();
          if (decision.action === "deny") {
            exchanges.set(exchangeId, {
              ...exchange,
              status: "DENIED",
              updatedAt: new Date(currentNow.getTime()),
            });
            return decision;
          }
          const user = users.get(exchange.userId);
          if (user) {
            users.set(user.id, {
              ...user,
              points: user.points - decision.pointsTraded,
            });
          }
          const pot = pots.get(treeRewardPotName);
          if (pot) {
            pots.set(pot.name, {
              ...pot,
              balance: pot.balance - decision.amount,
            });
          }
          exchanges.set(exchangeId, {
            ...exchange,
            status: "PAYMENT_CREATED",
            updatedAt: new Date(currentNow.getTime()),
          });
          return decision;
        });
      },
    },
  };

  return {
    payments,
    bounties,
    claims,
    exchanges,
    users,
    pots,
    ports,
    stats,
    failNextWithP2034(count = 1) {
      const normalized = Number.isFinite(count) ? Math.floor(count) : 1;
      pendingP2034 += normalized > 0 ? normalized : 1;
    },
    snapshot() {
      return {
        payments: [...payments.values()]
          .map(cloneStoredPayment)
          .sort((a, b) => a.paymentId.localeCompare(b.paymentId)),
        bounties: [...bounties.values()]
          .map(cloneBounty)
          .sort((a, b) => a.id.localeCompare(b.id)),
        claims: [...claims.values()]
          .map(cloneClaim)
          .sort((a, b) => a.id.localeCompare(b.id)),
        exchanges: [...exchanges.values()]
          .map(cloneExchange)
          .sort((a, b) => a.id.localeCompare(b.id)),
        users: [...users.values()]
          .map(cloneUser)
          .sort((a, b) => a.id.localeCompare(b.id)),
        pots: [...pots.values()]
          .map((pot) => ({ ...pot }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    setPotBalance(balance) {
      pots.set(treeRewardPotName, {
        name: treeRewardPotName,
        balance,
      });
    },
  };
}

export const DEFAULT_TEST_PAYMENT_CONFIG: PaymentConfig = {
  expectedAppWallet: "GAPPWALLET",
  allowedHorizonOrigins: ALLOWED_HORIZON_ORIGINS,
  explorerLink: "https://explorer.testnet.minepi.com",
  appUrl: "https://app.example.test",
  siteName: "MitiMara",
  treeRewardPotName: DEFAULT_TREE_REWARD_POT_NAME,
  amountTolerance: AMOUNT_TOLERANCE,
  subscriptionPoints: subscriptionConfig.userPointsPerPi,
  minCreatorPoints: localBountyLogicConfig.minCreatorPoints,
  localBountyTax: localBountyLogicConfig.tax,
};

export type TestPaymentHarnessOverrides = {
  piPlatform?: FakePiPlatform;
  piPayouts?: FakePiPayouts;
  horizon?: FakeHorizon;
  geocoder?: FakeGeocoder;
  stores?: InMemoryPaymentStores;
  seed?: InMemoryPaymentStoreSeed;
  events?: RecordingPaymentEvents;
  config?: Partial<PaymentConfig>;
  now?: Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: PaymentSettlementDeps["onEventError"];
};

export function createTestPaymentHarness(
  overrides: TestPaymentHarnessOverrides = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2026-12-21T12:00:00.000Z")).getTime(),
  );
  const now = () => new Date(currentNow.getTime());
  const setNow = (date: Date) => {
    currentNow = new Date(date.getTime());
  };

  const config: PaymentConfig = {
    ...DEFAULT_TEST_PAYMENT_CONFIG,
    ...overrides.config,
  };
  const stores =
    overrides.stores ??
    createInMemoryPaymentStores(overrides.seed, {
      subscriptionPoints: config.subscriptionPoints,
      minCreatorPoints: config.minCreatorPoints,
      localBountyTax: config.localBountyTax,
      treeRewardPotName: config.treeRewardPotName,
      amountTolerance: config.amountTolerance,
      now,
    });
  const piPlatform = overrides.piPlatform ?? createFakePiPlatform();
  const piPayouts = overrides.piPayouts ?? createFakePiPayouts();
  const horizon = overrides.horizon ?? createFakeHorizon();
  const geocoder = overrides.geocoder ?? createFakeGeocoder();
  const events = overrides.events ?? createRecordingPaymentEvents();

  let revalidatedCount = 0;
  const customRevalidate = overrides.revalidateApp;
  const revalidateApp = async () => {
    revalidatedCount += 1;
    await customRevalidate?.();
  };

  const deps: PaymentSettlementDeps = {
    piPlatform,
    piPayouts,
    horizon,
    geocoder,
    stores: stores.ports,
    events,
    config,
    now,
    revalidateApp,
    onEventError: overrides.onEventError,
  };

  const settlement = createPaymentSettlement(deps);

  return {
    settlement,
    deps,
    stores,
    piPlatform,
    piPayouts,
    horizon,
    geocoder,
    events,
    config,
    now,
    setNow,
    get revalidatedCount() {
      return revalidatedCount;
    },
  };
}

export type TestPaymentHarness = ReturnType<typeof createTestPaymentHarness>;
