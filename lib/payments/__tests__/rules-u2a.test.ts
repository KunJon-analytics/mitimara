import { describe, expect, it } from "vitest";

import { subscriptionConfig } from "@/config/rules";
import {
  ALLOWED_HORIZON_ORIGINS,
  AMOUNT_TOLERANCE,
  STROOP_SCALE,
  floorToStroops,
  isA2UPaymentType,
  isU2APaymentType,
  validateHorizonTxUrl,
  verifyU2AApproval,
  withinStroopTolerance,
} from "@/lib/payments/rules";
import { CALLER, makeBounty, makePiPayment } from "./fixtures";

describe("payment constants and stroop math", () => {
  it("exports the pinned constants", () => {
    expect(STROOP_SCALE).toBe(1e7);
    expect(AMOUNT_TOLERANCE).toBe(1e-7);
    expect(ALLOWED_HORIZON_ORIGINS).toEqual([
      "https://api.mainnet.minepi.com",
      "https://api.testnet.minepi.com",
    ]);
  });

  it.each([
    [1.14, 1.14],
    [0.29, 0.29],
    [100 / 3, 33.3333333],
    [0.0000001, 0.0000001],
    [0.00000009, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
    [Number.NEGATIVE_INFINITY, 0],
    [-1, 0],
    [0, 0],
  ])("floorToStroops(%p) === %p", (amount, expected) => {
    expect(floorToStroops(amount)).toBe(expected);
  });

  it("compares amounts within stroop tolerance", () => {
    expect(withinStroopTolerance(1.0, 1.00000005)).toBe(true);
    expect(withinStroopTolerance(1.0, 1.000001)).toBe(false);
    expect(withinStroopTolerance(0.1 + 0.2, 0.3)).toBe(true);
    expect(withinStroopTolerance(Number.NaN, 1)).toBe(false);
  });
});

describe("payment type guards", () => {
  it("recognizes U2A payment types", () => {
    expect(isU2APaymentType("DONATE")).toBe(true);
    expect(isU2APaymentType("SUBSCRIBE")).toBe(true);
    expect(isU2APaymentType("LOCAL_BOUNTY")).toBe(true);
    expect(isU2APaymentType("CLAIM_REWARD")).toBe(false);
    expect(isU2APaymentType("POINTS_EXCHANGE")).toBe(false);
    expect(isU2APaymentType("UNKNOWN")).toBe(false);
  });

  it("recognizes A2U payment types", () => {
    expect(isA2UPaymentType("CLAIM_REWARD")).toBe(true);
    expect(isA2UPaymentType("POINTS_EXCHANGE")).toBe(true);
    expect(isA2UPaymentType("EPOCH_PAYOUT")).toBe(true);
    expect(isA2UPaymentType("DONATE")).toBe(false);
    expect(isA2UPaymentType("UNKNOWN")).toBe(false);
  });
});

describe("validateHorizonTxUrl", () => {
  it("allows mainnet and testnet transaction URLs", () => {
    const mainnet =
      "https://api.mainnet.minepi.com/transactions/abc123def";
    const testnet = "https://api.testnet.minepi.com/transactions/abc123def";

    expect(validateHorizonTxUrl(mainnet)).toEqual({
      ok: true,
      url: mainnet,
    });
    expect(validateHorizonTxUrl(testnet)).toEqual({
      ok: true,
      url: testnet,
    });
  });

  it.each([
    ["http URL", "http://api.mainnet.minepi.com/transactions/abc123def"],
    [
      "embedded credentials",
      "https://user:pass@api.mainnet.minepi.com/transactions/abc123def",
    ],
    [
      "query string",
      "https://api.mainnet.minepi.com/transactions/abc123def?a=1",
    ],
    [
      "hash fragment",
      "https://api.mainnet.minepi.com/transactions/abc123def#x",
    ],
    [
      "non-allowlisted host",
      "https://evil.example.com/transactions/abc123def",
    ],
    [
      "non-hex transaction path",
      "https://api.mainnet.minepi.com/transactions/../../etc",
    ],
    [
      "non-hex transaction id",
      "https://api.mainnet.minepi.com/transactions/xyz",
    ],
    ["malformed URL", "not a url"],
    ["missing path", "https://api.mainnet.minepi.com/"],
  ])("rejects %s", (_label, rawUrl) => {
    const result = validateHorizonTxUrl(rawUrl);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(typeof result.reason).toBe("string");
      expect(result.reason.length).toBeGreaterThan(0);
    }
  });

  it("honors a custom origin allowlist", () => {
    const result = validateHorizonTxUrl(
      "https://api.mainnet.minepi.com/transactions/abc123def",
      ["https://api.testnet.minepi.com"],
    );
    expect(result.ok).toBe(false);
  });
});

describe("verifyU2AApproval", () => {
  it("rejects app_to_user direction", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({ direction: "app_to_user" }),
      caller: CALLER,
      bounty: null,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a mismatched caller uid", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({ uid: "other-uid" }),
      caller: CALLER,
      bounty: null,
    });
    expect(result).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
  });

  it.each(["CLAIM_REWARD", "POINTS_EXCHANGE", "EPOCH_PAYOUT", "UNKNOWN"])(
    "rejects non-U2A type %s",
    (type) => {
      const result = verifyU2AApproval({
        piPayment: makePiPayment({ type }),
        caller: CALLER,
        bounty: null,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "unsupported_type",
        status: 400,
      });
    },
  );

  it("accepts a valid DONATE approval", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "DONATE",
        amount: 5,
        purposeId: CALLER.id,
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(result).toEqual({
      ok: true,
      type: "DONATE",
      amount: 5,
      purposeId: CALLER.id,
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects DONATE with invalid amount %p",
    (amount) => {
      const result = verifyU2AApproval({
        piPayment: makePiPayment({ type: "DONATE", amount }),
        caller: CALLER,
        bounty: null,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "invalid_amount",
        status: 400,
      });
    },
  );

  it("rejects DONATE with a wrong purpose", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "DONATE",
        amount: 5,
        purposeId: "someone-else",
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "purpose_mismatch",
      status: 400,
    });
  });

  it("accepts SUBSCRIBE at the exact fee and rejects under/overpayment", () => {
    const valid = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(valid).toEqual({
      ok: true,
      type: "SUBSCRIBE",
      amount: subscriptionConfig.fee,
      purposeId: CALLER.id,
    });

    const within = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee + 5e-8,
        purposeId: CALLER.id,
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(within.ok).toBe(true);

    for (const amount of [
      subscriptionConfig.fee - 0.01,
      subscriptionConfig.fee + 0.01,
    ]) {
      const result = verifyU2AApproval({
        piPayment: makePiPayment({
          type: "SUBSCRIBE",
          amount,
          purposeId: CALLER.id,
        }),
        caller: CALLER,
        bounty: null,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "amount_mismatch",
        status: 400,
      });
    }
  });

  it("rejects SUBSCRIBE with a wrong purpose", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: "someone-else",
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "purpose_mismatch",
      status: 400,
    });
  });

  it("accepts a valid LOCAL_BOUNTY approval", () => {
    const bounty = makeBounty({ id: "bounty-1", totalBounty: 10 });
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: bounty.id,
      }),
      caller: CALLER,
      bounty,
    });
    expect(result).toEqual({
      ok: true,
      type: "LOCAL_BOUNTY",
      amount: 10,
      purposeId: bounty.id,
    });
  });

  it("accepts LOCAL_BOUNTY within stroop tolerance", () => {
    const bounty = makeBounty({ id: "bounty-1", totalBounty: 10 });
    const within = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 10 + 5e-8,
        purposeId: bounty.id,
      }),
      caller: CALLER,
      bounty,
    });
    expect(within.ok).toBe(true);
  });

  it("rejects LOCAL_BOUNTY when the bounty is missing", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
      caller: CALLER,
      bounty: null,
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("rejects an already deposited LOCAL_BOUNTY", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
      caller: CALLER,
      bounty: makeBounty({ paymentId: "pay-existing" }),
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "bounty_already_deposited",
      status: 409,
    });
  });

  it("rejects a LOCAL_BOUNTY created by another user", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
      caller: CALLER,
      bounty: makeBounty({ creatorId: "other-user" }),
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("rejects a LOCAL_BOUNTY whose end date has passed or equals now", () => {
    const now = new Date("2026-12-21T12:00:00.000Z");
    for (const endDate of [now, new Date(now.getTime() - 1)]) {
      const bounty = makeBounty({ id: "bounty-1", totalBounty: 10, endDate });
      const result = verifyU2AApproval({
        piPayment: makePiPayment({
          type: "LOCAL_BOUNTY",
          amount: 10,
          purposeId: bounty.id,
        }),
        caller: CALLER,
        bounty,
        now,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "payment_conflict",
        status: 409,
        message:
          "Local bounty end date has already passed. Update the bounty dates before depositing.",
      });
    }
  });

  it("rejects a LOCAL_BOUNTY amount mismatch", () => {
    const result = verifyU2AApproval({
      piPayment: makePiPayment({
        type: "LOCAL_BOUNTY",
        amount: 9.99,
        purposeId: "bounty-1",
      }),
      caller: CALLER,
      bounty: makeBounty({ totalBounty: 10 }),
    });
    expect(result).toMatchObject({
      ok: false,
      failure: "amount_mismatch",
      status: 400,
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects LOCAL_BOUNTY with invalid amount %p",
    (amount) => {
      const bounty = makeBounty({ id: "bounty-1", totalBounty: 10 });
      const result = verifyU2AApproval({
        piPayment: makePiPayment({
          type: "LOCAL_BOUNTY",
          amount,
          purposeId: bounty.id,
        }),
        caller: CALLER,
        bounty,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "invalid_amount",
        status: 400,
      });
    },
  );
});
