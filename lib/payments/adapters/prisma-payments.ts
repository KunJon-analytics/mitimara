import type { PrismaClient } from "@/generated/prisma/client";
import type { PiTransactionType } from "@/generated/prisma/enums";
import { operationalPointsConfig } from "@/config/rules";
import {
  isP2002Error,
  withSerializableRetry,
} from "@/lib/shared/prisma-errors";

import {
  AMOUNT_TOLERANCE,
  floorToStroops,
  withinStroopTolerance,
} from "../rules";
import {
  PaymentPortError,
  type CompleteU2AResult,
  type DepositBountyRecord,
  type LocalBountyDepositState,
  type LocalBountyStorePort,
  type PaymentStores,
  type PiPaymentStorePort,
  type StoredPayment,
} from "../types";

export type PrismaPaymentStoreOptions = Readonly<{
  treeRewardPotName: string;
  starterPoints: number;
  localBountyTax: number;
  minCreatorPoints: number;
  subscriptionPoints: number;
  now?: () => Date;
}>;

const DAY_MS = 24 * 60 * 60 * 1000;

const PAYMENT_SELECT = {
  paymentId: true,
  amount: true,
  type: true,
  purposeId: true,
  status: true,
  txId: true,
  isRefunded: true,
} as const;

type PaymentRow = {
  paymentId: string;
  amount: number;
  type: string;
  purposeId: string;
  status: StoredPayment["status"];
  txId: string | null;
  isRefunded: boolean;
};

function toStoredPayment(row: PaymentRow): StoredPayment {
  return {
    paymentId: row.paymentId,
    amount: row.amount,
    type: row.type,
    purposeId: row.purposeId,
    status: row.status,
    txId: row.txId,
    isRefunded: row.isRefunded,
  };
}

export function createPrismaPaymentPorts(
  prisma: PrismaClient,
  options: PrismaPaymentStoreOptions,
): Pick<PaymentStores, "payments" | "bounties"> {
  const {
    localBountyTax,
    minCreatorPoints,
    subscriptionPoints,
  } = options;
  const clock = options.now ?? (() => new Date());

  const payments: PiPaymentStorePort = {
    async findById(paymentId: string): Promise<StoredPayment | null> {
      const row = await prisma.payment.findUnique({
        where: { paymentId },
        select: PAYMENT_SELECT,
      });
      return row ? toStoredPayment(row) : null;
    },

    async findActiveByPurpose(
      type: string,
      purposeId: string,
    ): Promise<StoredPayment | null> {
      const rows = await prisma.payment.findMany({
        where: {
          type: type as PiTransactionType,
          purposeId,
          status: { not: "CANCELLED" },
        },
        select: PAYMENT_SELECT,
        orderBy: { createdAt: "asc" },
      });
      const completed = rows.find((row) => row.status === "COMPLETED");
      const match = completed ?? rows[0];
      return match ? toStoredPayment(match) : null;
    },

    async reserveU2A(input): Promise<
      "reserved" | "already_reserved" | "conflict"
    > {
      const classify = (existing: PaymentRow): "already_reserved" | "conflict" => {
        if (
          existing.status === "INITIALIZED" &&
          existing.type === input.type &&
          existing.purposeId === input.purposeId &&
          withinStroopTolerance(
            existing.amount,
            input.amount,
            AMOUNT_TOLERANCE,
          )
        ) {
          return "already_reserved";
        }
        return "conflict";
      };

      const existing = await prisma.payment.findUnique({
        where: { paymentId: input.paymentId },
        select: PAYMENT_SELECT,
      });
      if (existing) {
        return classify(existing);
      }

      try {
        await prisma.payment.create({
          data: {
            paymentId: input.paymentId,
            amount: input.amount,
            type: input.type as PiTransactionType,
            purposeId: input.purposeId,
            status: "INITIALIZED",
          },
          select: { paymentId: true },
        });
        return "reserved";
      } catch (error) {
        if (isP2002Error(error)) {
          const raced = await prisma.payment.findUnique({
            where: { paymentId: input.paymentId },
            select: PAYMENT_SELECT,
          });
          return raced ? classify(raced) : "conflict";
        }
        throw error;
      }
    },

    async completeU2A(input): Promise<CompleteU2AResult> {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<CompleteU2AResult> => {
            const transitioned = await tx.payment.updateMany({
              where: { paymentId: input.paymentId, status: "INITIALIZED" },
              data: {
                status: "COMPLETED",
                txId: input.txid,
                updatedAt: clock(),
              },
            });

            if (transitioned.count === 0) {
              const existing = await tx.payment.findUnique({
                where: { paymentId: input.paymentId },
                select: { status: true },
              });
              if (!existing) {
                throw new PaymentPortError(
                  "store",
                  "not_found",
                  "Payment not found",
                );
              }
              if (
                existing.status === "COMPLETED" ||
                existing.status === "CANCELLED"
              ) {
                return {
                  transitioned: false as const,
                  status: existing.status,
                };
              }
              throw new PaymentPortError(
                "store",
                "conflict",
                "Payment could not be completed",
              );
            }

            const payment = await tx.payment.findUnique({
              where: { paymentId: input.paymentId },
              select: { type: true, purposeId: true, amount: true },
            });
            if (!payment) {
              throw new PaymentPortError(
                "store",
                "not_found",
                "Payment not found",
              );
            }

            if (payment.type === "SUBSCRIBE") {
              const currentUser = await tx.user.findUnique({
                where: { id: payment.purposeId },
                select: { supporterUntil: true },
              });
              const currentNow = clock();
              const supporterBase = Math.max(
                currentNow.getTime(),
                currentUser?.supporterUntil?.getTime() ?? 0,
              );
              const supporterUntil = new Date(
                supporterBase +
                  operationalPointsConfig.supporterDurationDays * DAY_MS,
              );
              const userUpdated = await tx.user.updateMany({
                where: {
                  id: payment.purposeId,
                  supporterUntil: currentUser?.supporterUntil ?? null,
                },
                data: {
                  points: { increment: subscriptionPoints },
                  supporterUntil,
                  freeAiRecsRemaining: {
                    increment: operationalPointsConfig.supporterFreeAiRecs,
                  },
                },
              });
              if (userUpdated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  currentUser
                    ? "Subscriber changed during completion"
                    : "Subscribed user not found",
                );
              }
            } else if (payment.type === "LOCAL_BOUNTY") {
              const bounty = await tx.localBounty.findUnique({
                where: { id: payment.purposeId },
                select: { totalBounty: true, creatorId: true },
              });
              if (!bounty) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Local bounty not found",
                );
              }

              const tax = floorToStroops(bounty.totalBounty * localBountyTax);
              const bountyUpdated = await tx.localBounty.updateMany({
                where: { id: payment.purposeId, paymentId: null },
                data: {
                  paymentId: input.paymentId,
                  bountyClaimed: { increment: tax },
                },
              });
              if (bountyUpdated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Local bounty already has a deposit",
                );
              }

              const creatorUpdated = await tx.user.updateMany({
                where: { id: bounty.creatorId },
                data: { points: { increment: minCreatorPoints * 3 } },
              });
              if (creatorUpdated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Local bounty creator not found",
                );
              }
            }

            return {
              transitioned: true as const,
              type: payment.type,
              purposeId: payment.purposeId,
              amount: payment.amount,
            };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async cancelU2A(
      paymentId: string,
    ): Promise<"cancelled" | "already_cancelled" | "completed" | "not_found"> {
      const updated = await prisma.payment.updateMany({
        where: { paymentId, status: "INITIALIZED" },
        data: { status: "CANCELLED" },
      });
      if (updated.count === 1) {
        return "cancelled";
      }

      const existing = await prisma.payment.findUnique({
        where: { paymentId },
        select: { status: true },
      });
      if (!existing) {
        return "not_found";
      }
      if (existing.status === "COMPLETED") {
        return "completed";
      }
      return "already_cancelled";
    },

    async insertA2U(input): Promise<void> {
      try {
        await prisma.payment.create({
          data: {
            paymentId: input.paymentId,
            amount: input.amount,
            type: input.type as PiTransactionType,
            purposeId: input.purposeId,
            status: "INITIALIZED",
          },
          select: { paymentId: true },
        });
      } catch (error) {
        if (isP2002Error(error)) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment already exists",
          );
        }
        throw error;
      }
    },

    async syncFromPi(payment, status, txid): Promise<void> {
      const select = { status: true, txId: true } as const;
      const existing = await prisma.payment.findUnique({
        where: { paymentId: payment.paymentId },
        select,
      });

      if (existing) {
        // Never downgrade a completed row; leave it entirely untouched.
        if (existing.status === "COMPLETED") {
          return;
        }
        await prisma.payment.updateMany({
          where: {
            paymentId: payment.paymentId,
            status: { not: "COMPLETED" },
          },
          data: {
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? existing.txId ?? payment.transaction?.txid ?? null,
          },
        });
        return;
      }

      try {
        await prisma.payment.create({
          data: {
            paymentId: payment.paymentId,
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? payment.transaction?.txid ?? null,
          },
          select: { paymentId: true },
        });
      } catch (error) {
        if (!isP2002Error(error)) {
          throw error;
        }
        // A concurrent writer inserted the row between findUnique and create.
        const raced = await prisma.payment.findUnique({
          where: { paymentId: payment.paymentId },
          select,
        });
        if (!raced || raced.status === "COMPLETED") {
          return;
        }
        await prisma.payment.updateMany({
          where: {
            paymentId: payment.paymentId,
            status: { not: "COMPLETED" },
          },
          data: {
            amount: payment.amount,
            type: payment.type as PiTransactionType,
            purposeId: payment.purposeId,
            status,
            txId: txid ?? raced.txId ?? payment.transaction?.txid ?? null,
          },
        });
      }
    },

    async markSubmitted(paymentId: string, txid: string): Promise<void> {
      const existing = await prisma.payment.findUnique({
        where: { paymentId },
        select: { status: true },
      });
      if (!existing) {
        throw new PaymentPortError("store", "not_found", "Payment not found");
      }
      if (existing.status === "INITIALIZED") {
        await prisma.payment.updateMany({
          where: { paymentId, status: "INITIALIZED" },
          data: { txId: txid },
        });
      }
    },

    async markCompleted(paymentId: string, txid: string): Promise<void> {
      const updated = await prisma.payment.updateMany({
        where: { paymentId },
        data: { status: "COMPLETED", txId: txid, updatedAt: clock() },
      });
      if (updated.count === 0) {
        throw new PaymentPortError("store", "not_found", "Payment not found");
      }
    },

    async getCompleted(paymentId: string): Promise<StoredPayment | null> {
      const row = await prisma.payment.findUnique({
        where: { paymentId },
        select: PAYMENT_SELECT,
      });
      if (!row || row.status !== "COMPLETED") {
        return null;
      }
      return toStoredPayment(row);
    },
  };

  const bounties: LocalBountyStorePort = {
    async getDepositState(
      localBountyId: string,
    ): Promise<LocalBountyDepositState | null> {
      const bounty = await prisma.localBounty.findUnique({
        where: { id: localBountyId },
        select: {
          id: true,
          totalBounty: true,
          paymentId: true,
          creatorId: true,
          endDate: true,
        },
      });
      return bounty ?? null;
    },

    async getForDeposit(
      localBountyId: string,
      paymentId: string,
    ): Promise<DepositBountyRecord | null> {
      const bounty = await prisma.localBounty.findUnique({
        where: { id: localBountyId },
        select: {
          id: true,
          title: true,
          totalBounty: true,
          centerLatitude: true,
          centerLongitude: true,
          radius: true,
          location: true,
          paymentId: true,
        },
      });
      if (!bounty || bounty.paymentId === null || bounty.paymentId !== paymentId) {
        return null;
      }
      return bounty;
    },

    async setLocation(localBountyId: string, location: string): Promise<void> {
      const updated = await prisma.localBounty.updateMany({
        where: { id: localBountyId },
        data: { location },
      });
      if (updated.count === 0) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Local bounty not found",
        );
      }
    },
  };

  return { payments, bounties };
}
