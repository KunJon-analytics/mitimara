import { createPaymentSettlement } from "../core";
import type { PaymentSettlementDeps, PaymentWorkers } from "../types";
import { createPayoutWorkers } from "./payout";
import { createPostCompletionWorkers } from "./post-completion";
import { reconcileStaleInitializedU2A } from "./reconcile-stale-u2a";

export {
  CONSECUTIVE_UNAVAILABLE_LIMIT,
  PURGE_404_GRACE_HOURS,
  STALE_U2A_BATCH_SIZE,
  STALE_U2A_THRESHOLD_HOURS,
  reconcileStaleInitializedU2A,
} from "./reconcile-stale-u2a";
export type { ReconcileStaleU2ADeps } from "./reconcile-stale-u2a";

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
    hexAdoption: (paymentId: string) =>
      `after-completion.load-hex-adoption:${paymentId}`,
    notify: (paymentId: string) =>
      `after-completion.emit-user-notify:${paymentId}`,
    hexStats: (paymentId: string) =>
      `after-completion.emit-h3-stats:${paymentId}`,
  },
  finishDeposit: {
    load: (localBountyId: string, paymentId: string) =>
      `finish-deposit.load:${localBountyId}:${paymentId}`,
    geocode: (localBountyId: string) => `finish-deposit.geocode:${localBountyId}`,
    setLocation: (localBountyId: string) =>
      `finish-deposit.set-location:${localBountyId}`,
    pots: (paymentId: string) => `finish-deposit.emit-pots:${paymentId}`,
    notice: (paymentId: string) => `finish-deposit.emit-notice:${paymentId}`,
    notify: (paymentId: string) => `finish-deposit.emit-user-notify:${paymentId}`,
  },
} as const;

export type PaymentStepIds = typeof paymentStepId;

export function createPaymentWorkers(deps: PaymentSettlementDeps): PaymentWorkers {
  const settlement = createPaymentSettlement(deps);
  const reconcileDeps = { ...deps, settlement };
  return {
    ...createPayoutWorkers(deps, paymentStepId),
    ...createPostCompletionWorkers(deps, paymentStepId),
    reconcileStaleInitializedU2A: (options) =>
      reconcileStaleInitializedU2A(reconcileDeps, options),
  };
}
