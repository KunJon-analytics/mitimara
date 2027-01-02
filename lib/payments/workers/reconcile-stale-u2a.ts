import {
  PaymentPortError,
  U2A_PAYMENT_TYPES,
  type PaymentFailure,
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
  | "cancel_unconfirmed"
  | "cancel_store_error";

type RecoverResult = Awaited<
  ReturnType<PaymentSettlement["recoverIncomplete"]>
>;

type RecoverAttempt =
  | { ok: true; recovered: RecoverResult }
  | { ok: false; error: unknown };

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

function isPiUnavailableError(error: unknown): boolean {
  if (error instanceof PaymentPortError) {
    return error.reason === "unavailable";
  }
  return true;
}

function isUnavailableFailure(failure: PaymentFailure): boolean {
  return failure.status === 503 || failure.failure === "provider_unavailable";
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
  const resolved =
    typeof value === "number" && Number.isFinite(value) && value >= 1
      ? Math.floor(value)
      : fallback;
  return Math.min(resolved, STALE_U2A_BATCH_SIZE);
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

  async function recover(paymentId: string): Promise<RecoverAttempt> {
    try {
      return {
        ok: true,
        recovered: await deps.settlement.recoverIncomplete(paymentId),
      };
    } catch (error) {
      return { ok: false, error };
    }
  }

  async function processRow(row: StaleInitializedU2APayment): Promise<boolean> {
    let snapshot: PiPaymentSnapshot;
    try {
      snapshot = await deps.piPlatform.getPayment(row.paymentId);
    } catch (error) {
      if (isPiNotFound(error)) {
        if (row.createdAt.getTime() <= purge404Cutoff) {
          try {
            const cancelResult = await deps.stores.payments.cancelU2A(
              row.paymentId,
            );
            if (
              cancelResult === "cancelled" ||
              cancelResult === "already_cancelled"
            ) {
              summary.cancelledNotFound += 1;
            } else {
              summary.failed += 1;
              logRowFailure(row, "cancel_unconfirmed");
            }
          } catch {
            summary.failed += 1;
            logRowFailure(row, "cancel_store_error");
          }
        } else {
          summary.deferred += 1;
        }
        return false;
      }

      summary.failed += 1;
      logRowFailure(row, "pi_unavailable");
      return true;
    }

    if (snapshot.transaction !== null) {
      const attempt = await recover(row.paymentId);
      if (!attempt.ok) {
        summary.failed += 1;
        logRowFailure(row, "recover_threw");
        return isPiUnavailableError(attempt.error);
      }
      const recovered = attempt.recovered;
      if (recovered.ok && recovered.outcome === "completed") {
        summary.completed += 1;
        return false;
      }
      if (recovered.ok && recovered.outcome === "already_completed") {
        summary.alreadyCompleted += 1;
        return false;
      }
      summary.failed += 1;
      logRowFailure(
        row,
        "recover_paid_failed",
        recovered.ok ? undefined : recovered.status,
      );
      return recovered.ok ? false : isUnavailableFailure(recovered);
    }

    const attempt = await recover(row.paymentId);
    if (!attempt.ok) {
      summary.failed += 1;
      logRowFailure(row, "recover_threw");
      return isPiUnavailableError(attempt.error);
    }
    const recovered = attempt.recovered;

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
      return false;
    }

    if (recovered.status === 409 || recovered.status === 404) {
      let rechecked: PiPaymentSnapshot;
      try {
        rechecked = await deps.piPlatform.getPayment(row.paymentId);
      } catch (error) {
        summary.failed += 1;
        logRowFailure(row, "race_recheck_failed");
        return isPiUnavailableError(error);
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
      return false;
    }

    summary.failed += 1;
    logRowFailure(row, "recover_abandoned_failed", recovered.status);
    return isUnavailableFailure(recovered);
  }

  for (const row of rows) {
    if (!isU2APaymentType(row.type)) {
      continue;
    }
    summary.scanned += 1;

    const unavailable = await processRow(row);
    if (unavailable) {
      consecutiveUnavailable += 1;
      if (consecutiveUnavailable >= CONSECUTIVE_UNAVAILABLE_LIMIT) {
        abortedEarly = true;
        break;
      }
    } else {
      consecutiveUnavailable = 0;
    }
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
