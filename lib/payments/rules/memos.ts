import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
import { siteConfig } from "@/config/site";

export function formatPiForMemo(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return "0";
  }
  return String(Math.round(amount * 1e7) / 1e7);
}

export function sanitizeMemoTitle(
  title?: string | null,
  maxLength = 40,
): string {
  const sanitized = (title ?? "").replace(/\s+/g, " ").trim();
  if (!sanitized) {
    return "";
  }
  if (maxLength <= 0) {
    return "";
  }
  if (sanitized.length <= maxLength) {
    return sanitized;
  }
  if (maxLength <= 3) {
    return sanitized.slice(0, maxLength);
  }
  return `${sanitized.slice(0, maxLength - 3).trimEnd()}...`;
}

export function formatDonationMemo({
  amount,
  siteName = siteConfig.name,
}: {
  amount: number;
  siteName?: string;
}): string {
  return `Donate π${formatPiForMemo(amount)} to ${siteName} open Revenue Pots`.trim();
}

export function formatSubscriptionMemo({
  amount = subscriptionConfig.fee,
  points = subscriptionConfig.userPointsPerPi,
  supporterDays = operationalPointsConfig.supporterDurationDays,
  freeAiRecs = operationalPointsConfig.supporterFreeAiRecs,
  siteName = siteConfig.name,
}: {
  amount?: number;
  points?: number;
  supporterDays?: number;
  freeAiRecs?: number;
  siteName?: string;
} = {}): string {
  return `${siteName} Supporter (π${formatPiForMemo(amount)}): +${points} Ecosystem Points, ${supporterDays}d status & ${freeAiRecs} free AI recs`.trim();
}

export function formatLocalBountyDepositMemo({
  amount,
  bountyTitle,
  siteName = siteConfig.name,
}: {
  amount: number;
  bountyTitle?: string | null;
  siteName?: string;
}): string {
  const shortTitle = sanitizeMemoTitle(bountyTitle);
  if (shortTitle) {
    return `Deposit π${formatPiForMemo(amount)} for ${siteName} Local Bounty: ${shortTitle}`.trim();
  }
  return `Deposit π${formatPiForMemo(amount)} to fund ${siteName} Local Bounty`.trim();
}

export function formatBountyRewardPayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Local Bounty Payout`.trim();
}

export function formatBountyTranchePayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Local Bounty Survival Escrow Payout`.trim();
}

export function formatAdoptionBonusPayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Adoption Survival Bonus`.trim();
}

export function formatEpochPayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Reward Epoch Payout`.trim();
}

export function formatLegacyExchangePayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Legacy Points Exchange Payout`.trim();
}

export function formatTestRewardPayoutMemo({
  siteName = siteConfig.name,
}: { siteName?: string } = {}): string {
  return `${siteName} Test Reward Payout`.trim();
}
