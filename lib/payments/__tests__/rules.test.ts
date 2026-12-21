import { addDays, subDays } from "date-fns";
import { describe, expect, it } from "vitest";

import {
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
  subscriptionConfig,
} from "@/config/rules";
import {
  ALLOWED_HORIZON_ORIGINS,
  AMOUNT_TOLERANCE,
  STROOP_SCALE,
  buildEventId,
  decideBountyClaim,
  decideExchangeReserve,
  decideExchangeSettle,
  floorToStroops,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
  formatExchangeCreatedNotice,
  formatPayoutSentNotice,
  getPaymentDisplayLabel,
  isA2UPaymentType,
  isU2APaymentType,
  validateHorizonTxUrl,
  verifyHorizonTransaction,
  verifyU2AApproval,
  withinStroopTolerance,
} from "@/lib/payments/rules";
import type {
  BountyClaimSnapshot,
  ExchangeReserveSnapshot,
  ExchangeSettleSnapshot,
  HorizonTransaction,
  LocalBountyDepositState,
  PaymentCaller,
  PiPaymentSnapshot,
  StoredPayment,
} from "@/lib/payments/types";
import { getTGPaymentType } from "@/lib/pots/utils";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const CALLER: PaymentCaller = { id: "user-1", uid: "uid-1" };
const APP_WALLET = "GAPPWALLET";

function makePiPayment(
  overrides: Partial<PiPaymentSnapshot> = {},
): PiPaymentSnapshot {
  return {
    paymentId: "pay-1",
    uid: CALLER.uid,
    amount: 10,
    direction: "user_to_app",
    type: "DONATE",
    purposeId: CALLER.id,
    toAddress: APP_WALLET,
    status: {
      developerApproved: false,
      transactionVerified: false,
      developerCompleted: false,
      cancelled: false,
      userCancelled: false,
    },
    transaction: null,
    ...overrides,
  };
}

function makeBounty(
  overrides: Partial<LocalBountyDepositState> = {},
): LocalBountyDepositState {
  return {
    id: "bounty-1",
    totalBounty: 10,
    paymentId: null,
    creatorId: CALLER.id,
    ...overrides,
  };
}

function makeStoredPayment(
  overrides: Partial<StoredPayment> = {},
): StoredPayment {
  return {
    paymentId: "pay-1",
    amount: 10,
    type: "DONATE",
    purposeId: CALLER.id,
    status: "INITIALIZED",
    txId: null,
    isRefunded: false,
    ...overrides,
  };
}

function makeHorizonTx(
  overrides: Partial<HorizonTransaction> = {},
): HorizonTransaction {
  return {
    hash: "abc123",
    successful: true,
    memoType: "text",
    memo: "pay-1",
    operations: [
      {
        type: "payment",
        assetType: "native",
        to: APP_WALLET,
        amount: "10.0000000",
      },
    ],
    ...overrides,
  };
}

function makeBountyClaimSnapshot(): BountyClaimSnapshot {
  return {
    reward: {
      id: "reward-1",
      userId: CALLER.id,
      uid: CALLER.uid,
      isClaimed: false,
      treesPlanted: 1,
      treesVerified: 1,
      bounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 0,
        paymentId: "pay-1",
        endDate: new Date(NOW.getTime() - 1_000),
        unclaimed: [{ treesPlanted: 1, treesVerified: 2 }],
      },
    },
  };
}

function makeExchangeReserveSnapshot(): ExchangeReserveSnapshot {
  const lastExchangeAt = subDays(NOW, REWARD_COOLDOWN_DAYS);
  return {
    user: {
      points: 210,
      createdAt: subDays(NOW, 100),
      lastExchangeAt,
      eligibleAuthTrees: 1,
    },
    pendingExchangeCount: 0,
    potBalance: 100,
    totalUserPoints: 1_000,
  };
}

function makeExchangeSettleSnapshot(): ExchangeSettleSnapshot {
  return {
    exchange: {
      id: "exchange-1",
      status: "INITIATED",
      amount: 20,
      pointsTraded: 100,
      userId: CALLER.id,
      userPoints: 200,
      potBalance: 100,
      uid: CALLER.uid,
      username: "alice",
    },
  };
}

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

  it.each(["CLAIM_REWARD", "POINTS_EXCHANGE", "UNKNOWN"])(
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

describe("verifyHorizonTransaction", () => {
  const validInput = () => ({
    piPayment: makePiPayment({
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    }),
    dbPayment: makeStoredPayment(),
    horizonTx: makeHorizonTx(),
    expectedAppWallet: APP_WALLET,
    expectedTxid: "abc123",
  });

  it("accepts a valid native payment transaction", () => {
    expect(verifyHorizonTransaction(validInput())).toEqual({
      ok: true,
      txid: "abc123",
    });
  });

  it("rejects an app_to_user Pi payment snapshot", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      direction: "app_to_user",
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects an underpayment (inverted-check regression)", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({
      operations: [
        {
          type: "payment",
          assetType: "native",
          to: APP_WALLET,
          amount: "0.01",
        },
      ],
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects an unverified Pi transaction", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      transaction: { txid: "abc123", verified: false, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a missing Pi transaction", () => {
    const input = validInput();
    input.piPayment = makePiPayment({ transaction: null });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a mismatched expectedTxid", () => {
    const input = { ...validInput(), expectedTxid: "different" };
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a mismatched horizon hash", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({ hash: "different" });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a failed transaction", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({ successful: false });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a non-text memo type", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({ memoType: "none" });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a memo that does not match the payment id", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({ memo: "pay-other" });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a Pi toAddress that does not match the app wallet", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      toAddress: "GOTHERWALLET",
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a non-native payment operation", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({
      operations: [
        {
          type: "payment",
          assetType: "credit_alphanum4",
          to: APP_WALLET,
          amount: "10.0000000",
        },
      ],
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a payment operation to the wrong recipient", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({
      operations: [
        {
          type: "payment",
          assetType: "native",
          to: "GOTHERWALLET",
          amount: "10.0000000",
        },
      ],
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a mismatched payment type", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      type: "SUBSCRIBE",
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a mismatched purpose id", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      purposeId: "someone-else",
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("rejects a mismatched Pi payment amount", () => {
    const input = validInput();
    input.piPayment = makePiPayment({
      amount: 9,
      transaction: { txid: "abc123", verified: true, txUrl: "" },
    });
    expect(verifyHorizonTransaction(input).ok).toBe(false);
  });

  it("accepts a matching native payment among multiple operations", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({
      operations: [
        {
          type: "payment",
          assetType: "credit_alphanum4",
          to: APP_WALLET,
          amount: "999.0000000",
        },
        {
          type: "payment",
          assetType: "native",
          to: "GOTHERWALLET",
          amount: "999.0000000",
        },
        {
          type: "payment",
          assetType: "native",
          to: APP_WALLET,
          amount: "10.0000000",
        },
      ],
    });
    expect(verifyHorizonTransaction(input)).toEqual({
      ok: true,
      txid: "abc123",
    });
  });

  it("accepts an overpayment", () => {
    const input = validInput();
    input.horizonTx = makeHorizonTx({
      operations: [
        {
          type: "payment",
          assetType: "native",
          to: APP_WALLET,
          amount: "10.5000000",
        },
      ],
    });
    expect(verifyHorizonTransaction(input).ok).toBe(true);
  });
});

describe("decideBountyClaim", () => {
  it("accepts a valid bounty claim and computes the weighted share", () => {
    expect(
      decideBountyClaim(makeBountyClaimSnapshot(), CALLER.id, NOW),
    ).toEqual({
      action: "claim",
      amount: 80,
      uid: CALLER.uid,
    });
  });

  it("rejects a missing reward", () => {
    const result = decideBountyClaim({ reward: null }, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_found",
      status: 404,
    });
  });

  it("rejects a claim by another user", () => {
    const result = decideBountyClaim(makeBountyClaimSnapshot(), "other-user", NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "forbidden",
      status: 403,
    });
  });

  it("rejects an already claimed reward", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward as { isClaimed: boolean }).isClaimed = true;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
    });
  });

  it("rejects an unfunded bounty", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward.bounty as { paymentId: string | null }).paymentId = null;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({ action: "reject", code: "no_reward", status: 409 });
  });

  it("rejects an active bounty whose end date is in the future", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward.bounty as { endDate: Date }).endDate = new Date(
        NOW.getTime() + 1_000,
      );
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
    });
  });

  it("rejects a zero share", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward as { treesPlanted: number }).treesPlanted = 0;
      (snapshot.reward as { treesVerified: number }).treesVerified = 0;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({ action: "reject", code: "no_reward", status: 409 });
  });

  it("floors the payout to stroops", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      const reward = snapshot.reward as unknown as {
        treesPlanted: number;
        treesVerified: number;
        bounty: {
          totalBounty: number;
          bountyClaimed: number;
          unclaimed: { treesPlanted: number; treesVerified: number }[];
        };
      };
      reward.treesPlanted = 1;
      reward.treesVerified = 0;
      reward.bounty.totalBounty = 10;
      reward.bounty.bountyClaimed = 0;
      reward.bounty.unclaimed = [{ treesPlanted: 3, treesVerified: 0 }];
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toEqual({
      action: "claim",
      amount: 3.3333333,
      uid: CALLER.uid,
    });
  });

  it("clamps epsilon overshoot so bountyClaimed + amount <= totalBounty", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      const reward = snapshot.reward as unknown as {
        treesPlanted: number;
        treesVerified: number;
        bounty: {
          totalBounty: number;
          bountyClaimed: number;
          unclaimed: { treesPlanted: number; treesVerified: number }[];
        };
      };
      reward.treesPlanted = 1;
      reward.treesVerified = 0;
      reward.bounty.totalBounty = 0.3;
      reward.bounty.bountyClaimed = 0.1;
      reward.bounty.unclaimed = [{ treesPlanted: 1, treesVerified: 0 }];
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result.action).toBe("claim");
    if (result.action === "claim") {
      expect(result.amount).toBe(0.2);
      expect(0.1 + result.amount).toBeLessThanOrEqual(0.3 + AMOUNT_TOLERANCE);
      expect(result.amount).toBe(
        Math.min(result.amount, floorToStroops(0.3 - 0.1)),
      );
    }
  });
});

describe("decideExchangeReserve", () => {
  it("reserves a valid exchange with the floored amount", () => {
    const snapshot = makeExchangeReserveSnapshot();
    const lastExchange = snapshot.user!.lastExchangeAt;
    const result = decideExchangeReserve(snapshot, NOW);

    expect(result).toEqual({
      action: "reserve",
      amount: floorToStroops(
        (snapshot.user!.points - STARTER_POINTS) *
          (snapshot.potBalance / snapshot.totalUserPoints),
      ),
      pointsTraded: snapshot.user!.points - STARTER_POINTS,
      lastExchange,
      type: "PLANTER_VERIFIER",
    });
    if (result.action === "reserve") {
      expect(result.amount).toBe(20);
    }
  });

  it("uses createdAt as the last exchange when no exchange exists", () => {
    const snapshot = makeExchangeReserveSnapshot();
    const createdAt = subDays(NOW, 100);
    const user = snapshot.user as unknown as {
      createdAt: Date;
      lastExchangeAt: Date | null;
    };
    user.createdAt = createdAt;
    user.lastExchangeAt = null;

    const result = decideExchangeReserve(snapshot, NOW);
    expect(result.action).toBe("reserve");
    if (result.action === "reserve") {
      expect(result.lastExchange).toEqual(
        subDays(addDays(createdAt, REWARD_COOLDOWN_DAYS), REWARD_COOLDOWN_DAYS),
      );
    }
  });

  it("rejects a missing user", () => {
    const result = decideExchangeReserve(
      { ...makeExchangeReserveSnapshot(), user: null },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "not_found",
      status: 404,
    });
  });

  it("rejects insufficient points", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { points: number }).points = MIN_EXCHANGE_POINTS - 1;
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "insufficient_points",
      status: 400,
    });
  });

  it("rejects a pending exchange", () => {
    const result = decideExchangeReserve(
      { ...makeExchangeReserveSnapshot(), pendingExchangeCount: 1 },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "pending_exchange",
      status: 409,
    });
  });

  it("rejects while in the reward cooldown", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { lastExchangeAt: Date | null }).lastExchangeAt = subDays(
      NOW,
      REWARD_COOLDOWN_DAYS - 1,
    );
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "cooldown",
      status: 409,
    });
  });

  it("allows a request exactly at the end of the cooldown", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { lastExchangeAt: Date | null }).lastExchangeAt = subDays(
      NOW,
      REWARD_COOLDOWN_DAYS,
    );
    expect(decideExchangeReserve(snapshot, NOW).action).toBe("reserve");
  });

  it("rejects when there are no eligible authentic trees", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { eligibleAuthTrees: number }).eligibleAuthTrees = 0;
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "no_eligible_trees",
      status: 400,
    });
  });

  it("rejects when the pot is empty or below 1 Pi", () => {
    for (const potBalance of [0, 0.5]) {
      const result = decideExchangeReserve(
        { ...makeExchangeReserveSnapshot(), potBalance },
        NOW,
      );
      expect(result).toMatchObject({
        action: "reject",
        code: "invalid_amount",
        status: 400,
      });
    }
  });

  it("rejects when total user points are zero or missing", () => {
    for (const totalUserPoints of [0, Number.NaN]) {
      const result = decideExchangeReserve(
        { ...makeExchangeReserveSnapshot(), totalUserPoints },
        NOW,
      );
      expect(result).toMatchObject({
        action: "reject",
        code: "invalid_amount",
        status: 400,
      });
    }
  });

  it("rejects when the floored amount rounds down to zero", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { points: number }).points = MIN_EXCHANGE_POINTS;
    const result = decideExchangeReserve(
      {
        ...snapshot,
        potBalance: 1,
        totalUserPoints: 1e12,
      },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "invalid_amount",
      status: 400,
    });
  });
});

describe("decideExchangeSettle", () => {
  it("debits only pointsTraded and preserves mid-flight points", () => {
    const result = decideExchangeSettle(makeExchangeSettleSnapshot());
    expect(result).toEqual({
      action: "debit",
      id: "exchange-1",
      amount: 20,
      pointsTraded: 100,
      userId: CALLER.id,
      uid: CALLER.uid,
      username: "alice",
    });
  });

  it("denies when the user lacks pointsTraded + starter points", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { userPoints: number }).userPoints =
      snapshot.exchange!.pointsTraded + STARTER_POINTS - 1;
    expect(decideExchangeSettle(snapshot)).toEqual({
      action: "deny",
      id: "exchange-1",
      reason: "insufficient_points",
    });
  });

  it("allows when user points exactly equal pointsTraded + starter points", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { userPoints: number }).userPoints =
      snapshot.exchange!.pointsTraded + STARTER_POINTS;
    expect(decideExchangeSettle(snapshot).action).toBe("debit");
  });

  it("denies when the pot balance is below the payout amount", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { potBalance: number }).potBalance =
      snapshot.exchange!.amount - 0.01;
    expect(decideExchangeSettle(snapshot)).toEqual({
      action: "deny",
      id: "exchange-1",
      reason: "insufficient_pot",
    });
  });

  it.each(["VERIFIED", "PAYMENT_CREATED", "DENIED"] as const)(
    "ignores exchanges with status %s",
    (status) => {
      const snapshot = makeExchangeSettleSnapshot();
      (snapshot.exchange as { status: typeof status }).status = status;
      expect(decideExchangeSettle(snapshot)).toEqual({ action: "ignore" });
    },
  );

  it("ignores a missing exchange", () => {
    expect(decideExchangeSettle({ exchange: null })).toEqual({
      action: "ignore",
    });
  });

  it.each([
    ["amount 0", { amount: 0 }],
    ["negative amount", { amount: -20 }],
    ["NaN amount", { amount: Number.NaN }],
    ["infinite amount", { amount: Number.POSITIVE_INFINITY }],
    ["pointsTraded 0", { pointsTraded: 0 }],
    ["negative pointsTraded", { pointsTraded: -100 }],
    ["NaN pointsTraded", { pointsTraded: Number.NaN }],
  ])("ignores an exchange with %s", (_label, overrides) => {
    const snapshot = makeExchangeSettleSnapshot();
    Object.assign(snapshot.exchange as object, overrides);
    expect(decideExchangeSettle(snapshot)).toEqual({ action: "ignore" });
  });
});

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
    expect(getPaymentDisplayLabel("SUBSCRIBE")).toBe("Subscription");
    expect(getPaymentDisplayLabel("LOCAL_BOUNTY")).toBe(
      "Local Bounty Hunt Deposit",
    );
    expect(getPaymentDisplayLabel("CLAIM_REWARD")).toBe("Reward Claim");
    expect(getPaymentDisplayLabel("POINTS_EXCHANGE")).toBe("Points Exchange");
    expect(getPaymentDisplayLabel("UNKNOWN")).toBe("Payment");
  });

  it("delegates getTGPaymentType to getPaymentDisplayLabel including POINTS_EXCHANGE", () => {
    expect(getTGPaymentType("DONATE")).toBe("Donation");
    expect(getTGPaymentType("SUBSCRIBE")).toBe("Subscription");
    expect(getTGPaymentType("LOCAL_BOUNTY")).toBe(
      "Local Bounty Hunt Deposit",
    );
    expect(getTGPaymentType("CLAIM_REWARD")).toBe("Reward Claim");
    expect(getTGPaymentType("POINTS_EXCHANGE")).toBe("Points Exchange");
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
    expect(message).toContain("Park cleanup");
    expect(message).toContain("10.00");
    expect(message).toContain("Lagos, Nigeria");
    expect(message).toContain("https://app.test/app/local-bounty/bounty-1");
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
