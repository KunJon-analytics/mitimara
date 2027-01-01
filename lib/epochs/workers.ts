import { epochEconomyConfig } from "@/config/rules";
import {
  buildEpochClaimableNotice,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";

import { piToStroopInteger, stroopIntegerToPi } from "./core";
import { buildEpochEventId } from "./rules";
import type {
  EpochCloseDueResult,
  EpochExpiryResult,
  EpochReconcileResult,
  EpochStepPort,
  EpochWorkers,
  EpochWorkersDeps,
} from "./types";

export const EXPIRY_BATCH_LIMIT = 100;
export const RECONCILE_BATCH_LIMIT = 100;
export const MAX_CLOSE_PER_RUN = 5;

export const epochStepId = {
  closeDueEpoch: {
    findDue: "find-due-epoch",
    findDueFor: (iteration: number) =>
      iteration === 0 ? "find-due-epoch" : `find-due-epoch-${iteration}`,
    settle: (epochNumber: number) => `settle-epoch-${epochNumber}`,
    emitTelegram: (epochNumber: number) =>
      `emit-epoch-settled-${epochNumber}`,
    notifyClaims: (epochNumber: number) =>
      `notify-epoch-claims-${epochNumber}`,
  },
  expireUnclaimedPayouts: "epochs.expire-unclaimed-payouts.sweep",
  reconcileStrandedClaims: "epochs.stranded-claims.reconcile",
} as const;

export function formatEpochSettledNotice(
  result: Extract<EpochCloseDueResult, { outcome: "settled" }>,
): string {
  const totalStroops =
    piToStroopInteger(result.totalAllocatedPi.WORK) +
    piToStroopInteger(result.totalAllocatedPi.POLICING) +
    piToStroopInteger(result.totalAllocatedPi.REFERRAL);
  const totalPi = stroopIntegerToPi(totalStroops).toFixed(2);
  return [
    `MitiMara Reward Epoch #${result.epochNumber} settled:`,
    `${result.claimsCreated} claim(s) totaling ${totalPi} Pi,`,
    `${result.rolloversCreated} rollover(s).`,
    `Epoch #${result.nextEpochNumber} is now open.`,
  ].join(" ");
}

export function createEpochWorkers(deps: EpochWorkersDeps): EpochWorkers {
  const { stores, now = () => new Date() } = deps;

  async function closeDueEpoch(
    steps: EpochStepPort,
  ): Promise<EpochCloseDueResult> {
    let lastResult: EpochCloseDueResult = { outcome: "noop" };

    for (let iteration = 0; iteration < MAX_CLOSE_PER_RUN; iteration += 1) {
      const due = await steps.run(
        epochStepId.closeDueEpoch.findDueFor(iteration),
        () => stores.findDueEpoch(now()),
      );
      if (!due) {
        return lastResult;
      }

      const result = await steps.run(
        epochStepId.closeDueEpoch.settle(due.epochNumber),
        () => stores.settleDueEpoch(due.epochNumber, now()),
      );

      if (result.outcome !== "settled") {
        return lastResult;
      }

      await steps.emit(
        epochStepId.closeDueEpoch.emitTelegram(result.epochNumber),
        {
          id: buildEpochEventId.tgEpochSettled(result.epochNumber),
          name: "notifications/telegram.post",
          data: {
            type: "BROADCAST",
            message: formatEpochSettledNotice(result),
          },
        },
      );

      const claims = result.claims ?? [];
      if (claims.length > 0) {
        const notifications = claims.map((claim) =>
          buildEpochClaimableNotice({
            userId: claim.userId,
            claimId: claim.id,
            amountPi: claim.amountPi,
            expiresAt: claim.expiresAt,
            pool: claim.pool,
          }),
        );
        await steps.emit(
          epochStepId.closeDueEpoch.notifyClaims(result.epochNumber),
          {
            id: buildUserNotifyEventId(
              `epoch-claimable:${result.epochNumber}`,
              notifications,
            ),
            name: "notifications/user.notify",
            data: { notifications },
          },
        );
      }

      lastResult = result;
    }

    return lastResult;
  }

  async function expireUnclaimedPayouts(
    steps: EpochStepPort,
  ): Promise<EpochExpiryResult> {
    return steps.run(epochStepId.expireUnclaimedPayouts, () =>
      stores.expireUnclaimedPayouts(now(), EXPIRY_BATCH_LIMIT),
    );
  }

  async function reconcileStrandedClaims(
    steps: EpochStepPort,
  ): Promise<EpochReconcileResult> {
    return steps.run(epochStepId.reconcileStrandedClaims, () =>
      stores.reconcileStrandedClaims(
        now(),
        epochEconomyConfig.claimReconcileGraceMinutes,
        RECONCILE_BATCH_LIMIT,
      ),
    );
  }

  return { closeDueEpoch, expireUnclaimedPayouts, reconcileStrandedClaims };
}
