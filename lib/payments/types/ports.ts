import type {
  A2UPaymentType,
  AdoptionBonusClaimDecision,
  AdoptionBonusClaimRollbackInput,
  BountyClaimDecision,
  BountyClaimSnapshot,
  DepositBountyRecord,
  ExchangeReserveDecision,
  ExchangeReserveSnapshot,
  ExchangeSettleDecision,
  ExchangeSettleSnapshot,
  HexAdoptionDepositState,
  HorizonTransaction,
  LocalBountyDepositState,
  PaymentCaller,
  PaymentEvent,
  PaymentStatus,
  PayoutRequest,
  PiPaymentSnapshot,
  StoredPayment,
  SurvivalTrancheClaimDecision,
  SurvivalTrancheClaimSnapshot,
  TreeAdoptionDepositState,
  U2APaymentType,
} from "./domain";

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
  | "invalid_amount"
  | "exchange_sunset";

export type PaymentFailure = Readonly<{
  ok: false;
  failure: PaymentFailureCode;
  status: 400 | 403 | 404 | 409 | 410 | 503;
  message: string;
  retryable?: boolean;
  committed?: boolean;
}>;

export type Settled<T> = ({ readonly ok: true } & T) | PaymentFailure;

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
  reverseCountryCode?(coords: {
    latitude: number;
    longitude: number;
  }): Promise<string | null>;
};

export type ReserveU2AInput = Readonly<{
  paymentId: string;
  type: U2APaymentType;
  purposeId: string;
  amount: number;
  callerId?: string;
  now?: Date;
}>;

export type ReserveU2AResult =
  | "reserved"
  | "already_reserved"
  | "conflict"
  | "active_payment_exists"
  | "bounty_not_found"
  | "bounty_forbidden"
  | "bounty_already_deposited"
  | "bounty_amount_mismatch"
  | "bounty_expired";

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

export type StaleInitializedU2APayment = {
  paymentId: string;
  type: U2APaymentType;
  purposeId: string;
  createdAt: Date;
};

export type ReconcileStaleU2AResult = {
  scanned: number;
  completed: number;
  alreadyCompleted: number;
  cancelled: number;
  cancelledNotFound: number;
  deferred: number;
  failed: number;
};

export type ReconcileStaleU2AOptions = Readonly<{
  now?: Date;
  thresholdHours?: number;
  purge404GraceHours?: number;
  limit?: number;
}>;

export type PiPaymentStorePort = {
  findById(paymentId: string): Promise<StoredPayment | null>;
  findActiveByPurpose(
    type: string,
    purposeId: string,
  ): Promise<StoredPayment | null>;
  findStaleInitializedU2A(input: {
    olderThan: Date;
    limit: number;
  }): Promise<StaleInitializedU2APayment[]>;
  reserveU2A(input: ReserveU2AInput): Promise<ReserveU2AResult>;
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

export type BountyTrancheClaimRollbackInput = Readonly<{
  trancheRewardId: string;
  callerId: string;
  amount: number;
}>;

export type BountyQuickClaimRollbackInput = Readonly<{
  rewardId: string;
  callerId: string;
  amount: number;
}>;

export type BountyClaimStorePort = {
  claim(
    rewardId: string,
    callerId: string,
    now: Date,
    decide: (snapshot: BountyClaimSnapshot) => BountyClaimDecision,
  ): Promise<BountyClaimDecision>;
  claimTranche(
    trancheRewardId: string,
    callerId: string,
    now: Date,
    decide: (
      snapshot: SurvivalTrancheClaimSnapshot,
    ) => SurvivalTrancheClaimDecision,
  ): Promise<SurvivalTrancheClaimDecision>;
  rollbackTrancheClaim(
    input: BountyTrancheClaimRollbackInput,
  ): Promise<{ rolledBack: boolean }>;
  rollbackQuickClaim(
    input: BountyQuickClaimRollbackInput,
  ): Promise<{ rolledBack: boolean }>;
};

export type AdoptionStorePort = {
  getTreeAdoption(
    adoptionId: string,
  ): Promise<TreeAdoptionDepositState | null>;
  getHexAdoption(adoptionId: string): Promise<HexAdoptionDepositState | null>;
  claimAdoptionBonus(
    rewardId: string,
    callerId: string,
    now: Date,
  ): Promise<AdoptionBonusClaimDecision>;
  rollbackAdoptionBonusClaim(
    input: AdoptionBonusClaimRollbackInput,
  ): Promise<{ rolledBack: boolean }>;
  restoreAdoptionBonusClaim(rewardId: string): Promise<{ restored: boolean }>;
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
  adoptions: AdoptionStorePort;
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
  claimBountyTranche(
    caller: PaymentCaller,
    trancheRewardId: string,
  ): Promise<Settled<{ trancheRewardId: string; amount: number }>>;
  claimAdoptionBonus(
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
  reconcileStaleInitializedU2A(
    options?: ReconcileStaleU2AOptions,
  ): Promise<ReconcileStaleU2AResult>;
};
