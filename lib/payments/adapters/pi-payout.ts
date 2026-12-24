import {
  PaymentPortError,
  type PiPaymentSnapshot,
  type PiPayoutPort,
  type PayoutRequest,
} from "../types";
import {
  isRecord,
  malformedPiPayment,
  mapPiBackendError,
  mapPiPaymentSnapshot,
} from "./pi-http";

export type PiBackendPaymentInput = {
  amount: number;
  memo: string;
  metadata: { purpose: string; type: string };
  uid: string;
};

export type PiBackendLike = {
  getIncompleteServerPayments(): Promise<unknown>;
  getPayment(paymentId: string): Promise<unknown>;
  createPayment(paymentData: PiBackendPaymentInput): Promise<unknown>;
  submitPayment(paymentId: string): Promise<unknown>;
  completePayment(paymentId: string, txid: string): Promise<unknown>;
  cancelPayment(paymentId: string): Promise<unknown>;
};

export type CreatePiPayoutAdapterOptions = {
  apiKey: string;
  walletSecret: string;
  createClient?: () => PiBackendLike;
};

function requireNonEmptyString(
  value: unknown,
  message: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new PaymentPortError("pi_payouts", "unavailable", message);
  }
  return value;
}

export function createPiPayoutAdapter(
  opts: CreatePiPayoutAdapterOptions,
): PiPayoutPort {
  let client: PiBackendLike | undefined;

  function getClient(): PiBackendLike {
    if (!client) {
      if (!opts.createClient) {
        throw new PaymentPortError(
          "pi_payouts",
          "unavailable",
          "Pi payout client factory is not configured",
        );
      }
      client = opts.createClient();
    }
    return client;
  }

  async function callClient<T>(
    fn: (pi: PiBackendLike) => Promise<T>,
  ): Promise<T> {
    try {
      const resolved = getClient();
      return await fn(resolved);
    } catch (error) {
      if (error instanceof PaymentPortError) {
        throw error;
      }
      throw mapPiBackendError(error);
    }
  }

  return {
    async listIncomplete(): Promise<readonly PiPaymentSnapshot[]> {
      return callClient(async (pi) => {
        const raw = await pi.getIncompleteServerPayments();
        let records: unknown[];
        if (Array.isArray(raw)) {
          records = raw;
        } else if (
          isRecord(raw) &&
          Array.isArray(raw.incomplete_server_payments)
        ) {
          records = raw.incomplete_server_payments;
        } else {
          throw malformedPiPayment("pi_payouts");
        }
        return records.map((record) =>
          mapPiPaymentSnapshot(record, "pi_payouts"),
        );
      });
    },

    async getPayment(paymentId: string): Promise<PiPaymentSnapshot> {
      return callClient(async (pi) => {
        const raw = await pi.getPayment(paymentId);
        return mapPiPaymentSnapshot(raw, "pi_payouts");
      });
    },

    async createPayment(request: PayoutRequest): Promise<string> {
      return callClient(async (pi) => {
        const raw = await pi.createPayment({
          amount: request.amount,
          memo: request.memo,
          metadata: {
            purpose: request.purpose,
            type: request.type,
          },
          uid: request.uid,
        });
        return requireNonEmptyString(
          raw,
          "Malformed createPayment response",
        );
      });
    },

    async submitPayment(paymentId: string): Promise<string> {
      return callClient(async (pi) => {
        const raw = await pi.submitPayment(paymentId);
        return requireNonEmptyString(raw, "Malformed submitPayment response");
      });
    },

    async completePayment(
      paymentId: string,
      txid: string,
    ): Promise<{ txid: string | null }> {
      return callClient(async (pi) => {
        const raw = await pi.completePayment(paymentId, txid);
        if (raw === null || raw === undefined) {
          return { txid: null };
        }
        if (!isRecord(raw)) {
          throw malformedPiPayment("pi_payouts");
        }
        const transaction = raw.transaction;
        if (transaction === null || transaction === undefined) {
          return { txid: null };
        }
        if (!isRecord(transaction)) {
          throw malformedPiPayment("pi_payouts");
        }
        const confirmedTxid = transaction.txid;
        if (confirmedTxid === null || confirmedTxid === undefined) {
          return { txid: null };
        }
        if (typeof confirmedTxid !== "string") {
          throw malformedPiPayment("pi_payouts");
        }
        return { txid: confirmedTxid.length > 0 ? confirmedTxid : null };
      });
    },

    async cancelPayment(paymentId: string): Promise<void> {
      await callClient(async (pi) => {
        await pi.cancelPayment(paymentId);
      });
    },
  };
}
