import {
  buildEventId,
  validateHorizonTxUrl,
  verifyHorizonTransaction,
  verifyU2AApproval,
  withinStroopTolerance,
} from "../rules";
import type {
  PaymentCaller,
  PaymentSettlement,
  PaymentSettlementDeps,
  Settled,
} from "../types";
import type { PaymentSettlementHelpers } from "./index";

export type U2APaymentMethods = Pick<
  PaymentSettlement,
  "approveU2A" | "completeU2A" | "cancelU2A" | "recoverIncomplete"
>;

export function createU2APaymentMethods(
  deps: PaymentSettlementDeps,
  helpers: PaymentSettlementHelpers,
): U2APaymentMethods {
  const { piPlatform, horizon, stores, config } = deps;
  const {
    paymentFailure,
    mapPortError,
    postCommitPiFailure,
    emitSafely,
    revalidateAppSafely,
  } = helpers;

  async function approveU2A(
    caller: PaymentCaller,
    paymentId: string,
  ): Promise<Settled<{ paymentId: string; alreadyApproved: boolean }>> {
    try {
      const currentNow = (deps.now ?? (() => new Date()))();
      const piPayment = await piPlatform.getPayment(paymentId);
      const [bounty, treeAdoption, hexAdoption] = await Promise.all([
        piPayment.type === "LOCAL_BOUNTY"
          ? stores.bounties.getDepositState(piPayment.purposeId)
          : Promise.resolve(null),
        piPayment.type === "ADOPT_TREE"
          ? stores.adoptions.getTreeAdoption(piPayment.purposeId)
          : Promise.resolve(null),
        piPayment.type === "ADOPT_HEX"
          ? stores.adoptions.getHexAdoption(piPayment.purposeId)
          : Promise.resolve(null),
      ]);

      const approval = verifyU2AApproval({
        piPayment,
        caller,
        bounty,
        treeAdoption,
        hexAdoption,
        now: currentNow,
      });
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
        callerId: caller.id,
        now: currentNow,
      });

      switch (reserveResult) {
        case "reserved":
          break;
        case "already_reserved":
          return approveOnPiIfNeeded();
        case "conflict":
          return paymentFailure(
            "payment_conflict",
            409,
            "Payment conflicts with an existing payment",
          );
        case "active_payment_exists":
          return paymentFailure(
            "payment_conflict",
            409,
            "Another deposit payment is already in progress for this local bounty",
          );
        case "bounty_not_found":
          return paymentFailure("not_found", 404, "Local bounty not found");
        case "bounty_forbidden":
          return paymentFailure(
            "forbidden",
            403,
            "Only the local bounty creator can fund this bounty",
          );
        case "bounty_already_deposited":
          return paymentFailure(
            "bounty_already_deposited",
            409,
            "Local bounty already has a deposit",
          );
        case "bounty_amount_mismatch":
          return paymentFailure(
            "amount_mismatch",
            400,
            "Payment amount does not match the local bounty total",
          );
        case "bounty_expired":
          return paymentFailure(
            "payment_conflict",
            409,
            "Local bounty end date has already passed. Update the bounty dates before depositing.",
          );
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

      if (dbPayment.type === "LOCAL_BOUNTY") {
        const bounty = await stores.bounties.getDepositState(
          dbPayment.purposeId,
        );
        if (!bounty) {
          return paymentFailure("not_found", 404, "Local bounty not found");
        }
        if (bounty.paymentId !== null && bounty.paymentId !== paymentId) {
          return paymentFailure(
            "bounty_already_deposited",
            409,
            "Local bounty already has a deposit",
          );
        }
        if (
          !withinStroopTolerance(
            dbPayment.amount,
            bounty.totalBounty,
            config.amountTolerance,
          )
        ) {
          return paymentFailure(
            "amount_mismatch",
            400,
            "Payment amount does not match the local bounty total",
          );
        }
        // `endDate` is intentionally checked only at approve/reserve before the
        // user signs on-chain. Once Horizon has verified the transfer, completing
        // and funding the bounty prevents permanently stranding Pi and blocking
        // Pi SDK payments (an expired funded bounty settles cleanly through
        // `sweepExpiredBountyTranches`). Keep the paymentId and totalBounty checks
        // as defense-in-depth against corrupted legacy rows.
      }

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

  return { approveU2A, completeU2A, cancelU2A, recoverIncomplete };
}
