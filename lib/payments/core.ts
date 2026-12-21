import {
  buildEventId,
  decideBountyClaim,
  decideExchangeReserve,
  validateHorizonTxUrl,
  verifyHorizonTransaction,
  verifyU2AApproval,
  withinStroopTolerance,
} from "./rules";
import {
  PaymentPortError,
  type PaymentCaller,
  type PaymentEvent,
  type PaymentFailure,
  type PaymentSettlement,
  type PaymentSettlementDeps,
  type Settled,
} from "./types";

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
  const {
    piPlatform,
    horizon,
    stores,
    events,
    config,
    now = () => new Date(),
  } = deps;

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

  async function approveU2A(
    caller: PaymentCaller,
    paymentId: string,
  ): Promise<Settled<{ paymentId: string; alreadyApproved: boolean }>> {
    try {
      const piPayment = await piPlatform.getPayment(paymentId);
      const bounty =
        piPayment.type === "LOCAL_BOUNTY"
          ? await stores.bounties.getDepositState(piPayment.purposeId)
          : null;

      const approval = verifyU2AApproval({ piPayment, caller, bounty });
      if (!approval.ok) {
        return approval;
      }

      if (piPayment.status.cancelled || piPayment.status.userCancelled) {
        return paymentFailure(
          "payment_conflict",
          409,
          "Payment was already cancelled",
        );
      }

      if (piPayment.status.developerCompleted) {
        return paymentFailure(
          "payment_conflict",
          409,
          "Payment is already completed",
        );
      }

      const approveOnPiIfNeeded = async (): Promise<
        Settled<{ paymentId: string; alreadyApproved: boolean }>
      > => {
        if (!piPayment.status.developerApproved) {
          await piPlatform.approve(paymentId);
        }
        return { ok: true, paymentId, alreadyApproved: true };
      };

      const existing = await stores.payments.findById(paymentId);
      if (existing) {
        if (existing.status !== "INITIALIZED") {
          return paymentFailure(
            "payment_conflict",
            409,
            `Payment is already ${existing.status.toLowerCase()}`,
          );
        }

        if (
          existing.type !== approval.type ||
          existing.purposeId !== approval.purposeId ||
          !withinStroopTolerance(
            existing.amount,
            approval.amount,
            config.amountTolerance,
          )
        ) {
          return paymentFailure(
            "payment_conflict",
            409,
            "Existing payment does not match this approval",
          );
        }

        return approveOnPiIfNeeded();
      }

      const reserveResult = await stores.payments.reserveU2A({
        paymentId,
        type: approval.type,
        purposeId: approval.purposeId,
        amount: approval.amount,
      });

      if (reserveResult === "conflict") {
        return paymentFailure(
          "payment_conflict",
          409,
          "Payment conflicts with an existing payment",
        );
      }

      if (reserveResult === "already_reserved") {
        return approveOnPiIfNeeded();
      }

      if (!piPayment.status.developerApproved) {
        await piPlatform.approve(paymentId);
      }

      return { ok: true, paymentId, alreadyApproved: false };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function settleU2A(
    paymentId: string,
    options: {
      caller?: PaymentCaller;
      expectedTxid?: string;
      recover: boolean;
    },
  ): Promise<
    Settled<{
      paymentId: string;
      outcome: "completed" | "already_completed" | "cancelled";
    }>
  > {
    try {
      const piPayment = await piPlatform.getPayment(paymentId);

      if (options.caller && piPayment.uid !== options.caller.uid) {
        return paymentFailure(
          "forbidden",
          403,
          "Payment does not belong to the authenticated user",
        );
      }

      if (piPayment.direction !== "user_to_app") {
        return paymentFailure(
          "invalid_request",
          400,
          "Payment must be a user-to-app payment",
        );
      }

      if (piPayment.transaction === null) {
        if (!options.recover) {
          return paymentFailure(
            "transaction_missing",
            400,
            "Pi payment has no blockchain transaction",
          );
        }

        const dbPayment = await stores.payments.findById(paymentId);
        if (dbPayment?.status === "COMPLETED") {
          return paymentFailure(
            "payment_conflict",
            409,
            "Payment is already completed",
          );
        }

        if (
          !piPayment.status.cancelled &&
          !piPayment.status.userCancelled
        ) {
          await piPlatform.cancel(paymentId);
        }

        if (dbPayment) {
          const cancelResult = await stores.payments.cancelU2A(paymentId);
          if (cancelResult === "completed") {
            return paymentFailure(
              "payment_conflict",
              409,
              "Payment is already completed",
            );
          }
        }

        return { ok: true, paymentId, outcome: "cancelled" };
      }

      const dbPayment = await stores.payments.findById(paymentId);
      if (!dbPayment) {
        return paymentFailure("not_found", 404, "Payment not found");
      }

      if (dbPayment.status === "CANCELLED") {
        return paymentFailure("wrong_status", 409, "Payment is cancelled");
      }

      if (dbPayment.status === "COMPLETED") {
        const txid = dbPayment.txId ?? piPayment.transaction.txid;
        if (!piPayment.status.developerCompleted) {
          try {
            await piPlatform.complete(paymentId, txid);
          } catch (error) {
            return postCommitPiFailure(error);
          }
        }
        return { ok: true, paymentId, outcome: "already_completed" };
      }

      const horizonUrl = validateHorizonTxUrl(
        piPayment.transaction.txUrl,
        config.allowedHorizonOrigins,
      );
      if (!horizonUrl.ok) {
        return paymentFailure(
          "unverified_transaction",
          400,
          horizonUrl.reason,
        );
      }

      const horizonTx = await horizon.getTransaction(horizonUrl.url);
      const verification = verifyHorizonTransaction({
        piPayment,
        dbPayment,
        horizonTx,
        expectedAppWallet: config.expectedAppWallet,
        expectedTxid: options.expectedTxid,
      });
      if (!verification.ok) {
        return paymentFailure(
          "unverified_transaction",
          400,
          verification.reason,
        );
      }

      const txid = verification.txid;
      const completion = await stores.payments.completeU2A({
        paymentId,
        txid,
      });

      if (!completion.transitioned) {
        if (completion.status === "COMPLETED") {
          if (!piPayment.status.developerCompleted) {
            const latest = await stores.payments.findById(paymentId);
            try {
              await piPlatform.complete(paymentId, latest?.txId ?? txid);
            } catch (error) {
              return postCommitPiFailure(error);
            }
          }
          return { ok: true, paymentId, outcome: "already_completed" };
        }

        return paymentFailure("wrong_status", 409, "Payment is cancelled");
      }

      await emitSafely({
        id: buildEventId.paymentCompleted(paymentId),
        name: "payments/payment-completed",
        data: { paymentId },
      });
      await revalidateAppSafely();

      try {
        await piPlatform.complete(paymentId, txid);
      } catch (error) {
        return postCommitPiFailure(error);
      }

      return { ok: true, paymentId, outcome: "completed" };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function completeU2A(
    caller: PaymentCaller,
    input: { paymentId: string; txid?: string },
  ): Promise<Settled<{ paymentId: string; alreadyCompleted: boolean }>> {
    const result = await settleU2A(input.paymentId, {
      caller,
      expectedTxid: input.txid,
      recover: false,
    });

    if (!result.ok) {
      return result;
    }

    return {
      ok: true,
      paymentId: result.paymentId,
      alreadyCompleted: result.outcome === "already_completed",
    };
  }

  async function recoverIncomplete(paymentId: string): Promise<
    Settled<{
      paymentId: string;
      outcome: "completed" | "already_completed" | "cancelled";
    }>
  > {
    return settleU2A(paymentId, { recover: true });
  }

  async function cancelU2A(
    caller: PaymentCaller,
    paymentId: string,
  ): Promise<Settled<{ paymentId: string; alreadyCancelled: boolean }>> {
    try {
      const existing = await stores.payments.findById(paymentId);

      if (existing?.status === "COMPLETED") {
        return paymentFailure(
          "wrong_status",
          409,
          "Payment is already completed",
        );
      }

      if (!existing) {
        return paymentFailure("not_found", 404, "Payment not found");
      }

      const piPayment = await piPlatform.getPayment(paymentId);

      if (piPayment.uid !== caller.uid) {
        return paymentFailure(
          "forbidden",
          403,
          "Payment does not belong to the authenticated user",
        );
      }

      if (piPayment.direction !== "user_to_app") {
        return paymentFailure(
          "invalid_request",
          400,
          "Payment must be a user-to-app payment",
        );
      }

      if (
        piPayment.status.developerCompleted ||
        piPayment.status.transactionVerified
      ) {
        return paymentFailure(
          "payment_conflict",
          409,
          "Payment is already completed on Pi",
        );
      }

      if (!piPayment.status.cancelled && !piPayment.status.userCancelled) {
        await piPlatform.cancel(paymentId);
      }

      const cancelResult = await stores.payments.cancelU2A(paymentId);

      switch (cancelResult) {
        case "cancelled":
          return { ok: true, paymentId, alreadyCancelled: false };
        case "already_cancelled":
          return { ok: true, paymentId, alreadyCancelled: true };
        case "completed":
          return paymentFailure(
            "wrong_status",
            409,
            "Payment is already completed",
          );
        case "not_found":
          return paymentFailure("not_found", 404, "Payment not found");
      }
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function claimReward(
    caller: PaymentCaller,
    rewardId: string,
  ): Promise<Settled<{ rewardId: string; amount: number }>> {
    try {
      const currentNow = now();
      const decision = await stores.claims.claim(
        rewardId,
        caller.id,
        currentNow,
        (snapshot) => decideBountyClaim(snapshot, caller.id, currentNow),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      await emitSafely({
        id: buildEventId.appToUser("CLAIM_REWARD", rewardId),
        name: "payments/app-to-user",
        data: {
          amount: decision.amount,
          memo: `Reward Payment for ${config.siteName} Bounty Hunt Contest`,
          purpose: rewardId,
          type: "CLAIM_REWARD",
          uid: decision.uid,
        },
      });

      return { ok: true, rewardId, amount: decision.amount };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function initiateExchange(
    caller: PaymentCaller,
  ): Promise<Settled<{ exchangeId: string }>> {
    try {
      const currentNow = now();
      const decision = await stores.exchanges.reserve(
        caller.id,
        currentNow,
        (snapshot) => decideExchangeReserve(snapshot, currentNow),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      const exchangeId = decision.exchangeId;
      if (!exchangeId) {
        return paymentFailure(
          "provider_unavailable",
          503,
          "Exchange was not created",
          { retryable: true },
        );
      }

      await emitSafely({
        id: buildEventId.exchangeAdded(exchangeId),
        name: "points/exchange.added",
        data: { id: exchangeId },
      });
      await revalidateAppSafely();

      return { ok: true, exchangeId };
    } catch (error) {
      return mapPortError(error);
    }
  }

  return {
    approveU2A,
    completeU2A,
    cancelU2A,
    recoverIncomplete,
    claimReward,
    initiateExchange,
  };
}
