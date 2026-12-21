import type { PiTransactionType } from "@/generated/prisma/enums";
import type { Caller } from "@/lib/auth/core";

export type U2APaymentType = "DONATE" | "SUBSCRIBE" | "LOCAL_BOUNTY";

export type A2UPaymentType = "CLAIM_REWARD" | "POINTS_EXCHANGE";

export type PaymentType = U2APaymentType | A2UPaymentType;

export type PaymentStatus = "INITIALIZED" | "COMPLETED" | "CANCELLED";

export type ExchangeStatus =
  | "INITIATED"
  | "VERIFIED"
  | "PAYMENT_CREATED"
  | "DENIED";

export type PaymentCaller = Readonly<Pick<Caller, "id" | "uid">>;

export type PiPaymentSnapshot = Readonly<{
  paymentId: string;
  uid: string;
  amount: number;
  direction: "user_to_app" | "app_to_user";
  type: string;
  purposeId: string;
  toAddress: string;
  status: Readonly<{
    developerApproved: boolean;
    transactionVerified: boolean;
    developerCompleted: boolean;
    cancelled: boolean;
    userCancelled: boolean;
  }>;
  transaction: Readonly<{
    txid: string;
    verified: boolean;
    txUrl: string;
  }> | null;
}>;

export type HorizonOperation = Readonly<{
  type: string;
  assetType: string;
  to: string;
  amount: string;
}>;

export type HorizonTransaction = Readonly<{
  hash: string;
  successful: boolean;
  memoType: string;
  memo: string;
  operations: readonly HorizonOperation[];
}>;

export type StoredPayment = Readonly<{
  paymentId: string;
  amount: number;
  type: string;
  purposeId: string;
  status: PaymentStatus;
  txId: string | null;
  isRefunded: boolean;
}>;

export type LocalBountyDepositState = Readonly<{
  id: string;
  totalBounty: number;
  paymentId: string | null;
  creatorId: string;
}>;

export type DepositBountyRecord = Readonly<{
  id: string;
  title: string;
  totalBounty: number;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  location: string | null;
  paymentId: string | null;
}>;

export type BountyClaimSnapshot = Readonly<{
  reward: null | Readonly<{
    id: string;
    userId: string;
    uid: string;
    isClaimed: boolean;
    treesPlanted: number;
    treesVerified: number;
    bounty: Readonly<{
      id: string;
      totalBounty: number;
      bountyClaimed: number;
      paymentId: string | null;
      endDate: Date;
      unclaimed: readonly Readonly<{
        treesPlanted: number;
        treesVerified: number;
      }>[];
    }>;
  }>;
}>;

export type BountyClaimDecision =
  | {
      readonly action: "claim";
      readonly amount: number;
      readonly uid: string;
    }
  | {
      readonly action: "reject";
      readonly code: "not_found" | "forbidden" | "not_claimable" | "no_reward";
      readonly status: 403 | 404 | 409;
      readonly message: string;
    };

export type ExchangeReserveSnapshot = Readonly<{
  user: null | Readonly<{
    points: number;
    createdAt: Date;
    lastExchangeAt: Date | null;
    eligibleAuthTrees: number;
  }>;
  pendingExchangeCount: number;
  potBalance: number;
  totalUserPoints: number;
}>;

export type ExchangeReserveDecision =
  | {
      readonly action: "reserve";
      readonly amount: number;
      readonly pointsTraded: number;
      readonly lastExchange: Date;
      readonly type: "PLANTER_VERIFIER";
    }
  | {
      readonly action: "reject";
      readonly code:
        | "not_found"
        | "insufficient_points"
        | "pending_exchange"
        | "cooldown"
        | "no_eligible_trees"
        | "invalid_amount";
      readonly status: 400 | 404 | 409;
      readonly message: string;
    };

export type ExchangeSettleSnapshot = Readonly<{
  exchange: null | Readonly<{
    id: string;
    status: ExchangeStatus;
    amount: number;
    pointsTraded: number;
    userId: string;
    userPoints: number;
    potBalance: number;
    uid: string;
    username: string;
  }>;
}>;

export type ExchangeSettleDecision =
  | {
      readonly action: "debit";
      readonly id: string;
      readonly amount: number;
      readonly pointsTraded: number;
      readonly userId: string;
      readonly uid: string;
      readonly username: string;
    }
  | {
      readonly action: "deny";
      readonly id: string;
      readonly reason: "insufficient_points" | "insufficient_pot";
    }
  | { readonly action: "ignore" };

export type PayoutRequest = Readonly<{
  amount: number;
  memo: string;
  purpose: string;
  uid: string;
  type: A2UPaymentType;
}>;

export type PaymentPortName =
  | "pi_platform"
  | "pi_payouts"
  | "horizon"
  | "geocoder"
  | "store"
  | "events";

export type PaymentPortErrorReason =
  | "not_found"
  | "unavailable"
  | "conflict";

export class PaymentPortError extends Error {
  readonly port: PaymentPortName;
  readonly reason: PaymentPortErrorReason;

  constructor(
    port: PaymentPortName,
    reason: PaymentPortErrorReason,
    message?: string,
  ) {
    super(message ?? `${port}: ${reason}`);
    this.name = "PaymentPortError";
    this.port = port;
    this.reason = reason;
  }
}

export type PaymentFailureCode =
  | "invalid_request"
  | "not_found"
  | "forbidden"
  | "unsupported_type"
  | "amount_mismatch"
  | "purpose_mismatch"
  | "bounty_already_deposited"
  | "payment_conflict"
  | "wrong_status"
  | "transaction_missing"
  | "unverified_transaction"
  | "unknown_payment"
  | "provider_unavailable"
  | "insufficient_points"
  | "pending_exchange"
  | "cooldown"
  | "no_eligible_trees"
  | "not_claimable"
  | "no_reward"
  | "invalid_amount";

export type PaymentFailure = Readonly<{
  ok: false;
  failure: PaymentFailureCode;
  status: 400 | 403 | 404 | 409 | 503;
  message: string;
  retryable?: boolean;
  committed?: boolean;
}>;

export type Settled<T> = ({ readonly ok: true } & T) | PaymentFailure;

export type PaymentEvent =
  | Readonly<{
      id: string;
      name: "payments/payment-completed";
      data: Readonly<{ paymentId: string }>;
    }>
  | Readonly<{
      id: string;
      name: "payments/app-to-user";
      data: Readonly<{
        amount: number;
        memo: string;
        purpose: string;
        uid: string;
        type: PiTransactionType;
      }>;
    }>
  | Readonly<{
      id: string;
      name: "payments/bounty-deposited";
      data: Readonly<{ localHuntId: string; paymentId: string }>;
    }>
  | Readonly<{
      id: string;
      name: "pots/balance-updated";
      data: Readonly<{ amount: number }>;
    }>
  | Readonly<{
      id: string;
      name: "points/exchange.added";
      data: Readonly<{ id: string }>;
    }>
  | Readonly<{
      id: string;
      name: "notifications/telegram.post";
      data: Readonly<{
        message: string;
        type: "BUG_REPORT" | "DEV_MODE" | "BROADCAST" | "ANNOUNCEMENT";
      }>;
    }>;

export type PiPlatformPort = {
  getPayment(paymentId: string): Promise<PiPaymentSnapshot>;
  approve(paymentId: string): Promise<void>;
  complete(paymentId: string, txid: string): Promise<void>;
  cancel(paymentId: string): Promise<void>;
};

export type PiPayoutPort = {
  listIncomplete(): Promise<readonly PiPaymentSnapshot[]>;
  getPayment(paymentId: string): Promise<PiPaymentSnapshot>;
  createPayment(request: PayoutRequest): Promise<string>;
  submitPayment(paymentId: string): Promise<string>;
  completePayment(
    paymentId: string,
    txid: string,
  ): Promise<{ txid: string | null }>;
  cancelPayment(paymentId: string): Promise<void>;
};

export type HorizonPort = {
  getTransaction(txUrl: string): Promise<HorizonTransaction>;
};

export type GeocoderPort = {
  reverse(coords: {
    latitude: number;
    longitude: number;
  }): Promise<string | null>;
};

export type ReserveU2AInput = Readonly<{
  paymentId: string;
  type: U2APaymentType;
  purposeId: string;
  amount: number;
}>;

export type CompleteU2AInput = Readonly<{
  paymentId: string;
  txid: string;
}>;

export type CompleteU2AResult =
  | Readonly<{
      transitioned: true;
      type: string;
      purposeId: string;
      amount: number;
    }>
  | Readonly<{ transitioned: false; status: "COMPLETED" | "CANCELLED" }>;

export type InsertA2UInput = Readonly<{
  paymentId: string;
  type: A2UPaymentType;
  purposeId: string;
  amount: number;
}>;

export type PiPaymentStorePort = {
  findById(paymentId: string): Promise<StoredPayment | null>;
  findActiveByPurpose(
    type: string,
    purposeId: string,
  ): Promise<StoredPayment | null>;
  reserveU2A(
    input: ReserveU2AInput,
  ): Promise<"reserved" | "already_reserved" | "conflict">;
  completeU2A(input: CompleteU2AInput): Promise<CompleteU2AResult>;
  cancelU2A(
    paymentId: string,
  ): Promise<"cancelled" | "already_cancelled" | "completed" | "not_found">;
  insertA2U(input: InsertA2UInput): Promise<void>;
  syncFromPi(
    payment: PiPaymentSnapshot,
    status: PaymentStatus,
    txid?: string,
  ): Promise<void>;
  markSubmitted(paymentId: string, txid: string): Promise<void>;
  markCompleted(paymentId: string, txid: string): Promise<void>;
  getCompleted(paymentId: string): Promise<StoredPayment | null>;
};

export type LocalBountyStorePort = {
  getDepositState(
    localBountyId: string,
  ): Promise<LocalBountyDepositState | null>;
  getForDeposit(
    localBountyId: string,
    paymentId: string,
  ): Promise<DepositBountyRecord | null>;
  setLocation(localBountyId: string, location: string): Promise<void>;
};

export type BountyClaimStorePort = {
  claim(
    rewardId: string,
    callerId: string,
    now: Date,
    decide: (snapshot: BountyClaimSnapshot) => BountyClaimDecision,
  ): Promise<BountyClaimDecision>;
};

export type PointsExchangeStorePort = {
  reserve(
    callerId: string,
    now: Date,
    decide: (snapshot: ExchangeReserveSnapshot) => ExchangeReserveDecision,
  ): Promise<ExchangeReserveDecision & { readonly exchangeId?: string }>;
  settle(
    exchangeId: string,
    decide: (snapshot: ExchangeSettleSnapshot) => ExchangeSettleDecision,
  ): Promise<ExchangeSettleDecision>;
};

export type PaymentStores = {
  payments: PiPaymentStorePort;
  bounties: LocalBountyStorePort;
  claims: BountyClaimStorePort;
  exchanges: PointsExchangeStorePort;
};

export type PaymentEventPort = {
  send(event: PaymentEvent): Promise<void>;
};

export type StepPort = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  emit(stepId: string, event: PaymentEvent): Promise<void>;
};

export type PaymentConfig = Readonly<{
  expectedAppWallet: string;
  allowedHorizonOrigins: readonly string[];
  explorerLink: string;
  appUrl: string;
  siteName: string;
  treeRewardPotName: string;
  amountTolerance: number;
  subscriptionPoints: number;
  minCreatorPoints: number;
  localBountyTax: number;
}>;

export type PaymentSettlementDeps = {
  piPlatform: PiPlatformPort;
  piPayouts: PiPayoutPort;
  horizon: HorizonPort;
  geocoder: GeocoderPort;
  stores: PaymentStores;
  events: PaymentEventPort;
  config: PaymentConfig;
  now?: () => Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: (
    error: unknown,
    eventName: PaymentEvent["name"],
  ) => void;
};

export type PaymentSettlement = {
  approveU2A(
    caller: PaymentCaller,
    paymentId: string,
  ): Promise<Settled<{ paymentId: string; alreadyApproved: boolean }>>;
  completeU2A(
    caller: PaymentCaller,
    input: { paymentId: string; txid?: string },
  ): Promise<Settled<{ paymentId: string; alreadyCompleted: boolean }>>;
  cancelU2A(
    caller: PaymentCaller,
    paymentId: string,
  ): Promise<Settled<{ paymentId: string; alreadyCancelled: boolean }>>;
  recoverIncomplete(
    paymentId: string,
  ): Promise<
    Settled<{
      paymentId: string;
      outcome: "completed" | "already_completed" | "cancelled";
    }>
  >;
  claimReward(
    caller: PaymentCaller,
    rewardId: string,
  ): Promise<Settled<{ rewardId: string; amount: number }>>;
  initiateExchange(
    caller: PaymentCaller,
  ): Promise<Settled<{ exchangeId: string }>>;
};

export type PaymentWorkers = {
  settleExchange(
    exchangeId: string,
    steps: StepPort,
  ): Promise<{ outcome: "payment_created" | "denied" | "ignored" }>;
  payout(
    request: PayoutRequest,
    steps: StepPort,
  ): Promise<{
    outcome: "paid" | "already_paid";
    paymentId: string;
    txid: string | null;
  }>;
  afterCompletion(
    paymentId: string,
    steps: StepPort,
  ): Promise<{ handled: boolean }>;
  finishDeposit(
    input: { paymentId: string; localBountyId: string },
    steps: StepPort,
  ): Promise<{ handled: boolean; location: string | null }>;
};
