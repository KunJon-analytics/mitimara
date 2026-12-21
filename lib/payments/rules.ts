import { addDays, isAfter, subDays } from "date-fns";

import {
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
  subscriptionConfig,
} from "@/config/rules";
import { getUserRewards } from "@/lib/local-bounty/utils";

import type {
  BountyClaimDecision,
  BountyClaimSnapshot,
  DepositBountyRecord,
  ExchangeReserveDecision,
  ExchangeReserveSnapshot,
  ExchangeSettleDecision,
  ExchangeSettleSnapshot,
  HorizonTransaction,
  LocalBountyDepositState,
  PaymentCaller,
  PaymentConfig,
  PaymentFailure,
  PiPaymentSnapshot,
  StoredPayment,
  U2APaymentType,
  A2UPaymentType,
} from "./types";

export const STROOP_SCALE = 1e7;
export const AMOUNT_TOLERANCE = 1e-7;
export const ALLOWED_HORIZON_ORIGINS = [
  "https://api.mainnet.minepi.com",
  "https://api.testnet.minepi.com",
] as const;

const HORIZON_TX_PATH = /^\/transactions\/[a-f0-9]+$/i;

export function floorToStroops(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }

  return Math.floor(amount * STROOP_SCALE + 1e-7) / STROOP_SCALE;
}

export function withinStroopTolerance(
  a: number,
  b: number,
  tolerance: number = AMOUNT_TOLERANCE,
): boolean {
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a - b) <= tolerance
  );
}

export function isU2APaymentType(value: string): value is U2APaymentType {
  return (
    value === "DONATE" || value === "SUBSCRIBE" || value === "LOCAL_BOUNTY"
  );
}

export function isA2UPaymentType(value: string): value is A2UPaymentType {
  return value === "CLAIM_REWARD" || value === "POINTS_EXCHANGE";
}

export function validateHorizonTxUrl(
  rawUrl: string,
  allowedOrigins: readonly string[] = ALLOWED_HORIZON_ORIGINS,
): { ok: true; url: string } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Malformed Horizon transaction URL" };
  }

  if (url.protocol !== "https:") {
    return { ok: false, reason: "Horizon transaction URL must use HTTPS" };
  }

  if (url.username !== "" || url.password !== "") {
    return {
      ok: false,
      reason: "Horizon transaction URL must not include credentials",
    };
  }

  if (url.search !== "" || url.hash !== "" || /[?#]/.test(rawUrl)) {
    return {
      ok: false,
      reason: "Horizon transaction URL must not include a query or hash",
    };
  }

  if (!allowedOrigins.includes(url.origin)) {
    return {
      ok: false,
      reason: "Horizon transaction origin is not allowlisted",
    };
  }

  if (!HORIZON_TX_PATH.test(url.pathname)) {
    return {
      ok: false,
      reason: "Horizon transaction path is invalid",
    };
  }

  return { ok: true, url: url.toString() };
}

function failure(
  code: PaymentFailure["failure"],
  status: PaymentFailure["status"],
  message: string,
): PaymentFailure {
  return { ok: false, failure: code, status, message };
}

export function verifyU2AApproval(input: {
  piPayment: PiPaymentSnapshot;
  caller: PaymentCaller;
  bounty: LocalBountyDepositState | null;
}):
  | {
      ok: true;
      type: U2APaymentType;
      amount: number;
      purposeId: string;
    }
  | PaymentFailure {
  const { piPayment, caller, bounty } = input;

  if (piPayment.direction !== "user_to_app") {
    return failure(
      "invalid_request",
      400,
      "Payment must be a user-to-app payment",
    );
  }

  if (piPayment.uid !== caller.uid) {
    return failure(
      "forbidden",
      403,
      "Payment does not belong to the authenticated user",
    );
  }

  if (!isU2APaymentType(piPayment.type)) {
    return failure("unsupported_type", 400, "Unsupported payment type");
  }

  const type = piPayment.type;
  const purposeId = piPayment.purposeId;

  if (!Number.isFinite(piPayment.amount)) {
    return failure("invalid_amount", 400, "Payment amount must be finite");
  }

  if (type === "DONATE") {
    if (piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Donation amount must be greater than zero",
      );
    }

    if (purposeId !== caller.id) {
      return failure(
        "purpose_mismatch",
        400,
        "Donation purpose must be the caller's user id",
      );
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "SUBSCRIBE") {
    if (purposeId !== caller.id) {
      return failure(
        "purpose_mismatch",
        400,
        "Subscription purpose must be the caller's user id",
      );
    }

    if (!withinStroopTolerance(piPayment.amount, subscriptionConfig.fee)) {
      return failure(
        "amount_mismatch",
        400,
        "Subscription amount does not match the configured fee",
      );
    }

    return { ok: true, type, amount: piPayment.amount, purposeId };
  }

  if (type === "LOCAL_BOUNTY") {
    if (!Number.isFinite(piPayment.amount) || piPayment.amount <= 0) {
      return failure(
        "invalid_amount",
        400,
        "Local bounty amount must be greater than zero",
      );
    }
  }

  if (!bounty) {
    return failure("not_found", 404, "Local bounty not found");
  }

  if (bounty.id !== purposeId) {
    return failure(
      "purpose_mismatch",
      400,
      "Payment purpose does not match the local bounty",
    );
  }

  if (bounty.creatorId !== caller.id) {
    return failure(
      "forbidden",
      403,
      "Only the local bounty creator can fund this bounty",
    );
  }

  if (bounty.paymentId !== null) {
    return failure(
      "bounty_already_deposited",
      409,
      "Local bounty already has a deposit",
    );
  }

  if (!withinStroopTolerance(piPayment.amount, bounty.totalBounty)) {
    return failure(
      "amount_mismatch",
      400,
      "Payment amount does not match the local bounty total",
    );
  }

  return { ok: true, type, amount: piPayment.amount, purposeId };
}

export function verifyHorizonTransaction(input: {
  piPayment: PiPaymentSnapshot;
  dbPayment: StoredPayment;
  horizonTx: HorizonTransaction;
  expectedAppWallet: string;
  expectedTxid?: string;
}): { ok: true; txid: string } | { ok: false; reason: string } {
  const { piPayment, dbPayment, horizonTx, expectedAppWallet, expectedTxid } =
    input;

  if (piPayment.direction !== "user_to_app") {
    return { ok: false, reason: "Pi payment is not a user-to-app payment" };
  }

  if (piPayment.transaction === null) {
    return { ok: false, reason: "Pi payment has no blockchain transaction" };
  }

  if (piPayment.transaction.verified !== true) {
    return { ok: false, reason: "Pi transaction is not verified" };
  }

  const txid = piPayment.transaction.txid;

  if (expectedTxid !== undefined && expectedTxid !== txid) {
    return { ok: false, reason: "Transaction id does not match expected txid" };
  }

  if (horizonTx.hash !== txid) {
    return { ok: false, reason: "Horizon transaction hash does not match txid" };
  }

  if (horizonTx.successful !== true) {
    return { ok: false, reason: "Horizon transaction was not successful" };
  }

  if (horizonTx.memoType !== "text") {
    return { ok: false, reason: "Horizon transaction memo type is not text" };
  }

  if (horizonTx.memo !== dbPayment.paymentId) {
    return { ok: false, reason: "Horizon memo does not match payment id" };
  }

  if (piPayment.paymentId !== dbPayment.paymentId) {
    return { ok: false, reason: "Pi payment id does not match stored payment" };
  }

  if (piPayment.toAddress !== expectedAppWallet) {
    return { ok: false, reason: "Pi payment recipient is not the app wallet" };
  }

  if (piPayment.type !== dbPayment.type) {
    return { ok: false, reason: "Pi payment type does not match stored payment" };
  }

  if (piPayment.purposeId !== dbPayment.purposeId) {
    return {
      ok: false,
      reason: "Pi payment purpose does not match stored payment",
    };
  }

  if (!withinStroopTolerance(piPayment.amount, dbPayment.amount)) {
    return {
      ok: false,
      reason: "Pi payment amount does not match stored payment",
    };
  }

  const matchingOperation = horizonTx.operations.find((operation) => {
    if (
      operation.type !== "payment" ||
      operation.assetType !== "native" ||
      operation.to !== expectedAppWallet
    ) {
      return false;
    }

    const operationAmount = Number(operation.amount);
    return (
      Number.isFinite(operationAmount) &&
      operationAmount >= dbPayment.amount - AMOUNT_TOLERANCE
    );
  });

  if (!matchingOperation) {
    return {
      ok: false,
      reason: "Horizon transaction has no matching native payment operation",
    };
  }

  return { ok: true, txid };
}

function bountyClaimReject(
  code: Extract<BountyClaimDecision, { action: "reject" }>["code"],
  status: Extract<BountyClaimDecision, { action: "reject" }>["status"],
  message: string,
): BountyClaimDecision {
  return { action: "reject", code, status, message };
}

export function decideBountyClaim(
  snapshot: BountyClaimSnapshot,
  callerId: string,
  now: Date,
): BountyClaimDecision {
  const reward = snapshot.reward;

  if (!reward) {
    return bountyClaimReject("not_found", 404, "Reward not found");
  }

  if (reward.userId !== callerId) {
    return bountyClaimReject(
      "forbidden",
      403,
      "You can only claim your own reward",
    );
  }

  if (reward.isClaimed) {
    return bountyClaimReject(
      "not_claimable",
      409,
      "Reward has already been claimed",
    );
  }

  if (isAfter(reward.bounty.endDate, now)) {
    return bountyClaimReject(
      "not_claimable",
      409,
      "Local bounty is still active",
    );
  }

  if (reward.bounty.paymentId === null) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has not been funded",
    );
  }

  const remaining = reward.bounty.totalBounty - reward.bounty.bountyClaimed;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has no unclaimed reward remaining",
    );
  }

  const share = getUserRewards({
    bountyClaimed: reward.bounty.bountyClaimed,
    bountyRewards: reward.bounty.unclaimed.map((item) => ({
      treesPlanted: item.treesPlanted,
      treesVerified: item.treesVerified,
    })),
    endDate: reward.bounty.endDate,
    totalBounty: reward.bounty.totalBounty,
    userTreesPlanted: reward.treesPlanted,
    userTreesVerified: reward.treesVerified,
    now,
  });

  let amount = floorToStroops(share);
  if (amount <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  if (
    reward.bounty.bountyClaimed + amount >
    reward.bounty.totalBounty + AMOUNT_TOLERANCE
  ) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward exceeds the remaining bounty",
    );
  }

  const remainingStroops = floorToStroops(remaining);
  if (remainingStroops <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has no unclaimed reward remaining",
    );
  }

  amount = Math.min(amount, remainingStroops);
  if (amount <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  return { action: "claim", amount, uid: reward.uid };
}

function exchangeReserveReject(
  code: Extract<ExchangeReserveDecision, { action: "reject" }>["code"],
  status: Extract<ExchangeReserveDecision, { action: "reject" }>["status"],
  message: string,
): ExchangeReserveDecision {
  return { action: "reject", code, status, message };
}

export function decideExchangeReserve(
  snapshot: ExchangeReserveSnapshot,
  now: Date,
): ExchangeReserveDecision {
  const user = snapshot.user;

  if (!user) {
    return exchangeReserveReject("not_found", 404, "User not found");
  }

  if (
    !Number.isFinite(user.points) ||
    user.points < MIN_EXCHANGE_POINTS
  ) {
    return exchangeReserveReject(
      "insufficient_points",
      400,
      "Insufficient points!",
    );
  }

  if (snapshot.pendingExchangeCount > 0) {
    return exchangeReserveReject(
      "pending_exchange",
      409,
      "Pending exchange!",
    );
  }

  const baseLastExchange = user.lastExchangeAt ?? user.createdAt;
  const nextClaimDate = addDays(baseLastExchange, REWARD_COOLDOWN_DAYS);
  if (isAfter(nextClaimDate, now)) {
    return exchangeReserveReject(
      "cooldown",
      409,
      "You are not yet eligible for your next exchange",
    );
  }

  if (
    !Number.isFinite(user.eligibleAuthTrees) ||
    user.eligibleAuthTrees <= 0
  ) {
    return exchangeReserveReject(
      "no_eligible_trees",
      400,
      "No authentic tree planted or verified!",
    );
  }

  if (
    !Number.isFinite(snapshot.potBalance) ||
    snapshot.potBalance < 1 ||
    !Number.isFinite(snapshot.totalUserPoints) ||
    snapshot.totalUserPoints <= 0
  ) {
    return exchangeReserveReject(
      "invalid_amount",
      400,
      "Exchange amount must be greater than zero",
    );
  }

  const pointsTraded = user.points - STARTER_POINTS;
  const amount = floorToStroops(
    pointsTraded * (snapshot.potBalance / snapshot.totalUserPoints),
  );

  if (!Number.isFinite(amount) || amount <= 0) {
    return exchangeReserveReject(
      "invalid_amount",
      400,
      "Exchange amount must be greater than zero",
    );
  }

  return {
    action: "reserve",
    amount,
    pointsTraded,
    lastExchange: subDays(nextClaimDate, REWARD_COOLDOWN_DAYS),
    type: "PLANTER_VERIFIER",
  };
}

export function decideExchangeSettle(
  snapshot: ExchangeSettleSnapshot,
): ExchangeSettleDecision {
  const exchange = snapshot.exchange;

  if (!exchange || exchange.status !== "INITIATED") {
    return { action: "ignore" };
  }

  if (
    !Number.isFinite(exchange.amount) ||
    exchange.amount <= 0 ||
    !Number.isFinite(exchange.pointsTraded) ||
    exchange.pointsTraded <= 0
  ) {
    return { action: "ignore" };
  }

  if (exchange.userPoints < exchange.pointsTraded + STARTER_POINTS) {
    return {
      action: "deny",
      id: exchange.id,
      reason: "insufficient_points",
    };
  }

  if (exchange.potBalance < exchange.amount) {
    return {
      action: "deny",
      id: exchange.id,
      reason: "insufficient_pot",
    };
  }

  return {
    action: "debit",
    id: exchange.id,
    amount: exchange.amount,
    pointsTraded: exchange.pointsTraded,
    userId: exchange.userId,
    uid: exchange.uid,
    username: exchange.username,
  };
}

export const buildEventId = {
  paymentCompleted: (paymentId: string) =>
    `payments/payment-completed:${paymentId}`,
  appToUser: (type: string, purposeId: string) =>
    `payments/app-to-user:${type}:${purposeId}`,
  bountyDeposited: (paymentId: string) =>
    `payments/bounty-deposited:${paymentId}`,
  potsUpdatedForPayment: (paymentId: string) =>
    `pots/balance-updated:payment:${paymentId}`,
  potsUpdatedForBountyTax: (paymentId: string) =>
    `pots/balance-updated:bounty-tax:${paymentId}`,
  exchangeAdded: (exchangeId: string) =>
    `points/exchange.added:${exchangeId}`,
  tgPaymentCompleted: (paymentId: string) =>
    `notifications/telegram.post:payment-completed:${paymentId}`,
  tgBountyDeposited: (paymentId: string) =>
    `notifications/telegram.post:bounty-deposited:${paymentId}`,
  tgExchangeCreated: (exchangeId: string) =>
    `notifications/telegram.post:exchange-created:${exchangeId}`,
  tgPayoutSent: (paymentId: string) =>
    `notifications/telegram.post:payout-sent:${paymentId}`,
} as const;

export function getPaymentDisplayLabel(type: string): string {
  switch (type) {
    case "DONATE":
      return "Donation";
    case "SUBSCRIBE":
      return "Subscription";
    case "LOCAL_BOUNTY":
      return "Local Bounty Hunt Deposit";
    case "CLAIM_REWARD":
      return "Reward Claim";
    case "POINTS_EXCHANGE":
      return "Points Exchange";
    default:
      return "Payment";
  }
}

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

export function formatCompletedPaymentNotice(
  payment: Pick<StoredPayment, "amount" | "type" | "txId">,
  config: Pick<PaymentConfig, "explorerLink">,
): string {
  const label = getPaymentDisplayLabel(payment.type);
  const baseLink = trimTrailingSlashes(config.explorerLink);
  const txLink = payment.txId ? `${baseLink}/tx/${payment.txId}` : baseLink;

  return `<b>Payment Confirmed!</b> 🎉

<b>Type:</b> ${label}
<b>Amount:</b> ${payment.amount.toFixed(2)} Pi
<b>Transaction Link:</b> <a href="${txLink}">View on Pi Explorer</a>

Thank you for your ${label}!
`;
}

export function formatBountyDepositNotice(
  bounty: DepositBountyRecord,
  location: string | null,
  config: Pick<PaymentConfig, "appUrl">,
): string {
  const bountyLink = `${trimTrailingSlashes(config.appUrl)}/app/local-bounty/${bounty.id}`;
  const displayLocation = location ?? bounty.location ?? "Unknown";

  return `<b>New Local Bounty Hunt Contest! 🌳</b>

<b>Title:</b> ${bounty.title}
<b>Total Bounty:</b> ${bounty.totalBounty.toFixed(2)} Pi tokens
<b>Location:</b> Latitude: ${bounty.centerLatitude}, Longitude: ${bounty.centerLongitude}
<b>Radius:</b> ${bounty.radius} km
<b>Location Display:</b> ${displayLocation}

<a href="${bountyLink}">Join now</a> and plant or verify trees within the specified radius to earn your share of the bounty! 🌱🌍
`;
}

export function formatExchangeCreatedNotice(
  exchange: Readonly<{
    id: string;
    username: string;
    pointsTraded: number;
    amount: number;
  }>,
  config: Pick<PaymentConfig, "appUrl">,
): string {
  const exchangeLink = `${trimTrailingSlashes(config.appUrl)}/app/exchange/ecosystem/${exchange.id}`;

  return `<b>💸 Exchange Notification 💸</b>

A user has just initiated a point exchange for Pi tokens.

<b>Username:</b> ${exchange.username} <b>Points Traded:</b> ${exchange.pointsTraded} <b>Pi Amount:</b> ${exchange.amount.toFixed(2)} Pi

<a href="${exchangeLink}">View Exchange Details</a>

Please review and verify the transaction details. Thank you for your prompt attention!`;
}

export function formatPayoutSentNotice(
  payout: Readonly<{ amount: number; txid: string | null }>,
  config: Pick<PaymentConfig, "explorerLink" | "siteName">,
): string {
  const baseLink = trimTrailingSlashes(config.explorerLink);
  const txLink = payout.txid ? `${baseLink}/tx/${payout.txid}` : baseLink;

  return `<b>💸 Reward Sent! 💸</b>

We are excited to announce that a reward of <b>${payout.amount.toFixed(2)}</b> Pi has been successfully sent out!

Check the transaction details on Pi Explorer: <a href="${txLink}">View Transaction</a>

Thank you for being a valued member of the ${config.siteName} community!
`;
}
