import {
  buildEventId,
  decideExchangeSettle,
  floorToStroops,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
  formatExchangeCreatedNotice,
  formatPayoutSentNotice,
  isA2UPaymentType,
} from "./rules";
import type {
  PaymentEvent,
  PaymentSettlementDeps,
  PaymentWorkers,
  PiPaymentSnapshot,
  PayoutRequest,
  StepPort,
} from "./types";

/**
 * Inngest concurrency for the app-to-user payout function. Payouts mutate the
 * shared "incomplete server payments" queue on Pi, so only one may drain it.
 */
export const PAYOUT_CONCURRENCY = { limit: 1 } as const;

/**
 * Deterministic step ids. Every id is keyed by a stable entity id (paymentId,
 * exchangeId, localBountyId) or by the request's `(type, purpose)` — never by
 * list index — so a replayed run memoizes onto the same steps.
 */
export const paymentStepId = {
  exchange: {
    settle: (exchangeId: string) => `exchange.settle:${exchangeId}`,
    payoutEvent: (exchangeId: string) => `exchange.emit-payout:${exchangeId}`,
    notice: (exchangeId: string) => `exchange.emit-notice:${exchangeId}`,
  },
  payout: {
    findExisting: (type: string, purpose: string) =>
      `payout.find-existing:${type}:${purpose}`,
    listIncomplete: "payout.list-incomplete",
    reconcile: (paymentId: string) => `payout.reconcile:${paymentId}`,
    sync: (paymentId: string) => `payout.sync:${paymentId}`,
    dedupe: (paymentId: string) => `payout.dedupe:${paymentId}`,
    create: (type: string, purpose: string) => `payout.create:${type}:${purpose}`,
    insert: (paymentId: string) => `payout.insert:${paymentId}`,
    submit: (paymentId: string) => `payout.submit:${paymentId}`,
    reconcileSubmit: (paymentId: string) =>
      `payout.reconcile-submit:${paymentId}`,
    syncCompleted: (paymentId: string) => `payout.sync-completed:${paymentId}`,
    persistSubmitted: (paymentId: string) =>
      `payout.persist-submitted:${paymentId}`,
    complete: (paymentId: string) => `payout.complete:${paymentId}`,
    markCompleted: (paymentId: string) =>
      `payout.mark-completed:${paymentId}`,
    cancel: (paymentId: string) => `payout.cancel:${paymentId}`,
    notice: (paymentId: string) => `payout.emit-notice:${paymentId}`,
  },
  afterCompletion: {
    load: (paymentId: string) => `after-completion.load:${paymentId}`,
    pots: (paymentId: string) => `after-completion.emit-pots:${paymentId}`,
    bountyDeposited: (paymentId: string) =>
      `after-completion.emit-bounty-deposited:${paymentId}`,
    notice: (paymentId: string) =>
      `after-completion.emit-notice:${paymentId}`,
  },
  finishDeposit: {
    load: (localBountyId: string, paymentId: string) =>
      `finish-deposit.load:${localBountyId}:${paymentId}`,
    geocode: (localBountyId: string) => `finish-deposit.geocode:${localBountyId}`,
    setLocation: (localBountyId: string) =>
      `finish-deposit.set-location:${localBountyId}`,
    pots: (paymentId: string) => `finish-deposit.emit-pots:${paymentId}`,
    notice: (paymentId: string) => `finish-deposit.emit-notice:${paymentId}`,
  },
} as const;

type SubmitResult =
  | { ok: true; txid: string }
  | { ok: false; error: string };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function compareById(
  a: Pick<PiPaymentSnapshot, "paymentId">,
  b: Pick<PiPaymentSnapshot, "paymentId">,
): number {
  return a.paymentId < b.paymentId ? -1 : a.paymentId > b.paymentId ? 1 : 0;
}

export function createPaymentWorkers(deps: PaymentSettlementDeps): PaymentWorkers {
  const { piPayouts, geocoder, stores, config } = deps;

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
        memo: "Mitimara points exchange for Pi",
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
        return { ok: false, error: errorMessage(error) };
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
      await steps.run(paymentStepId.payout.sync(paymentId), () =>
        stores.payments.syncFromPi(payment, "CANCELLED"),
      );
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

  async function afterCompletion(
    paymentId: string,
    steps: StepPort,
  ): Promise<{ handled: boolean }> {
    const payment = await steps.run(
      paymentStepId.afterCompletion.load(paymentId),
      () => stores.payments.getCompleted(paymentId),
    );

    if (!payment || payment.status !== "COMPLETED" || payment.isRefunded) {
      return { handled: false };
    }

    if (payment.type === "DONATE" || payment.type === "SUBSCRIBE") {
      await steps.emit(paymentStepId.afterCompletion.pots(paymentId), {
        id: buildEventId.potsUpdatedForPayment(paymentId),
        name: "pots/balance-updated",
        data: { amount: payment.amount },
      });
    }

    if (payment.type === "LOCAL_BOUNTY") {
      await steps.emit(paymentStepId.afterCompletion.bountyDeposited(paymentId), {
        id: buildEventId.bountyDeposited(paymentId),
        name: "payments/bounty-deposited",
        data: { localHuntId: payment.purposeId, paymentId },
      });
    }

    await steps.emit(paymentStepId.afterCompletion.notice(paymentId), {
      id: buildEventId.tgPaymentCompleted(paymentId),
      name: "notifications/telegram.post",
      data: {
        message: formatCompletedPaymentNotice(payment, config),
        type: "BROADCAST",
      },
    });

    return { handled: true };
  }

  async function finishDeposit(
    input: { paymentId: string; localBountyId: string },
    steps: StepPort,
  ): Promise<{ handled: boolean; location: string | null }> {
    const { paymentId, localBountyId } = input;

    const bounty = await steps.run(
      paymentStepId.finishDeposit.load(localBountyId, paymentId),
      () => stores.bounties.getForDeposit(localBountyId, paymentId),
    );

    if (!bounty) {
      return { handled: false, location: null };
    }

    // Reverse geocoding is best-effort: a failing geocoder must never block
    // the tax accounting or the bounty broadcast.
    const location = await steps.run(
      paymentStepId.finishDeposit.geocode(localBountyId),
      async () => {
        try {
          return await geocoder.reverse({
            latitude: bounty.centerLatitude,
            longitude: bounty.centerLongitude,
          });
        } catch {
          return null;
        }
      },
    );

    if (location !== null) {
      await steps.run(paymentStepId.finishDeposit.setLocation(localBountyId), () =>
        stores.bounties.setLocation(localBountyId, location),
      );
    }

    // The bounty tax was already booked when the deposit payment completed; it
    // is only reported to the pots here. `bountyClaimed` is never touched.
    const tax = floorToStroops(bounty.totalBounty * config.localBountyTax);

    await steps.emit(paymentStepId.finishDeposit.pots(paymentId), {
      id: buildEventId.potsUpdatedForBountyTax(paymentId),
      name: "pots/balance-updated",
      data: { amount: tax },
    });

    await steps.emit(paymentStepId.finishDeposit.notice(paymentId), {
      id: buildEventId.tgBountyDeposited(paymentId),
      name: "notifications/telegram.post",
      data: {
        message: formatBountyDepositNotice(bounty, location, config),
        type: "BROADCAST",
      },
    });

    return { handled: true, location };
  }

  return { settleExchange, payout, afterCompletion, finishDeposit };
}
