import { describe, expect, it, vi } from "vitest";

import {
  createPiPayoutAdapter,
  type PiBackendLike,
} from "@/lib/payments/adapters";
import { makePaymentDto } from "./fixtures";

type MockedPiClient = {
  [K in keyof PiBackendLike]: ReturnType<typeof vi.fn>;
};

function createFakePiClient(): MockedPiClient {
  return {
    getIncompleteServerPayments: vi.fn(async () => ({
      incomplete_server_payments: [],
    })),
    getPayment: vi.fn(async () => makePaymentDto()),
    createPayment: vi.fn(async () => "pay-new"),
    submitPayment: vi.fn(async () => "tx-submit"),
    completePayment: vi.fn(async () => ({
      transaction: { txid: "tx-complete" },
    })),
    cancelPayment: vi.fn(async () => ({})),
  };
}

function setupPayoutAdapter(client: MockedPiClient) {
  const createClientSpy = vi.fn(() => client as unknown as PiBackendLike);
  const adapter = createPiPayoutAdapter({
    apiKey: "api-key",
    walletSecret: "wallet-secret",
    createClient: createClientSpy,
  });
  return { adapter, createClientSpy };
}

describe("createPiPayoutAdapter", () => {
  it("lazily creates the client and unwraps incomplete_server_payments and arrays", async () => {
    const client = createFakePiClient();
    const first = makePaymentDto({ identifier: "pay-1" });
    const second = makePaymentDto({ identifier: "pay-2" });
    client.getIncompleteServerPayments.mockResolvedValueOnce({
      incomplete_server_payments: [first, second],
    });
    const { adapter, createClientSpy } = setupPayoutAdapter(client);

    expect(createClientSpy).not.toHaveBeenCalled();

    const wrapped = await adapter.listIncomplete();
    expect(wrapped.map((payment) => payment.paymentId)).toEqual([
      "pay-1",
      "pay-2",
    ]);
    expect(createClientSpy).toHaveBeenCalledTimes(1);

    client.getIncompleteServerPayments.mockResolvedValueOnce([second]);
    const arrayShape = await adapter.listIncomplete();
    expect(arrayShape.map((payment) => payment.paymentId)).toEqual(["pay-2"]);
    expect(createClientSpy).toHaveBeenCalledTimes(1);
  });

  it("maps getPayment and createPayment/submitPayment/cancelPayment", async () => {
    const client = createFakePiClient();
    client.getPayment.mockResolvedValue(
      makePaymentDto({
        identifier: "pay-9",
        direction: "app_to_user",
        metadata: { type: "CLAIM_REWARD", purpose: "reward-1" },
        transaction: {
          txid: "tx-9",
          verified: true,
          _link: "https://api.testnet.minepi.com/transactions/tx-9",
        },
      }),
    );
    const { adapter } = setupPayoutAdapter(client);

    const snapshot = await adapter.getPayment("pay-9");
    expect(snapshot).toEqual({
      paymentId: "pay-9",
      uid: "uid-1",
      amount: 10,
      direction: "app_to_user",
      type: "CLAIM_REWARD",
      purposeId: "reward-1",
      toAddress: "GAPPWALLET",
      status: {
        developerApproved: false,
        transactionVerified: false,
        developerCompleted: false,
        cancelled: false,
        userCancelled: false,
      },
      transaction: {
        txid: "tx-9",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-9",
      },
    });

    await expect(
      adapter.createPayment({
        amount: 1.25,
        memo: "Reward",
        purpose: "reward-1",
        type: "CLAIM_REWARD",
        uid: "uid-1",
      }),
    ).resolves.toBe("pay-new");
    expect(client.createPayment).toHaveBeenCalledWith({
      amount: 1.25,
      memo: "Reward",
      metadata: { purpose: "reward-1", type: "CLAIM_REWARD" },
      uid: "uid-1",
    });

    await expect(adapter.submitPayment("pay-new")).resolves.toBe("tx-submit");
    expect(client.submitPayment).toHaveBeenCalledWith("pay-new");

    await adapter.cancelPayment("pay-new");
    expect(client.cancelPayment).toHaveBeenCalledWith("pay-new");
  });

  it("maps completePayment confirmations and missing txids to null", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.completePayment.mockResolvedValueOnce({
      transaction: { txid: "tx-confirmed" },
    });
    await expect(
      adapter.completePayment("pay-1", "tx-confirmed"),
    ).resolves.toEqual({ txid: "tx-confirmed" });
    expect(client.completePayment).toHaveBeenCalledWith(
      "pay-1",
      "tx-confirmed",
    );

    for (const response of [
      { transaction: null },
      {},
      { transaction: {} },
      { transaction: { txid: "" } },
      null,
    ]) {
      client.completePayment.mockResolvedValueOnce(response);
      await expect(adapter.completePayment("pay-1", "tx-1")).resolves.toEqual({
        txid: null,
      });
    }
  });

  it("rejects malformed responses from pi-backend", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.getIncompleteServerPayments.mockResolvedValueOnce({ foo: [] });
    await expect(adapter.listIncomplete()).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.getIncompleteServerPayments.mockResolvedValueOnce([
      { identifier: "pay-1" },
    ]);
    await expect(adapter.listIncomplete()).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.getPayment.mockResolvedValueOnce("not-an-object");
    await expect(adapter.getPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.createPayment.mockResolvedValueOnce("");
    await expect(
      adapter.createPayment({
        amount: 1,
        memo: "Reward",
        purpose: "reward-1",
        type: "CLAIM_REWARD",
        uid: "uid-1",
      }),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });

    client.submitPayment.mockResolvedValueOnce(42);
    await expect(adapter.submitPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.completePayment.mockResolvedValueOnce("not-an-object");
    await expect(
      adapter.completePayment("pay-1", "tx-1"),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });

    client.completePayment.mockResolvedValueOnce({
      transaction: { txid: 42 },
    });
    await expect(
      adapter.completePayment("pay-1", "tx-1"),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });
  });

  it("maps pi-backend failures to PaymentPortError with status-aware reasons", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.getPayment.mockRejectedValueOnce(
      Object.assign(new Error("missing"), { response: { status: 404 } }),
    );
    await expect(adapter.getPayment("pay-missing")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "not_found",
    });

    client.getPayment.mockRejectedValueOnce(new Error("network down"));
    await expect(adapter.getPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });
  });
});
