import { describe, expect, it } from "vitest";

import {
  formatDistanceKm,
  getExchangeStatusMeta,
  getLocalBountyCountdown,
  getLocalBountyStatus,
  getLocalBountyStatusMeta,
  getRecommendationStatusMeta,
  getTreeStageMeta,
  getVerificationBadgeTone,
  isActiveSupporter,
} from "@/lib/app/status-mappers";

describe("getTreeStageMeta", () => {
  it.each([
    ["PLANTED", undefined, "Needs Tree Evidence", "warning"],
    ["LISTED", undefined, "Awaiting Verification", "warning"],
    ["VERIFYING", undefined, "Verification In Progress", "info"],
    ["VERIFIED", undefined, "Quorum Reached", "success"],
    ["PLANTERS_PAID", undefined, "Planter Rewarded", "success"],
    ["VERIFIERS_PAID", undefined, "Verifiers Rewarded", "success"],
    ["MATURED", true, "Verified Authentic", "success"],
    ["MATURED", false, "Marked Fake", "destructive"],
    ["MATURED", undefined, "Matured", "neutral"],
  ] as const)(
    "maps %s with isAuthentic=%s to %s",
    (status, isAuthentic, label, tone) => {
      const result = getTreeStageMeta(status, isAuthentic);

      expect(result.label).toBe(label);
      expect(result.tone).toBe(tone);
      expect(result.shortLabel.length).toBeGreaterThan(0);
      expect(result.description.length).toBeGreaterThan(0);
    },
  );

  it("uses canonical Tree Verification wording without forbidden terms", () => {
    for (const status of [
      "PLANTED",
      "LISTED",
      "VERIFYING",
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
    ] as const) {
      const meta = getTreeStageMeta(status);
      expect(meta.description).not.toMatch(/\b(review|vote|media evidence)\b/i);
    }
  });

  it("describes MATURED authentic and fake outcomes distinctly", () => {
    expect(getTreeStageMeta("MATURED", true).description).toMatch(/authentic/i);
    expect(getTreeStageMeta("MATURED", false).description).toMatch(/fake/i);
  });
});

describe("getVerificationBadgeTone", () => {
  it("maps proof badges to success and failed/missed survival badges to destructive/warning", () => {
    expect(getVerificationBadgeTone(null)).toBe("neutral");
    expect(getVerificationBadgeTone("Planted")).toBe("success");
    expect(getVerificationBadgeTone("90-Day Proven")).toBe("success");
    expect(getVerificationBadgeTone("1-Year Proven")).toBe("success");
    expect(getVerificationBadgeTone("Legacy Verified")).toBe("success");
    expect(getVerificationBadgeTone("90-Day Failed")).toBe("destructive");
    expect(getVerificationBadgeTone("1-Year Failed")).toBe("destructive");
    expect(getVerificationBadgeTone("90-Day Missed")).toBe("warning");
    expect(getVerificationBadgeTone("1-Year Missed")).toBe("warning");
  });
});

describe("local bounty status", () => {
  const now = new Date("2026-12-25T12:00:00.000Z");
  const start = new Date(now.getTime() - 60 * 60 * 1000);
  const end = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

  it("marks bounties without a payment as DRAFT regardless of dates", () => {
    const bounty = { startDate: start, endDate: end, paymentId: null };

    expect(getLocalBountyStatus(bounty, now)).toBe("DRAFT");
    expect(getLocalBountyStatusMeta(bounty, now)).toMatchObject({
      status: "DRAFT",
      label: "Draft",
      tone: "neutral",
    });
    expect(getLocalBountyCountdown(bounty, now)).toBe("Awaiting deposit");
  });

  it("marks future bounties as UPCOMING and counts down start", () => {
    const futureStart = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
    const futureEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const bounty = {
      startDate: futureStart.toISOString(),
      endDate: futureEnd.toISOString(),
      paymentId: "payment-1",
    };

    expect(getLocalBountyStatus(bounty, now)).toBe("UPCOMING");
    expect(getLocalBountyStatusMeta(bounty, now)).toMatchObject({
      status: "UPCOMING",
      label: "Upcoming",
      tone: "info",
    });
    expect(getLocalBountyCountdown(bounty, now)).toBe("Starts in 2d");
  });

  it("marks active paid bounties as LIVE and counts down end", () => {
    const bounty = { startDate: start, endDate: end, paymentId: "payment-1" };

    expect(getLocalBountyStatus(bounty, now)).toBe("LIVE");
    expect(getLocalBountyStatusMeta(bounty, now)).toMatchObject({
      status: "LIVE",
      label: "Live",
      tone: "success",
    });
    expect(getLocalBountyCountdown(bounty, now)).toBe("5d left");
  });

  it("marks ended bounties as ENDED with a non-negative countdown", () => {
    const pastEnd = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const bounty = {
      startDate: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      endDate: pastEnd,
      paymentId: "payment-1",
    };

    expect(getLocalBountyStatus(bounty, now)).toBe("ENDED");
    expect(getLocalBountyStatusMeta(bounty, now)).toMatchObject({
      status: "ENDED",
      label: "Ended",
      tone: "neutral",
    });
    expect(getLocalBountyCountdown(bounty, now)).toBe("Ended");
  });

  it("treats the exact end instant as live and ending now, ending after it", () => {
    const atEnd = {
      startDate: start,
      endDate: now,
      paymentId: "payment-1",
    };
    expect(getLocalBountyStatus(atEnd, now)).toBe("LIVE");
    expect(getLocalBountyCountdown(atEnd, now)).toBe("Ending now");

    const pastEnd = {
      startDate: start,
      endDate: new Date(now.getTime() - 1),
      paymentId: "payment-1",
    };
    expect(getLocalBountyStatus(pastEnd, now)).toBe("ENDED");
    expect(getLocalBountyCountdown(pastEnd, now)).toBe("Ended");
  });

  it("formats sub-day remaining time without negative values", () => {
    const hours = {
      startDate: start,
      endDate: new Date(now.getTime() + 12 * 60 * 60 * 1000),
      paymentId: "payment-1",
    };
    const minutes = {
      startDate: start,
      endDate: new Date(now.getTime() + 30 * 60 * 1000),
      paymentId: "payment-1",
    };

    expect(getLocalBountyCountdown(hours, now)).toBe("12h left");
    expect(getLocalBountyCountdown(minutes, now)).toBe("30m left");
  });
});

describe("formatDistanceKm", () => {
  it("formats finite non-negative distances with two decimals", () => {
    expect(formatDistanceKm(0)).toBe("0.00 km");
    expect(formatDistanceKm(1.236)).toBe("1.24 km");
    expect(formatDistanceKm(1.2)).toBe("1.20 km");
  });

  it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -1])(
    "returns null for invalid distance %s",
    (value) => {
      expect(formatDistanceKm(value)).toBeNull();
    },
  );
});

describe("isActiveSupporter", () => {
  const now = new Date("2026-12-25T12:00:00.000Z");

  it("returns true only when supporterUntil is strictly after now", () => {
    expect(
      isActiveSupporter(
        new Date(now.getTime() + 60_000),
        now,
      ),
    ).toBe(true);
    expect(isActiveSupporter(now, now)).toBe(false);
    expect(
      isActiveSupporter(new Date(now.getTime() - 60_000), now),
    ).toBe(false);
  });

  it("safely parses ISO strings and rejects missing or invalid values", () => {
    expect(
      isActiveSupporter(
        new Date(now.getTime() + 60_000).toISOString(),
        now,
      ),
    ).toBe(true);
    expect(
      isActiveSupporter(
        new Date(now.getTime() - 60_000).toISOString(),
        now,
      ),
    ).toBe(false);
    expect(isActiveSupporter("not-a-date", now)).toBe(false);
    expect(isActiveSupporter(null, now)).toBe(false);
    expect(isActiveSupporter(undefined, now)).toBe(false);
  });
});

describe("getExchangeStatusMeta", () => {
  it("uses canonical labels and never hides PAYMENT_CREATED as PAID", () => {
    const expected = {
      INITIATED: { label: "Initiated", tone: "neutral" },
      VERIFIED: { label: "Verified", tone: "info" },
      PAYMENT_CREATED: { label: "Pi Payment Created", tone: "success" },
      DENIED: { label: "Denied", tone: "destructive" },
    } as const;

    for (const [status, meta] of Object.entries(expected)) {
      const result = getExchangeStatusMeta(
        status as keyof typeof expected,
      );
      expect(result).toMatchObject(meta);
      expect(result.description.length).toBeGreaterThan(0);
    }

    const paymentCreated = getExchangeStatusMeta("PAYMENT_CREATED");
    expect(paymentCreated.label).not.toBe("PAID");
    expect(paymentCreated.description).toMatch(/Pi Payment/);
  });
});

describe("getRecommendationStatusMeta", () => {
  it.each([
    ["PENDING", "Generating", "info"],
    ["COMPLETED", "Ready", "success"],
    ["FAILED", "Failed", "destructive"],
  ] as const)(
    "maps %s to %s",
    (status, label, tone) => {
      const result = getRecommendationStatusMeta(status);

      expect(result.label).toBe(label);
      expect(result.tone).toBe(tone);
      expect(result.description.length).toBeGreaterThan(0);
    },
  );
});
