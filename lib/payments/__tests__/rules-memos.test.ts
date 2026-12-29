import { describe, expect, it } from "vitest";

import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
import { siteConfig } from "@/config/site";
import {
  formatBountyRewardPayoutMemo,
  formatBountyTranchePayoutMemo,
  formatDonationMemo,
  formatEpochPayoutMemo,
  formatLegacyExchangePayoutMemo,
  formatLocalBountyDepositMemo,
  formatPiForMemo,
  formatSubscriptionMemo,
  formatTestRewardPayoutMemo,
  sanitizeMemoTitle,
} from "@/lib/payments/rules";

const formatters: Array<[string, () => string]> = [
  ["donation", () => formatDonationMemo({ amount: 1.5 })],
  ["subscription", () => formatSubscriptionMemo()],
  ["local bounty deposit", () => formatLocalBountyDepositMemo({ amount: 10, bountyTitle: "Park cleanup" })],
  ["bounty reward payout", () => formatBountyRewardPayoutMemo()],
  ["bounty tranche payout", () => formatBountyTranchePayoutMemo()],
  ["epoch payout", () => formatEpochPayoutMemo()],
  ["legacy exchange payout", () => formatLegacyExchangePayoutMemo()],
  ["test reward payout", () => formatTestRewardPayoutMemo()],
];

describe("formatPiForMemo", () => {
  it("rounds finite positive amounts to 7 decimals", () => {
    expect(formatPiForMemo(1)).toBe("1");
    expect(formatPiForMemo(0.1 + 0.2)).toBe("0.3");
    expect(formatPiForMemo(1.23456789)).toBe("1.2345679");
    expect(formatPiForMemo(10)).toBe("10");
  });

  it("returns 0 for invalid, zero, and negative amounts", () => {
    expect(formatPiForMemo(0)).toBe("0");
    expect(formatPiForMemo(-1)).toBe("0");
    expect(formatPiForMemo(Number.NaN)).toBe("0");
    expect(formatPiForMemo(Number.POSITIVE_INFINITY)).toBe("0");
    expect(formatPiForMemo(Number.NEGATIVE_INFINITY)).toBe("0");
  });
});

describe("sanitizeMemoTitle", () => {
  it("collapses whitespace and trims", () => {
    expect(sanitizeMemoTitle("  Park   cleanup \n phase 2 ")).toBe(
      "Park cleanup phase 2",
    );
  });

  it("returns an empty string for blank input", () => {
    expect(sanitizeMemoTitle()).toBe("");
    expect(sanitizeMemoTitle(null)).toBe("");
    expect(sanitizeMemoTitle("   \t\n ")).toBe("");
  });

  it("truncates long titles to maxLength including the ellipsis", () => {
    const title = "A".repeat(60);
    const result = sanitizeMemoTitle(title, 40);
    expect(result).toBe(`${"A".repeat(37)}...`);
    expect(result.length).toBe(40);
    expect(sanitizeMemoTitle(title)).toBe(result);
  });

  it("keeps titles exactly at maxLength untouched", () => {
    const title = "B".repeat(40);
    expect(sanitizeMemoTitle(title, 40)).toBe(title);
  });
});

describe("payment memo formatters", () => {
  it("formats donation memos with site name and stroop-safe amount", () => {
    expect(formatDonationMemo({ amount: 2.5 })).toBe(
      "Donate π2.5 to MitiMara open Revenue Pots",
    );
    expect(formatDonationMemo({ amount: 2.5, siteName: "Custom" })).toBe(
      "Donate π2.5 to Custom open Revenue Pots",
    );
    expect(formatDonationMemo({ amount: 0 })).toBe(
      "Donate π0 to MitiMara open Revenue Pots",
    );
  });

  it("formats subscription memos using configured defaults and overrides", () => {
    expect(formatSubscriptionMemo()).toBe(
      `MitiMara Supporter (π${subscriptionConfig.fee}): +${subscriptionConfig.userPointsPerPi} Ecosystem Points, ${operationalPointsConfig.supporterDurationDays}d status & ${operationalPointsConfig.supporterFreeAiRecs} free AI recs`,
    );
    expect(
      formatSubscriptionMemo({
        amount: 2,
        points: 200,
        supporterDays: 60,
        freeAiRecs: 5,
        siteName: "Custom",
      }),
    ).toBe(
      "Custom Supporter (π2): +200 Ecosystem Points, 60d status & 5 free AI recs",
    );
  });

  it("formats local bounty deposit memos with and without a sanitized title", () => {
    expect(
      formatLocalBountyDepositMemo({ amount: 10, bountyTitle: "  Park   cleanup " }),
    ).toBe("Deposit π10 for MitiMara Local Bounty: Park cleanup");
    expect(
      formatLocalBountyDepositMemo({ amount: 10, bountyTitle: "   " }),
    ).toBe("Deposit π10 to fund MitiMara Local Bounty");
    expect(formatLocalBountyDepositMemo({ amount: 10 })).toBe(
      "Deposit π10 to fund MitiMara Local Bounty",
    );
    expect(
      formatLocalBountyDepositMemo({
        amount: 10,
        bountyTitle: "X".repeat(60),
        siteName: "Custom",
      }),
    ).toBe(`Deposit π10 for Custom Local Bounty: ${"X".repeat(37)}...`);
  });

  it("formats payout memos with default and custom site names", () => {
    expect(formatBountyRewardPayoutMemo()).toBe("MitiMara Local Bounty Payout");
    expect(formatBountyTranchePayoutMemo()).toBe(
      "MitiMara Local Bounty Survival Escrow Payout",
    );
    expect(formatEpochPayoutMemo()).toBe("MitiMara Reward Epoch Payout");
    expect(formatLegacyExchangePayoutMemo()).toBe(
      "MitiMara Legacy Points Exchange Payout",
    );
    expect(formatTestRewardPayoutMemo()).toBe("MitiMara Test Reward Payout");
    expect(formatBountyRewardPayoutMemo({ siteName: "Custom" })).toBe(
      "Custom Local Bounty Payout",
    );
    expect(formatBountyTranchePayoutMemo({ siteName: "Custom" })).toBe(
      "Custom Local Bounty Survival Escrow Payout",
    );
    expect(formatEpochPayoutMemo({ siteName: "Custom" })).toBe(
      "Custom Reward Epoch Payout",
    );
    expect(formatLegacyExchangePayoutMemo({ siteName: "Custom" })).toBe(
      "Custom Legacy Points Exchange Payout",
    );
    expect(formatTestRewardPayoutMemo({ siteName: "Custom" })).toBe(
      "Custom Test Reward Payout",
    );
  });

  it("never returns trailing whitespace", () => {
    for (const [label, format] of formatters) {
      const value = format();
      expect(value, label).toBe(value.trim());
    }
  });

  it("does not contain legacy bounty hunt, contest, or lowercase Mitimara copy", () => {
    for (const [label, format] of formatters) {
      const value = format();
      expect(value, label).not.toMatch(/bounty hunt/i);
      expect(value, label).not.toMatch(/contest/i);
      expect(value, label).not.toContain("Mitimara");
    }
    expect(siteConfig.name).toBe("MitiMara");
  });
});
