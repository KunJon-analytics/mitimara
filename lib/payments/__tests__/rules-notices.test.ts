import { describe, expect, it } from "vitest";

import {
  buildEventId,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
  formatExchangeCreatedNotice,
  formatPayoutSentNotice,
  getPaymentDisplayLabel,
} from "@/lib/payments/rules";

describe("buildEventId", () => {
  it("generates deterministic IDs for all 10 event keys", () => {
    const ids = [
      buildEventId.paymentCompleted("x"),
      buildEventId.appToUser("CLAIM_REWARD", "x"),
      buildEventId.bountyDeposited("x"),
      buildEventId.potsUpdatedForPayment("x"),
      buildEventId.potsUpdatedForBountyTax("x"),
      buildEventId.exchangeAdded("x"),
      buildEventId.tgPaymentCompleted("x"),
      buildEventId.tgBountyDeposited("x"),
      buildEventId.tgExchangeCreated("x"),
      buildEventId.tgPayoutSent("x"),
    ];

    expect(ids).toEqual([
      "payments/payment-completed:x",
      "payments/app-to-user:CLAIM_REWARD:x",
      "payments/bounty-deposited:x",
      "pots/balance-updated:payment:x",
      "pots/balance-updated:bounty-tax:x",
      "points/exchange.added:x",
      "notifications/telegram.post:payment-completed:x",
      "notifications/telegram.post:bounty-deposited:x",
      "notifications/telegram.post:exchange-created:x",
      "notifications/telegram.post:payout-sent:x",
    ]);
    expect(new Set(ids).size).toBe(10);
    expect(buildEventId.paymentCompleted("x")).toBe(
      buildEventId.paymentCompleted("x"),
    );
    expect(buildEventId.appToUser("POINTS_EXCHANGE", "x")).toBe(
      "payments/app-to-user:POINTS_EXCHANGE:x",
    );
  });
});

describe("payment display labels and notices", () => {
  it("maps every payment type label with a Payment fallback", () => {
    expect(getPaymentDisplayLabel("DONATE")).toBe("Donation");
    expect(getPaymentDisplayLabel("SUBSCRIBE")).toBe("Supporter Subscription");
    expect(getPaymentDisplayLabel("LOCAL_BOUNTY")).toBe(
      "Local Bounty Deposit",
    );
    expect(getPaymentDisplayLabel("CLAIM_REWARD")).toBe("Local Bounty Payout");
    expect(getPaymentDisplayLabel("POINTS_EXCHANGE")).toBe("Points Exchange");
    expect(getPaymentDisplayLabel("EPOCH_PAYOUT")).toBe("Epoch Payout");
    expect(getPaymentDisplayLabel("UNKNOWN")).toBe("Payment");
  });

  it("formats the completed payment notice with type, amount, and explorer link", () => {
    const message = formatCompletedPaymentNotice(
      { amount: 12.5, type: "POINTS_EXCHANGE", txId: "tx-1" },
      { explorerLink: "https://explorer.test" },
    );
    expect(message).toContain("Points Exchange");
    expect(message).toContain("12.50");
    expect(message).toContain("https://explorer.test/tx/tx-1");
  });

  it("formats the bounty deposit notice with bounty links and location", () => {
    const message = formatBountyDepositNotice(
      {
        id: "bounty-1",
        title: "Park cleanup",
        totalBounty: 10,
        centerLatitude: 6.5244,
        centerLongitude: 3.3792,
        radius: 2,
        location: null,
        paymentId: "pay-1",
      },
      "Lagos, Nigeria",
      { appUrl: "https://app.test" },
    );
    expect(message).toContain("<b>New Local Bounty! 🌳</b>");
    expect(message).toContain("Park cleanup");
    expect(message).toContain("<b>Total Pool:</b> 10.00 Pi");
    expect(message).toContain("Lagos, Nigeria");
    expect(message).toContain("https://app.test/app/local-bounty/bounty-1");
    expect(message).toContain("share of the Local Bounty!");
    expect(message).not.toMatch(/bounty hunt|contest|Pi tokens/i);
  });

  it("formats the exchange created notice with exchange links and amounts", () => {
    const message = formatExchangeCreatedNotice(
      {
        id: "exchange-1",
        username: "alice",
        pointsTraded: 100,
        amount: 2.5,
      },
      { appUrl: "https://app.test" },
    );
    expect(message).toContain("alice");
    expect(message).toContain("100");
    expect(message).toContain("2.50");
    expect(message).toContain("point exchange for Pi.");
    expect(message).not.toContain("Pi tokens");
    expect(message).toContain(
      "https://app.test/app/exchange/ecosystem/exchange-1",
    );
  });

  it("formats the payout sent notice with amount and explorer link", () => {
    const message = formatPayoutSentNotice(
      { amount: 3, txid: "tx-2" },
      { explorerLink: "https://explorer.test", siteName: "MitiMara" },
    );
    expect(message).toContain("3.00");
    expect(message).toContain("https://explorer.test/tx/tx-2");
    expect(message).toContain("MitiMara");
  });
});
