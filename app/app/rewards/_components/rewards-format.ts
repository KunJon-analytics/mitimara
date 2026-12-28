import { survivalEscrowConfig } from "@/config/rules";

export const EPOCH_POOL_META = {
  WORK: {
    label: "Planting & Checking",
    code: "Work",
  },
  POLICING: {
    label: "Community Reports",
    code: "Reports",
  },
  REFERRAL: {
    label: "Referrals",
    code: "Referral",
  },
} as const;

export type EpochPoolKey = keyof typeof EPOCH_POOL_META;

export const TRANCHE_STAGE_META = {
  PLANTING: {
    label: "Planting payout",
    description: "Paid after the Local Bounty ends.",
  },
  SURVIVAL_90D: {
    label: "90-day survival payout",
    description: `Paid ${survivalEscrowConfig.day90UnlockOffsetDays} days after the Local Bounty ends.`,
  },
  SURVIVAL_365D: {
    label: "1-year survival payout",
    description: `Paid ${survivalEscrowConfig.day365UnlockOffsetDays} days after the Local Bounty ends.`,
  },
} as const;

export function formatPiAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "0.00";
  }
  if (value < 0.01) {
    return value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 7,
    });
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(
    minutes,
  ).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}
