import { describe, expect, it } from "vitest";

import { verifyHorizonTransaction } from "@/lib/payments/rules";
import {
  APP_WALLET,
  makeHorizonTx,
  makePiPayment,
  makeStoredPayment,
} from "./fixtures";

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
