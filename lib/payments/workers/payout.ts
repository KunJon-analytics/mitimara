import { getErrorMessage } from "@/lib/shared/guards";

import {
  buildEventId,
  decideExchangeSettle,
  floorToStroops,
  formatExchangeCreatedNotice,
  formatLegacyExchangePayoutMemo,
  formatPayoutSentNotice,
  isA2UPaymentType,
} from "../rules";
import type {
  PaymentEvent,
  PaymentSettlementDeps,
  PaymentWorkers,
  PiPaymentSnapshot,
  PayoutRequest,
  StepPort,
} from "../types";
import type { PaymentStepIds } from "./index";

type SubmitResult =
  | { ok: true; txid: string }
  | { ok: false; error: string };

function compareById(
  a: Pick<PiPaymentSnapshot, "paymentId">,
  b: Pick<PiPaymentSnapshot, "paymentId">,
): number {
  return a.paymentId < b.paymentId ? -1 : a.paymentId > b.paymentId ? 1 : 0;
}

export type PayoutWorkerMethods = Pick<
  PaymentWorkers,
  "settleExchange" | "payout"
>;

export function createPayoutWorkers(
  deps: PaymentSettlementDeps,
  paymentStepId: PaymentStepIds,
): PayoutWorkerMethods {
  const { piPayouts, stores, config } = deps;

  async function settleExchange(
    exchangeId: string,
    steps: StepPort,
  ): Promise<{ outcome: "payment_created" | "denied" | "ignored" }> {
    const decision = await steps.run(paymentStepId.exchange.settle(exchangeId), () =>
      stores.exchanges.settle(exchangeId, decideExchangeSettle),
    );

    if (decision.action === "ignore") {
      return { outcome: "ignored" };
    }

    if (decision.action === "deny") {
      return { outcome: "denied" };
    }

    const payout: PaymentEvent = {
      id: buildEventId.appToUser("POINTS_EXCHANGE", exchangeId),
      name: "payments/app-to-user",
      data: {
        amount: decision.amount,
        memo: formatLegacyExchangePayoutMemo({ siteName: config.siteName }),
        purpose: exchangeId,
        type: "POINTS_EXCHANGE",
        uid: decision.uid,
      },
    };
    await steps.emit(paymentStepId.exchange.payoutEvent(exchangeId), payout);

    await steps.emit(paymentStepId.exchange.notice(exchangeId), {
      id: buildEventId.tgExchangeCreated(exchangeId),
      name: "notifications/telegram.post",
      data: {
        message: formatExchangeCreatedNotice(
          {
            id: exchangeId,
            username: decision.username,
            pointsTraded: decision.pointsTraded,
            amount: decision.amount,
          },
          config,
        ),
        type: "DEV_MODE",
      },
    });

    return { outcome: "payment_created" };
  }

  /**
   * Submits a Pi payment. Pi submit failures are caught *inside* the step so
   * the memoized step itself resolves to `{ ok: false, error }` — a replay
   * reads that result instead of calling Pi again — while failures of the
   * step machinery itself (`steps.run` / Inngest) still propagate. The caller
   * then reconciles the payment against Pi as its own top-level awaited
   * `steps.run` before deciding whether cancellation is safe; a `step.run`
   * inside a `.catch` is not awaited by Inngest and may never run.
   */
  async function submitPayment(
    paymentId: string,
    steps: StepPort,
  ): Promise<SubmitResult> {
    return steps.run<SubmitResult>(paymentStepId.payout.submit(paymentId), async () => {
      try {
        return { ok: true, txid: await piPayouts.submitPayment(paymentId) };
      } catch (error) {
        return { ok: false, error: getErrorMessage(error) };
      }
    });
  }

  /** Cancels a payment on Pi and records `CANCELLED` in the store. */
  async function cancelIncompletePayment(
    paymentId: string,
    payment: PiPaymentSnapshot,
    steps: StepPort,
  ): Promise<void> {
    await steps.run(paymentStepId.payout.cancel(paymentId), async () => {
      await piPayouts.cancelPayment(paymentId);
      await stores.payments.syncFromPi(payment, "CANCELLED");
      if (payment.type === "ADOPTION_BONUS") {
        await stores.adoptions.restoreAdoptionBonusClaim(payment.purposeId);
      }
    });
  }

  /**
   * Completes a submitted payment on Pi and only then marks it `COMPLETED`.
   * Throws a retryable error inside the step when Pi does not confirm a
   * transaction id, so the step is not memoized with a null txid and the next
   * run retries it while the row stays `INITIALIZED`.
   */
  async function completeSubmittedPayment(
    paymentId: string,
    txid: string,
    steps: StepPort,
  ): Promise<string> {
    const completion = await steps.run<{ txid: string }>(
      paymentStepId.payout.complete(paymentId),
      async () => {
        const result = await piPayouts.completePayment(paymentId, txid);
        if (!result.txid) {
          throw new Error(
            `Payout payment ${paymentId} was not completed on Pi (no transaction id)`,
          );
        }
        return { txid: result.txid };
      },
    );

    await steps.run(paymentStepId.payout.markCompleted(paymentId), () =>
      stores.payments.markCompleted(paymentId, completion.txid),
    );

    return completion.txid;
  }

  /**
   * Reconciles a failed submit against Pi before any cancellation. A failed
   * submit can still have broadcast the transaction (for example a network
   * timeout or a "payment already has a linked txid" error), so completion is
   * persisted/completed when Pi reports a txid, and only a confirmed
   * `transaction === null` returns `NOT_SUBMITTED`.
   */
  async function reconcileSubmitFailure(
    paymentId: string,
    steps: StepPort,
  ): Promise<
    { status: "COMPLETED"; txid: string } | { status: "NOT_SUBMITTED" }
  > {
    const reconciled = await steps.run(
      paymentStepId.payout.reconcileSubmit(paymentId),
      () => piPayouts.getPayment(paymentId),
    );

    const txid = reconciled.transaction?.txid;
    if (!txid) {
      if (reconciled.transaction === null) {
        return { status: "NOT_SUBMITTED" };
      }
      throw new Error(
        `Payout payment ${paymentId} has a Pi transaction without a transaction id`,
      );
    }

    if (reconciled.status.developerCompleted) {
      await steps.run(paymentStepId.payout.syncCompleted(paymentId), () =>
        stores.payments.syncFromPi(reconciled, "COMPLETED", txid),
      );
      return { status: "COMPLETED", txid };
    }

    await steps.run(paymentStepId.payout.persistSubmitted(paymentId), () =>
      stores.payments.markSubmitted(paymentId, txid),
    );

    const completedTxid = await completeSubmittedPayment(paymentId, txid, steps);
    return { status: "COMPLETED", txid: completedTxid };
  }

  /**
   * Resumes one incomplete server payment. Returns the confirmed transaction
   * id when the payment ended up `COMPLETED`, or `null` when it was submitted
   * and then cancelled.
   */
  async function resumeIncompletePayment(
    payment: PiPaymentSnapshot,
    steps: StepPort,
  ): Promise<
    { status: "COMPLETED"; txid: string } | { status: "CANCELLED"; txid: null }
  > {
    const { paymentId } = payment;

    if (payment.status.cancelled || payment.status.userCancelled) {
      await steps.run(paymentStepId.payout.sync(paymentId), async () => {
        await stores.payments.syncFromPi(payment, "CANCELLED");
        if (payment.type === "ADOPTION_BONUS") {
          await stores.adoptions.restoreAdoptionBonusClaim(payment.purposeId);
        }
      });
      return { status: "CANCELLED", txid: null };
    }

    await steps.run(paymentStepId.payout.sync(paymentId), () =>
      stores.payments.syncFromPi(payment, "INITIALIZED", payment.transaction?.txid),
    );

    if (payment.transaction?.txid) {
      const txid = await completeSubmittedPayment(paymentId, payment.transaction.txid, steps);
      return { status: "COMPLETED", txid };
    }

    const submission = await submitPayment(paymentId, steps);
    if (!submission.ok) {
      const reconciled = await reconcileSubmitFailure(paymentId, steps);
      if (reconciled.status === "COMPLETED") {
        return { status: "COMPLETED", txid: reconciled.txid };
      }
      await cancelIncompletePayment(paymentId, payment, steps);
      return { status: "CANCELLED", txid: null };
    }

    // Persist the txId while the row is still INITIALIZED, so a crash before
    // Pi confirms completion can be reconciled instead of re-submitted.
    await steps.run(paymentStepId.payout.persistSubmitted(paymentId), () =>
      stores.payments.markSubmitted(paymentId, submission.txid),
    );

    const txid = await completeSubmittedPayment(paymentId, submission.txid, steps);
    return { status: "COMPLETED", txid };
  }

  async function payout(
    request: PayoutRequest,
    steps: StepPort,
  ): Promise<{
    outcome: "paid" | "already_paid";
    paymentId: string;
    txid: string | null;
  }> {
    if (!isA2UPaymentType(request.type)) {
      throw new Error(
        `Payout type "${request.type}" is not an app-to-user payment type`,
      );
    }

    const amount = floorToStroops(request.amount);
    if (!(amount > 0)) {
      throw new Error("Payout amount must be greater than zero");
    }

    const { type, purpose } = request;

    // Dedupe against any non-CANCELLED row for (type, purpose) across crashes.
    const existing = await steps.run(
      paymentStepId.payout.findExisting(type, purpose),
      () => stores.payments.findActiveByPurpose(type, purpose),
    );

    if (existing?.status === "COMPLETED") {
      return { outcome: "already_paid", paymentId: existing.paymentId, txid: existing.txId };
    }

    // Drain every incomplete server payment, oldest-id first, before paying.
    const incomplete = await steps.run(paymentStepId.payout.listIncomplete, () =>
      piPayouts.listIncomplete(),
    );
    const pending: PiPaymentSnapshot[] = [...incomplete];

    // A stale INITIALIZED row missing from Pi's list is reconciled from Pi
    // rather than re-created (which would double-pay).
    if (
      existing?.status === "INITIALIZED" &&
      !pending.some((payment) => payment.paymentId === existing.paymentId)
    ) {
      const stale = await steps.run(
        paymentStepId.payout.reconcile(existing.paymentId),
        () => piPayouts.getPayment(existing.paymentId),
      );
      pending.push(stale);
    }

    pending.sort(compareById);

    let paid: { paymentId: string; txid: string; amount: number } | null = null;

    for (const payment of pending) {
      const alreadyPaid = await steps.run(
        paymentStepId.payout.dedupe(payment.paymentId),
        async () => {
          // Funds already moved for this item: it must be completed, never cancelled.
          if (payment.transaction?.txid) {
            return false;
          }
          const completed = await stores.payments.findActiveByPurpose(
            payment.type,
            payment.purposeId,
          );
          return (
            completed?.status === "COMPLETED" &&
            completed.paymentId !== payment.paymentId
          );
        },
      );

      if (alreadyPaid) {
        await cancelIncompletePayment(payment.paymentId, payment, steps);
        continue;
      }

      const result = await resumeIncompletePayment(payment, steps);

      if (
        result.status === "COMPLETED" &&
        payment.type === type &&
        payment.purposeId === purpose
      ) {
        paid = { paymentId: payment.paymentId, txid: result.txid, amount: payment.amount };
      }
    }

    if (paid) {
      await emitPayoutNotice(paid.paymentId, paid.amount, paid.txid, steps);
      return { outcome: "paid", paymentId: paid.paymentId, txid: paid.txid };
    }

    const paymentId = await steps.run(paymentStepId.payout.create(type, purpose), () =>
      piPayouts.createPayment({ ...request, amount }),
    );

    await steps.run(paymentStepId.payout.insert(paymentId), () =>
      stores.payments.insertA2U({ paymentId, type, purposeId: purpose, amount }),
    );

    const submission = await submitPayment(paymentId, steps);
    if (!submission.ok) {
      const reconciled = await reconcileSubmitFailure(paymentId, steps);
      if (reconciled.status === "COMPLETED") {
        await emitPayoutNotice(paymentId, amount, reconciled.txid, steps);
        return { outcome: "paid", paymentId, txid: reconciled.txid };
      }
      await steps.run(paymentStepId.payout.cancel(paymentId), async () => {
        await piPayouts.cancelPayment(paymentId);
        await stores.payments.cancelU2A(paymentId);
        if (type === "ADOPTION_BONUS") {
          await stores.adoptions.restoreAdoptionBonusClaim(purpose);
        }
      });
      throw new Error(
        `Payout payment ${paymentId} failed to submit and was cancelled: ${submission.error}`,
      );
    }

    await steps.run(paymentStepId.payout.persistSubmitted(paymentId), () =>
      stores.payments.markSubmitted(paymentId, submission.txid),
    );

    const txid = await completeSubmittedPayment(paymentId, submission.txid, steps);

    await emitPayoutNotice(paymentId, amount, txid, steps);

    return { outcome: "paid", paymentId, txid };
  }

  async function emitPayoutNotice(
    paymentId: string,
    amount: number,
    txid: string | null,
    steps: StepPort,
  ): Promise<void> {
    await steps.emit(paymentStepId.payout.notice(paymentId), {
      id: buildEventId.tgPayoutSent(paymentId),
      name: "notifications/telegram.post",
      data: {
        message: formatPayoutSentNotice({ amount, txid }, config),
        type: "BROADCAST",
      },
    });
  }

  return { settleExchange, payout };
}
