import {
  PaymentPortError,
  type PaymentEvent,
  type PaymentFailure,
  type PaymentSettlement,
  type PaymentSettlementDeps,
} from "../types";
import { createPayoutSettlementMethods } from "./payouts";
import { createU2APaymentMethods } from "./u2a";

export type PaymentSettlementHelpers = {
  paymentFailure: (
    code: PaymentFailure["failure"],
    status: PaymentFailure["status"],
    message: string,
    extra?: { retryable?: boolean; committed?: boolean },
  ) => PaymentFailure;
  mapPortError: (
    error: unknown,
    options?: { committed?: boolean },
  ) => PaymentFailure;
  postCommitPiFailure: (error: unknown) => PaymentFailure;
  emitSafely: (event: PaymentEvent) => Promise<void>;
  revalidateAppSafely: () => Promise<void>;
};

function paymentFailure(
  code: PaymentFailure["failure"],
  status: PaymentFailure["status"],
  message: string,
  extra?: { retryable?: boolean; committed?: boolean },
): PaymentFailure {
  return {
    ok: false,
    failure: code,
    status,
    message,
    ...(extra?.retryable === undefined ? {} : { retryable: extra.retryable }),
    ...(extra?.committed === undefined ? {} : { committed: extra.committed }),
  };
}

function mapPortError(
  error: unknown,
  options: { committed?: boolean } = {},
): PaymentFailure {
  const committed =
    options.committed === true ? { committed: true } : undefined;

  if (error instanceof PaymentPortError) {
    switch (error.reason) {
      case "not_found":
        return paymentFailure("not_found", 404, error.message, committed);
      case "conflict":
        return paymentFailure("payment_conflict", 409, error.message, committed);
      case "unavailable":
        return paymentFailure("provider_unavailable", 503, error.message, {
          retryable: true,
          committed: options.committed,
        });
    }
  }

  const message = error instanceof Error ? error.message : String(error);
  return paymentFailure("provider_unavailable", 503, message, {
    retryable: true,
    committed: options.committed,
  });
}

function postCommitPiFailure(error: unknown): PaymentFailure {
  const message = error instanceof Error ? error.message : String(error);
  return paymentFailure("provider_unavailable", 503, message, {
    retryable: true,
    committed: true,
  });
}

export function createPaymentSettlement(
  deps: PaymentSettlementDeps,
): PaymentSettlement {
  const { events } = deps;

  async function emitSafely(event: PaymentEvent): Promise<void> {
    try {
      await events.send(event);
    } catch (error) {
      try {
        deps.onEventError?.(error, event.name);
      } catch {
        // Event error reporting is best-effort.
      }
    }
  }

  async function revalidateAppSafely(): Promise<void> {
    try {
      await deps.revalidateApp?.();
    } catch {
      // Revalidation is best-effort after a committed payment transition.
    }
  }

  const helpers: PaymentSettlementHelpers = {
    paymentFailure,
    mapPortError,
    postCommitPiFailure,
    emitSafely,
    revalidateAppSafely,
  };

  const u2aMethods = createU2APaymentMethods(deps, helpers);
  const payoutMethods = createPayoutSettlementMethods(deps, helpers);

  return {
    ...u2aMethods,
    ...payoutMethods,
  };
}
