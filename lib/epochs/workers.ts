import { piToStroopInteger, stroopIntegerToPi } from "./core";
import { buildEpochEventId } from "./rules";
import type {
  EpochCloseDueResult,
  EpochExpiryResult,
  EpochStepPort,
  EpochWorkers,
  EpochWorkersDeps,
} from "./types";

export const EXPIRY_BATCH_LIMIT = 100;

export const epochStepId = {
  closeDueEpoch: "epochs.close-due-epoch.settle",
  closeDueEpochEmitTelegram: (epochNumber: number) =>
    `epochs.close-due-epoch.emit-telegram:${epochNumber}`,
  expireUnclaimedPayouts: "epochs.expire-unclaimed-payouts.sweep",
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
    const result = await steps.run(epochStepId.closeDueEpoch, () =>
      stores.closeDueEpoch(now()),
    );

    if (result.outcome !== "settled") {
      return result;
    }

    await steps.emit(
      epochStepId.closeDueEpochEmitTelegram(result.epochNumber),
      {
        id: buildEpochEventId.tgEpochSettled(result.epochNumber),
        name: "notifications/telegram.post",
        data: {
          type: "BROADCAST",
          message: formatEpochSettledNotice(result),
        },
      },
    );

    return result;
  }

  async function expireUnclaimedPayouts(
    steps: EpochStepPort,
  ): Promise<EpochExpiryResult> {
    return steps.run(epochStepId.expireUnclaimedPayouts, () =>
      stores.expireUnclaimedPayouts(now(), EXPIRY_BATCH_LIMIT),
    );
  }

  return { closeDueEpoch, expireUnclaimedPayouts };
}
