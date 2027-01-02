import type { PrismaClient } from "@/generated/prisma/client";
import { localBountyLogicConfig } from "@/config/rules";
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
  "ADOPT_TREE",
  "ADOPT_HEX",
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

export type CreditOpenPotsInput = Readonly<{
  amount: number;
  paymentId?: string;
  localBountyTax?: number;
  now?: () => Date;
}>;

export type CreditOpenPotsResult =
  | Readonly<{
      status: "credited";
      message: string;
      creditedAmount: number;
    }>
  | Readonly<{
      status: "skipped";
      skipped: true;
      reason: "already_credited_or_ineligible";
    }>
  | Readonly<{
      status: "no_open_pots";
      message: string;
    }>;

function isReconcilableType(value: string): value is ReconcilableType {
  return (
    value === "DONATE" ||
    value === "SUBSCRIBE" ||
    value === "LOCAL_BOUNTY" ||
    value === "ADOPT_TREE" ||
    value === "ADOPT_HEX"
  );
}

function resolveCreditAmount(
  type: string,
  amount: number,
  localBountyTax: number,
  treeAdoptionPotSharePi?: number | null,
): number {
  if (type === "LOCAL_BOUNTY") {
    return floorToStroops(amount * localBountyTax);
  }
  if (type === "ADOPT_TREE") {
    return treeAdoptionPotSharePi ?? 0;
  }
  return amount;
}

async function loadTreeAdoptionPotSharePi(
  tx: unknown,
  purposeId: string,
): Promise<number> {
  const client = tx as {
    treeAdoption?: {
      findUnique(args: unknown): Promise<{ potSharePi: number } | null>;
    };
  };
  if (typeof client.treeAdoption?.findUnique !== "function") {
    throw new Error(
      `Tree adoption store is unavailable while resolving ADOPT_TREE payment for ${purposeId}`,
    );
  }
  const adoption = await client.treeAdoption.findUnique({
    where: { id: purposeId },
    select: { potSharePi: true },
  });
  if (!adoption) {
    throw new Error(
      `Tree adoption ${purposeId} not found while crediting ADOPT_TREE payment`,
    );
  }
  return adoption.potSharePi;
}

/**
 * Credits an event's amount across all open pots with stroop-exact splits.
 * When `paymentId` is provided the payment row is the source of truth:
 * eligibility is checked, the credit amount is derived from the immutable
 * `Payment.amount`, and `potCreditedAt` is stamped via compare-and-set inside
 * the same Serializable transaction so duplicate events are strict no-ops.
 */
export async function creditOpenPots(
  prisma: PrismaClient,
  input: CreditOpenPotsInput,
): Promise<CreditOpenPotsResult> {
  const paymentId = input.paymentId;
  const localBountyTax =
    input.localBountyTax ?? localBountyLogicConfig.tax;
  const clock = input.now ?? (() => new Date());

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx): Promise<CreditOpenPotsResult> => {
        const now = clock();
        let creditAmountPi = input.amount;

        if (paymentId) {
          const payment = await tx.payment.findUnique({
            where: { paymentId },
            select: {
              status: true,
              isRefunded: true,
              potCreditedAt: true,
              type: true,
              amount: true,
              purposeId: true,
            },
          });

          if (
            !payment ||
            payment.status !== "COMPLETED" ||
            payment.isRefunded ||
            payment.potCreditedAt !== null
          ) {
            return {
              status: "skipped",
              skipped: true,
              reason: "already_credited_or_ineligible",
            };
          }

          const adoptionPotSharePi =
            payment.type === "ADOPT_TREE"
              ? await loadTreeAdoptionPotSharePi(tx, payment.purposeId)
              : null;
          creditAmountPi = resolveCreditAmount(
            payment.type,
            payment.amount,
            localBountyTax,
            adoptionPotSharePi,
          );

          if (creditAmountPi <= 0) {
            const marked = await tx.payment.updateMany({
              where: {
                paymentId,
                status: "COMPLETED",
                isRefunded: false,
                potCreditedAt: null,
              },
              data: { potCreditedAt: now },
            });
            if (marked.count !== 1) {
              return {
                status: "skipped",
                skipped: true,
                reason: "already_credited_or_ineligible",
              };
            }
            return {
              status: "credited",
              message: `Payment ${paymentId} has no open pot share to credit`,
              creditedAmount: 0,
            };
          }
        }

        const openPots = await tx.pot.findMany({
          where: { isOpen: true },
          orderBy: { id: "asc" },
          select: { id: true, name: true, revenueFraction: true },
        });

        if (openPots.length === 0) {
          if (paymentId) {
            throw new Error(
              `No open pots available to credit payment ${paymentId}`,
            );
          }
          return { status: "no_open_pots", message: "No open pots" };
        }

        const allocations = splitAmountAcrossOpenPots(
          creditAmountPi,
          openPots,
        );

        if (paymentId) {
          const claimed = await tx.payment.updateMany({
            where: {
              paymentId,
              status: "COMPLETED",
              isRefunded: false,
              potCreditedAt: null,
            },
            data: { potCreditedAt: now },
          });
          if (claimed.count !== 1) {
            return {
              status: "skipped",
              skipped: true,
              reason: "already_credited_or_ineligible",
            };
          }
        }

        for (const allocation of allocations) {
          const updated = await tx.pot.updateMany({
            where: { id: allocation.id },
            data: { balance: { increment: allocation.amountPi } },
          });
          if (updated.count !== 1) {
            throw new Error(
              paymentId
                ? `Pot "${allocation.id}" not found while crediting payment ${paymentId}`
                : `Pot "${allocation.id}" not found while crediting pots`,
            );
          }
        }

        return {
          status: "credited",
          message: `All ${allocations.length} open pots have received share of: ${creditAmountPi} payment`,
          creditedAmount: creditAmountPi,
        };
      },
      { isolationLevel: "Serializable" },
    ),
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
                updatedAt: true,
              },
            });

            if (
              !payment ||
              payment.status !== "COMPLETED" ||
              payment.isRefunded ||
              payment.potCreditedAt !== null ||
              !isReconcilableType(payment.type) ||
              payment.updatedAt.getTime() > cutoff.getTime()
            ) {
              return null;
            }

            const adoptionPotSharePi =
              payment.type === "ADOPT_TREE"
                ? await loadTreeAdoptionPotSharePi(tx, payment.purposeId)
                : null;
            const creditAmountPi = resolveCreditAmount(
              payment.type,
              payment.amount,
              options.localBountyTax,
              adoptionPotSharePi,
            );

            if (creditAmountPi <= 0) {
              const marked = await tx.payment.updateMany({
                where: {
                  paymentId: payment.paymentId,
                  status: "COMPLETED",
                  isRefunded: false,
                  potCreditedAt: null,
                },
                data: { potCreditedAt: now },
              });
              return marked.count === 1 ? 0 : null;
            }

            const openPots = await tx.pot.findMany({
              where: { isOpen: true },
              orderBy: { id: "asc" },
              select: { id: true, name: true, revenueFraction: true },
            });
            if (openPots.length === 0) {
              throw new Error(
                `No open pots available to reconcile payment ${payment.paymentId}`,
              );
            }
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
