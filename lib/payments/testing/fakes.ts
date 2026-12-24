import {
  PaymentPortError,
  type GeocoderPort,
  type HorizonPort,
  type HorizonTransaction,
  type PaymentPortName,
  type PiPaymentSnapshot,
  type PiPayoutPort,
  type PiPlatformPort,
  type PayoutRequest,
} from "../types";

export const DEFAULT_TREE_REWARD_POT_NAME = "Planter / Verifier Rewards Pot";

function clonePiPayment(payment: PiPaymentSnapshot): PiPaymentSnapshot {
  return {
    ...payment,
    status: { ...payment.status },
    transaction: payment.transaction ? { ...payment.transaction } : null,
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
