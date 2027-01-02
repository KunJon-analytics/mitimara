import { trimTrailingSlashes } from "@/lib/shared/guards";

import type {
  DepositBountyRecord,
  PaymentConfig,
  StoredPayment,
} from "../types";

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
  h3CellStatsRefreshHex: (adoptionId: string) =>
    `h3/cell-stats.refresh:hex:${adoptionId}`,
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
      return "Supporter Subscription";
    case "LOCAL_BOUNTY":
      return "Local Bounty Deposit";
    case "CLAIM_REWARD":
      return "Local Bounty Payout";
    case "POINTS_EXCHANGE":
      return "Points Exchange";
    case "EPOCH_PAYOUT":
      return "Epoch Payout";
    case "ADOPT_TREE":
      return "Tree Adoption";
    case "ADOPT_HEX":
      return "Hex Adoption";
    case "ADOPTION_BONUS":
      return "Adoption Survival Bonus";
    default:
      return "Payment";
  }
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

  return `<b>New Local Bounty! 🌳</b>

<b>Title:</b> ${bounty.title}
<b>Total Pool:</b> ${bounty.totalBounty.toFixed(2)} Pi
<b>Location:</b> Latitude: ${bounty.centerLatitude}, Longitude: ${bounty.centerLongitude}
<b>Radius:</b> ${bounty.radius} km
<b>Location Display:</b> ${displayLocation}

<a href="${bountyLink}">Join now</a> and plant or verify trees within the specified radius to earn your share of the Local Bounty! 🌱🌍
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

A user has just initiated a point exchange for Pi.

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
