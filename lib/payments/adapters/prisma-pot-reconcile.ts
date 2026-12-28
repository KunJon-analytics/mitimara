import type { PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  STROOP_SCALE,
  floorToStroops,
  splitAmountAcrossOpenPots,
} from "../rules";

const DEFAULT_BATCH_SIZE = 100;

const RECONCILABLE_TYPES = [
  "DONATE",
  "SUBSCRIBE",
  "LOCAL_BOUNTY",
] as const;

type ReconcilableType = (typeof RECONCILABLE_TYPES)[number];

export type ReconcileUncreditedPotsOptions = Readonly<{
  localBountyTax: number;
  graceMinutes: number;
  batchSize?: number;
  now?: () => Date;
}>;

export type ReconcileUncreditedPotsResult = Readonly<{
  creditedCount: number;
  totalCreditedPi: number;
  skippedCount: number;
}>;

function isReconcilableType(value: string): value is ReconcilableType {
  return (
    value === "DONATE" ||
    value === "SUBSCRIBE" ||
    value === "LOCAL_BOUNTY"
  );
}

/**
 * Reconciles COMPLETED U2A payments whose pot credit never landed (e.g. the
 * `pots/balance-updated` event was lost). Each candidate is credited inside
 * its own Serializable transaction and stamped with `potCreditedAt` via a
 * compare-and-set update, so overlapping runs can never double-credit a
 * payment and a single poison row cannot abort the sweep.
 */
export async function reconcileUncreditedPots(
  prisma: PrismaClient,
  options: ReconcileUncreditedPotsOptions,
): Promise<ReconcileUncreditedPotsResult> {
  const clock = options.now ?? (() => new Date());
  const now = clock();
  const graceMinutes =
    Number.isFinite(options.graceMinutes) && options.graceMinutes > 0
      ? options.graceMinutes
      : 0;
  const cutoff = new Date(now.getTime() - graceMinutes * 60_000);
  const requestedBatch = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const batchSize =
    Number.isFinite(requestedBatch) && requestedBatch >= 1
      ? Math.floor(requestedBatch)
      : DEFAULT_BATCH_SIZE;

  const candidates = await prisma.payment.findMany({
    where: {
      status: "COMPLETED",
      isRefunded: false,
      potCreditedAt: null,
      type: { in: [...RECONCILABLE_TYPES] },
      updatedAt: { lte: cutoff },
    },
    orderBy: [{ updatedAt: "asc" }, { paymentId: "asc" }],
    take: batchSize,
    select: {
      paymentId: true,
      type: true,
      amount: true,
      purposeId: true,
    },
  });

  let creditedCount = 0;
  let skippedCount = 0;
  let totalCreditedStroops = 0;

  for (const candidate of candidates) {
    try {
      const creditedAmountPi = await withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<number | null> => {
            const payment = await tx.payment.findUnique({
              where: { paymentId: candidate.paymentId },
              select: {
                paymentId: true,
                type: true,
                amount: true,
                purposeId: true,
                status: true,
                isRefunded: true,
                potCreditedAt: true,
              },
            });

            if (
              !payment ||
              payment.status !== "COMPLETED" ||
              payment.isRefunded ||
              payment.potCreditedAt !== null ||
              !isReconcilableType(payment.type)
            ) {
              return null;
            }

            let creditAmountPi: number;
            if (payment.type === "LOCAL_BOUNTY") {
              const bounty = await tx.localBounty.findUnique({
                where: { id: payment.purposeId },
                select: { totalBounty: true },
              });
              if (!bounty) {
                throw new Error(
                  `Local bounty "${payment.purposeId}" not found while reconciling pot credit for ${payment.paymentId}`,
                );
              }
              creditAmountPi = floorToStroops(
                bounty.totalBounty * options.localBountyTax,
              );
            } else {
              creditAmountPi = payment.amount;
            }

            const openPots = await tx.pot.findMany({
              where: { isOpen: true },
              orderBy: { id: "asc" },
              select: { id: true, name: true, revenueFraction: true },
            });
            const allocations = splitAmountAcrossOpenPots(
              creditAmountPi,
              openPots,
            );

            const claimed = await tx.payment.updateMany({
              where: {
                paymentId: payment.paymentId,
                status: "COMPLETED",
                isRefunded: false,
                potCreditedAt: null,
              },
              data: { potCreditedAt: now },
            });
            if (claimed.count !== 1) {
              return null;
            }

            for (const allocation of allocations) {
              const updated = await tx.pot.updateMany({
                where: { id: allocation.id },
                data: { balance: { increment: allocation.amountPi } },
              });
              if (updated.count !== 1) {
                throw new Error(
                  `Pot "${allocation.id}" not found while reconciling pot credit for ${payment.paymentId}`,
                );
              }
            }

            return creditAmountPi;
          },
          { isolationLevel: "Serializable" },
        ),
      );

      if (creditedAmountPi === null) {
        skippedCount += 1;
        continue;
      }

      creditedCount += 1;
      totalCreditedStroops += Math.round(
        floorToStroops(creditedAmountPi) * STROOP_SCALE,
      );
    } catch (error) {
      skippedCount += 1;
      console.error(
        "[payments] pot reconcile row failed",
        { paymentId: candidate.paymentId },
        error,
      );
    }
  }

  return {
    creditedCount,
    totalCreditedPi: totalCreditedStroops / STROOP_SCALE,
    skippedCount,
  };
}
