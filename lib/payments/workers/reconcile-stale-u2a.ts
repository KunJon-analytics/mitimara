import {
  PaymentPortError,
  U2A_PAYMENT_TYPES,
  type PaymentSettlement,
  type PaymentSettlementDeps,
  type PiPaymentSnapshot,
  type ReconcileStaleU2AOptions,
  type ReconcileStaleU2AResult,
  type StaleInitializedU2APayment,
} from "../types";

export type {
  ReconcileStaleU2AOptions,
  ReconcileStaleU2AResult,
  StaleInitializedU2APayment,
} from "../types";

export const STALE_U2A_THRESHOLD_HOURS = 24;
export const PURGE_404_GRACE_HOURS = 72;
export const STALE_U2A_BATCH_SIZE = 25;
export const CONSECUTIVE_UNAVAILABLE_LIMIT = 3;

const HOUR_MS = 3_600_000;

export type ReconcileStaleU2ADeps = PaymentSettlementDeps & {
  settlement: Pick<PaymentSettlement, "recoverIncomplete">;
};

type RowFailureReason =
  | "pi_unavailable"
  | "recover_threw"
  | "recover_paid_failed"
  | "recover_abandoned_failed"
  | "race_recheck_failed"
  | "race_unconfirmed"
  | "race_cancel_store_error"
  | "cancel_store_error";

function isU2APaymentType(value: string): boolean {
  return (U2A_PAYMENT_TYPES as readonly string[]).includes(value);
}

function isPiNotFound(error: unknown): boolean {
  return (
    error instanceof PaymentPortError &&
    error.port === "pi_platform" &&
    error.reason === "not_found"
  );
}

function normalizePositiveNumber(
  value: number | undefined,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function normalizeNonNegativeNumber(
  value: number | undefined,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : fallback;
}

function logRowFailure(
  row: StaleInitializedU2APayment,
  reason: RowFailureReason,
  status?: number,
): void {
  console.warn("[payments] stale U2A reconcile row failed", {
    paymentId: row.paymentId,
    type: row.type,
    reason,
    ...(status === undefined ? {} : { status }),
  });
}

export async function reconcileStaleInitializedU2A(
  deps: ReconcileStaleU2ADeps,
  options: ReconcileStaleU2AOptions = {},
): Promise<ReconcileStaleU2AResult> {
  const now = options.now ?? new Date();
  const thresholdHours = normalizePositiveNumber(
    options.thresholdHours,
    STALE_U2A_THRESHOLD_HOURS,
  );
  const purge404GraceHours = normalizeNonNegativeNumber(
    options.purge404GraceHours,
    PURGE_404_GRACE_HOURS,
  );
  const limit = normalizeLimit(options.limit, STALE_U2A_BATCH_SIZE);
  const olderThan = new Date(now.getTime() - thresholdHours * HOUR_MS);
  const purge404Cutoff = now.getTime() - purge404GraceHours * HOUR_MS;

  const summary: ReconcileStaleU2AResult = {
    scanned: 0,
    completed: 0,
    alreadyCompleted: 0,
    cancelled: 0,
    cancelledNotFound: 0,
    deferred: 0,
    failed: 0,
  };

  const rows = await deps.stores.payments.findStaleInitializedU2A({
    olderThan,
    limit,
  });

  let consecutiveUnavailable = 0;
  let abortedEarly = false;

  async function recover(paymentId: string) {
    try {
      return await deps.settlement.recoverIncomplete(paymentId);
    } catch {
      return null;
    }
  }

  for (const row of rows) {
    if (!isU2APaymentType(row.type)) {
      continue;
    }
    summary.scanned += 1;

    let snapshot: PiPaymentSnapshot;
    try {
      snapshot = await deps.piPlatform.getPayment(row.paymentId);
      consecutiveUnavailable = 0;
    } catch (error) {
      if (isPiNotFound(error)) {
        consecutiveUnavailable = 0;
        if (row.createdAt.getTime() <= purge404Cutoff) {
          try {
            await deps.stores.payments.cancelU2A(row.paymentId);
            summary.cancelledNotFound += 1;
          } catch {
            summary.failed += 1;
            logRowFailure(row, "cancel_store_error");
          }
        } else {
          summary.deferred += 1;
        }
        continue;
      }

      summary.failed += 1;
      consecutiveUnavailable += 1;
      logRowFailure(row, "pi_unavailable");
      if (consecutiveUnavailable >= CONSECUTIVE_UNAVAILABLE_LIMIT) {
        abortedEarly = true;
        break;
      }
      continue;
    }

    if (snapshot.transaction !== null) {
      const recovered = await recover(row.paymentId);
      if (recovered === null) {
        summary.failed += 1;
        logRowFailure(row, "recover_threw");
      } else if (recovered.ok && recovered.outcome === "completed") {
        summary.completed += 1;
      } else if (recovered.ok && recovered.outcome === "already_completed") {
        summary.alreadyCompleted += 1;
      } else {
        summary.failed += 1;
        logRowFailure(
          row,
          "recover_paid_failed",
          recovered.ok ? undefined : recovered.status,
        );
      }
      continue;
    }

    const recovered = await recover(row.paymentId);
    if (recovered === null) {
      summary.failed += 1;
      logRowFailure(row, "recover_threw");
      continue;
    }

    if (recovered.ok) {
      switch (recovered.outcome) {
        case "cancelled":
          summary.cancelled += 1;
          break;
        case "completed":
          summary.completed += 1;
          break;
        case "already_completed":
          summary.alreadyCompleted += 1;
          break;
      }
      continue;
    }

    if (recovered.status === 409 || recovered.status === 404) {
      let rechecked: PiPaymentSnapshot;
      try {
        rechecked = await deps.piPlatform.getPayment(row.paymentId);
      } catch {
        summary.failed += 1;
        logRowFailure(row, "race_recheck_failed");
        continue;
      }

      if (
        rechecked.transaction === null &&
        (rechecked.status.cancelled || rechecked.status.userCancelled)
      ) {
        try {
          const cancelResult = await deps.stores.payments.cancelU2A(
            row.paymentId,
          );
          if (
            cancelResult === "cancelled" ||
            cancelResult === "already_cancelled"
          ) {
            summary.cancelled += 1;
          } else {
            summary.failed += 1;
            logRowFailure(row, "race_unconfirmed");
          }
        } catch {
          summary.failed += 1;
          logRowFailure(row, "race_cancel_store_error");
        }
      } else {
        summary.failed += 1;
        logRowFailure(row, "race_unconfirmed");
      }
      continue;
    }

    summary.failed += 1;
    logRowFailure(row, "recover_abandoned_failed", recovered.status);
  }

  const summaryLog = {
    ...summary,
    thresholdHours,
    purge404GraceHours,
    limit,
    abortedEarly,
  };
  if (abortedEarly) {
    console.error(
      "[payments] stale U2A reconcile stopped after consecutive Pi unavailability",
      summaryLog,
    );
  } else if (summary.scanned > 0 || summary.failed > 0) {
    console.warn("[payments] stale U2A reconcile summary", summaryLog);
  }

  return summary;
}
