import { getResolution, isValidCell } from "h3-js";

import type { PrismaClient } from "@/generated/prisma/client";
import type { PiTransactionType } from "@/generated/prisma/enums";
import { operationalPointsConfig } from "@/config/rules";
import {
  computeTreeAdoptionSplit,
  determineRemainingSurvivalStages,
  isTreeAdoptable,
} from "@/lib/adoptions/rules";
import {
  isP2002Error,
  withSerializableRetry,
} from "@/lib/shared/prisma-errors";

import {
  AMOUNT_TOLERANCE,
  floorToStroops,
  withinStroopTolerance,
} from "../rules";
import { U2A_PAYMENT_TYPES } from "../types";
import {
  PaymentPortError,
  type AdoptionBonusClaimDecision,
  type AdoptionStorePort,
  type CompleteU2AResult,
  type DepositBountyRecord,
  type HexAdoptionDepositState,
  type LocalBountyDepositState,
  type LocalBountyStorePort,
  type PaymentStores,
  type PiPaymentStorePort,
  type ReserveU2AResult,
  type StaleInitializedU2APayment,
  type StoredPayment,
  type TreeAdoptionDepositState,
  type U2APaymentType,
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
): Pick<PaymentStores, "payments" | "bounties" | "adoptions"> {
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

    async findStaleInitializedU2A(input): Promise<StaleInitializedU2APayment[]> {
      const rows = await prisma.payment.findMany({
        where: {
          status: "INITIALIZED",
          type: { in: [...U2A_PAYMENT_TYPES] },
          createdAt: { lte: input.olderThan },
        },
        orderBy: { createdAt: "asc" },
        take: input.limit,
        select: {
          paymentId: true,
          type: true,
          purposeId: true,
          createdAt: true,
        },
      });
      return rows.map((row) => ({
        paymentId: row.paymentId,
        type: row.type as U2APaymentType,
        purposeId: row.purposeId,
        createdAt: row.createdAt,
      }));
    },

    async reserveU2A(input): Promise<ReserveU2AResult> {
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

      if (input.type === "ADOPT_TREE" || input.type === "ADOPT_HEX") {
        try {
          return await withSerializableRetry(() =>
            prisma.$transaction(
              async (tx): Promise<ReserveU2AResult> => {
                const existing = await tx.payment.findUnique({
                  where: { paymentId: input.paymentId },
                  select: PAYMENT_SELECT,
                });
                if (existing) {
                  return classify(existing);
                }

                if (input.type === "ADOPT_TREE") {
                  const adoption = await tx.treeAdoption.findUnique({
                    where: { id: input.purposeId },
                    select: {
                      id: true,
                      status: true,
                      paymentId: true,
                      adopterUserId: true,
                      amountPi: true,
                      tree: {
                        select: {
                          id: true,
                          planterId: true,
                          status: true,
                          isAuthentic: true,
                          archivedAt: true,
                          milestones: {
                            select: { stage: true, status: true },
                          },
                        },
                      },
                    },
                  });
                  if (
                    !adoption ||
                    adoption.id !== input.purposeId ||
                    adoption.status !== "PENDING" ||
                    adoption.paymentId !== null ||
                    !input.callerId ||
                    adoption.adopterUserId !== input.callerId ||
                    !withinStroopTolerance(
                      input.amount,
                      adoption.amountPi,
                      AMOUNT_TOLERANCE,
                    )
                  ) {
                    return "conflict";
                  }
                  if (
                    !adoption.tree ||
                    adoption.tree.planterId === input.callerId ||
                    !isTreeAdoptable(adoption.tree)
                  ) {
                    return "conflict";
                  }
                } else {
                  const adoption = await tx.hexAdoption.findUnique({
                    where: { id: input.purposeId },
                    select: {
                      id: true,
                      status: true,
                      paymentId: true,
                      adopterUserId: true,
                      amountPi: true,
                    },
                  });
                  if (
                    !adoption ||
                    adoption.id !== input.purposeId ||
                    adoption.status !== "PENDING" ||
                    adoption.paymentId !== null ||
                    !input.callerId ||
                    adoption.adopterUserId !== input.callerId ||
                    !withinStroopTolerance(
                      input.amount,
                      adoption.amountPi,
                      AMOUNT_TOLERANCE,
                    )
                  ) {
                    return "conflict";
                  }
                }

                const activeForPurpose = await tx.payment.findFirst({
                  where: {
                    type: input.type,
                    purposeId: input.purposeId,
                    status: { not: "CANCELLED" },
                    paymentId: { not: input.paymentId },
                  },
                  select: { paymentId: true },
                });
                if (activeForPurpose) {
                  return "conflict";
                }

                await tx.payment.create({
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
              },
              { isolationLevel: "Serializable" },
            ),
          );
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
      }

      if (input.type !== "LOCAL_BOUNTY") {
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
      }

      try {
        return await withSerializableRetry(() =>
          prisma.$transaction(
            async (tx): Promise<ReserveU2AResult> => {
              const existing = await tx.payment.findUnique({
                where: { paymentId: input.paymentId },
                select: PAYMENT_SELECT,
              });
              if (existing) {
                return classify(existing);
              }

              const bounty = await tx.localBounty.findUnique({
                where: { id: input.purposeId },
                select: {
                  creatorId: true,
                  paymentId: true,
                  totalBounty: true,
                  endDate: true,
                },
              });
              if (!bounty) {
                return "bounty_not_found";
              }

              if (
                !input.callerId ||
                bounty.creatorId !== input.callerId
              ) {
                return "bounty_forbidden";
              }

              if (bounty.paymentId !== null) {
                return "bounty_already_deposited";
              }

              if (
                !withinStroopTolerance(
                  input.amount,
                  bounty.totalBounty,
                  AMOUNT_TOLERANCE,
                )
              ) {
                return "bounty_amount_mismatch";
              }

              if (
                bounty.endDate.getTime() <= (input.now ?? clock()).getTime()
              ) {
                return "bounty_expired";
              }

              const activePayment = await tx.payment.findFirst({
                where: {
                  type: "LOCAL_BOUNTY",
                  purposeId: input.purposeId,
                  status: { not: "CANCELLED" },
                  paymentId: { not: input.paymentId },
                },
                select: { paymentId: true },
              });
              if (activePayment) {
                return "active_payment_exists";
              }

              await tx.payment.create({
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
            },
            { isolationLevel: "Serializable" },
          ),
        );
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
            } else if (payment.type === "ADOPT_TREE") {
              const adoption = await tx.treeAdoption.findUnique({
                where: { id: payment.purposeId },
                select: {
                  id: true,
                  status: true,
                  paymentId: true,
                  adopterUserId: true,
                  treeId: true,
                  amountPi: true,
                  tree: {
                    select: {
                      id: true,
                      planterId: true,
                      status: true,
                      isAuthentic: true,
                      archivedAt: true,
                      milestones: {
                        select: { stage: true, status: true },
                      },
                    },
                  },
                },
              });
              if (!adoption) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Tree adoption not found",
                );
              }
              if (adoption.status !== "PENDING" || adoption.paymentId !== null) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Tree adoption is not pending payment",
                );
              }
              if (!adoption.tree) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Tree not found",
                );
              }
              if (adoption.tree.planterId === adoption.adopterUserId) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Self-adoption is not allowed",
                );
              }
              if (
                !withinStroopTolerance(
                  payment.amount,
                  adoption.amountPi,
                  AMOUNT_TOLERANCE,
                )
              ) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Payment amount does not match the tree adoption",
                );
              }
              // Re-check full adoptable status at completion time: the Tree may
              // have been flagged, archived, or de-authenticated between
              // approval and on-chain completion. Route 100% of the already
              // paid Pi to open Revenue Pots with zero survival rewards instead
              // of stranding the payment or attaching rewards to a bad tree.
              const adoptable = isTreeAdoptable({
                id: adoption.tree.id,
                planterId: adoption.tree.planterId,
                status: adoption.tree.status,
                isAuthentic: adoption.tree.isAuthentic,
                archivedAt: adoption.tree.archivedAt,
                milestones: adoption.tree.milestones,
              });

              const remainingStages = adoptable
                ? determineRemainingSurvivalStages(
                    adoption.tree.milestones,
                    adoption.tree.status,
                  )
                : [];
              const split = computeTreeAdoptionSplit(
                payment.amount,
                remainingStages,
              );
              const activatedAt = clock();
              const adoptionUpdated = await tx.treeAdoption.updateMany({
                where: {
                  id: adoption.id,
                  status: "PENDING",
                  paymentId: null,
                },
                data: {
                  status: "ACTIVE",
                  paymentId: input.paymentId,
                  potSharePi: split.potSharePi,
                  escrowSharePi: split.escrowSharePi,
                  activatedAt,
                },
              });
              if (adoptionUpdated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Tree adoption changed during completion",
                );
              }

              if (split.stageAmounts.length > 0) {
                await tx.adoptionSurvivalReward.createMany({
                  data: split.stageAmounts.map((stageAmount) => ({
                    adoptionId: adoption.id,
                    treeId: adoption.treeId,
                    planterUserId: adoption.tree!.planterId,
                    stage: stageAmount.stage,
                    amountPi: stageAmount.amountPi,
                    status: "LOCKED" as const,
                    createdAt: activatedAt,
                  })),
                  skipDuplicates: true,
                });
              }
            } else if (payment.type === "ADOPT_HEX") {
              const adoption = await tx.hexAdoption.findUnique({
                where: { id: payment.purposeId },
                select: {
                  id: true,
                  status: true,
                  paymentId: true,
                  amountPi: true,
                  h3Res8: true,
                },
              });
              if (!adoption) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Hex adoption not found",
                );
              }
              if (adoption.status !== "PENDING" || adoption.paymentId !== null) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Hex adoption is not pending payment",
                );
              }
              if (
                !withinStroopTolerance(
                  payment.amount,
                  adoption.amountPi,
                  AMOUNT_TOLERANCE,
                )
              ) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Payment amount does not match the hex adoption",
                );
              }
              if (
                !isValidCell(adoption.h3Res8) ||
                getResolution(adoption.h3Res8) !== 8
              ) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Invalid H3 resolution 8 cell",
                );
              }
              const activatedAt = clock();
              const adoptionUpdated = await tx.hexAdoption.updateMany({
                where: {
                  id: adoption.id,
                  status: "PENDING",
                  paymentId: null,
                },
                data: {
                  status: "ACTIVE",
                  paymentId: input.paymentId,
                  badgeActive: true,
                  activatedAt,
                },
              });
              if (adoptionUpdated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Hex adoption changed during completion",
                );
              }
            } else if (payment.type === "LOCAL_BOUNTY") {
              const bounty = await tx.localBounty.findUnique({
                where: { id: payment.purposeId },
                select: {
                  totalBounty: true,
                  creatorId: true,
                  paymentId: true,
                  taxRateApplied: true,
                },
              });
              if (!bounty) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Local bounty not found",
                );
              }

              if (bounty.paymentId !== null) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Local bounty already has a deposit",
                );
              }

              if (
                !withinStroopTolerance(
                  payment.amount,
                  bounty.totalBounty,
                  AMOUNT_TOLERANCE,
                )
              ) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Payment amount does not match the local bounty total",
                );
              }

              const taxRate = bounty.taxRateApplied ?? localBountyTax;
              const tax = floorToStroops(bounty.totalBounty * taxRate);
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
                data: { points: { increment: minCreatorPoints } },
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
        const cancelled = await prisma.payment.findUnique({
          where: { paymentId },
          select: { type: true, purposeId: true },
        });
        if (
          cancelled &&
          (cancelled.type === "ADOPT_TREE" ||
            cancelled.type === "ADOPT_HEX")
        ) {
          await cancelPendingAdoption(prisma, cancelled.type, cancelled.purposeId);
        }
        return "cancelled";
      }

      const existing = await prisma.payment.findUnique({
        where: { paymentId },
        select: { status: true, type: true, purposeId: true },
      });
      if (!existing) {
        return "not_found";
      }
      if (existing.status === "COMPLETED") {
        return "completed";
      }
      if (existing.type === "ADOPT_TREE" || existing.type === "ADOPT_HEX") {
        await cancelPendingAdoption(prisma, existing.type, existing.purposeId);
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
          creatorId: true,
          endDate: true,
          taxRateApplied: true,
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

  const adoptions: AdoptionStorePort = {
    async getTreeAdoption(
      adoptionId: string,
    ): Promise<TreeAdoptionDepositState | null> {
      const row = await prisma.treeAdoption.findUnique({
        where: { id: adoptionId },
        select: {
          id: true,
          adopterUserId: true,
          treeId: true,
          amountPi: true,
          status: true,
          paymentId: true,
          tree: {
            select: {
              id: true,
              planterId: true,
              status: true,
              isAuthentic: true,
              archivedAt: true,
              milestones: { select: { stage: true, status: true } },
            },
          },
        },
      });
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        adopterUserId: row.adopterUserId,
        treeId: row.treeId,
        amountPi: row.amountPi,
        status: row.status,
        paymentId: row.paymentId,
        tree: row.tree
          ? {
              id: row.tree.id,
              planterId: row.tree.planterId,
              status: row.tree.status,
              isAuthentic: row.tree.isAuthentic,
              archivedAt: row.tree.archivedAt,
              milestones: row.tree.milestones,
            }
          : null,
      };
    },

    async getHexAdoption(
      adoptionId: string,
    ): Promise<HexAdoptionDepositState | null> {
      const row = await prisma.hexAdoption.findUnique({
        where: { id: adoptionId },
        select: {
          id: true,
          adopterUserId: true,
          h3Res8: true,
          amountPi: true,
          status: true,
          paymentId: true,
        },
      });
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        adopterUserId: row.adopterUserId,
        h3Res8: row.h3Res8,
        amountPi: row.amountPi,
        status: row.status,
        paymentId: row.paymentId,
      };
    },

    async claimAdoptionBonus(
      rewardId: string,
      callerId: string,
      now: Date,
    ): Promise<AdoptionBonusClaimDecision> {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<AdoptionBonusClaimDecision> => {
            const reward = await tx.adoptionSurvivalReward.findUnique({
              where: { id: rewardId },
              select: {
                id: true,
                planterUserId: true,
                status: true,
                amountPi: true,
                planter: { select: { uid: true } },
              },
            });
            if (!reward) {
              return {
                action: "reject",
                code: "not_found",
                status: 404,
                message: "Reward not found",
              };
            }
            if (reward.planterUserId !== callerId) {
              return {
                action: "reject",
                code: "forbidden",
                status: 403,
                message: "You can only claim your own reward",
              };
            }
            if (reward.status === "CLAIMED") {
              return {
                action: "reject",
                code: "not_claimable",
                status: 409,
                message: "Reward has already been claimed",
              };
            }
            if (reward.status !== "CLAIMABLE") {
              return {
                action: "reject",
                code: "not_claimable",
                status: 409,
                message: "Reward is not claimable",
              };
            }
            const amount = floorToStroops(reward.amountPi);
            if (!Number.isFinite(amount) || amount <= 0) {
              return {
                action: "reject",
                code: "no_reward",
                status: 409,
                message: "Claimable reward amount is zero",
              };
            }
            const updated = await tx.adoptionSurvivalReward.updateMany({
              where: {
                id: rewardId,
                planterUserId: callerId,
                status: "CLAIMABLE",
              },
              data: { status: "CLAIMED", claimedAt: now },
            });
            if (updated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Reward claim conflict",
              );
            }
            return {
              action: "claim",
              amount,
              uid: reward.planter.uid,
            };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async rollbackAdoptionBonusClaim(input) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<{ rolledBack: boolean }> => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "ADOPTION_BONUS",
                purposeId: input.rewardId,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return { rolledBack: false };
            }
            const reward = await tx.adoptionSurvivalReward.findUnique({
              where: { id: input.rewardId },
              select: {
                id: true,
                planterUserId: true,
                status: true,
                amountPi: true,
              },
            });
            if (
              !reward ||
              reward.status !== "CLAIMED" ||
              reward.planterUserId !== input.callerId ||
              !withinStroopTolerance(
                reward.amountPi,
                input.amount,
                AMOUNT_TOLERANCE,
              )
            ) {
              return { rolledBack: false };
            }
            const reverted = await tx.adoptionSurvivalReward.updateMany({
              where: {
                id: input.rewardId,
                planterUserId: input.callerId,
                status: "CLAIMED",
              },
              data: { status: "CLAIMABLE", claimedAt: null },
            });
            return { rolledBack: reverted.count === 1 };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async restoreAdoptionBonusClaim(rewardId: string) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<{ restored: boolean }> => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "ADOPTION_BONUS",
                purposeId: rewardId,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return { restored: false };
            }
            const reward = await tx.adoptionSurvivalReward.findUnique({
              where: { id: rewardId },
              select: { id: true, status: true },
            });
            if (!reward || reward.status !== "CLAIMED") {
              return { restored: false };
            }
            const reverted = await tx.adoptionSurvivalReward.updateMany({
              where: {
                id: rewardId,
                status: "CLAIMED",
              },
              data: { status: "CLAIMABLE", claimedAt: null },
            });
            return { restored: reverted.count === 1 };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };

  return { payments, bounties, adoptions };
}

export type ReconcileStuckAdoptionBonusesOptions = Readonly<{
  graceMinutes: number;
  limit?: number;
  now?: () => Date;
}>;

export type ReconcileStuckAdoptionBonusesResult = Readonly<{
  restoredCount: number;
  skippedCount: number;
}>;

/**
 * Restores AdoptionSurvivalReward rows left `CLAIMED` after their outbound
 * `ADOPTION_BONUS` payment was cancelled, permanently failed, or never created.
 * A reward only becomes claimable again after the grace period has elapsed and
 * no non-CANCELLED `ADOPTION_BONUS` payment exists for it, so the planter can
 * safely re-claim without double-paying.
 */
export async function reconcileStuckAdoptionBonuses(
  prisma: PrismaClient,
  options: ReconcileStuckAdoptionBonusesOptions,
): Promise<ReconcileStuckAdoptionBonusesResult> {
  const clock = options.now ?? (() => new Date());
  const now = clock();
  const graceMinutes =
    Number.isFinite(options.graceMinutes) && options.graceMinutes > 0
      ? options.graceMinutes
      : 0;
  const cutoff = new Date(now.getTime() - graceMinutes * 60_000);
  const requestedLimit = options.limit ?? 100;
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit >= 1
      ? Math.floor(requestedLimit)
      : 100;

  const candidates = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT r."id" AS "id"
    FROM "AdoptionSurvivalReward" r
    WHERE r."status" = 'CLAIMED'
      AND r."claimedAt" IS NOT NULL
      AND r."claimedAt" <= ${cutoff}
      AND NOT EXISTS (
        SELECT 1 FROM "Payment" p
        WHERE p."type" = 'ADOPTION_BONUS'
          AND p."purposeId" = r."id"
          AND p."status" <> 'CANCELLED'
      )
    ORDER BY r."claimedAt" ASC, r."id" ASC
    LIMIT ${limit}
  `;

  let restoredCount = 0;
  let skippedCount = 0;

  for (const candidate of candidates) {
    try {
      const restored = await withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<boolean> => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "ADOPTION_BONUS",
                purposeId: candidate.id,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return false;
            }
            const reward = await tx.adoptionSurvivalReward.findUnique({
              where: { id: candidate.id },
              select: { id: true, status: true, claimedAt: true },
            });
            if (
              !reward ||
              reward.status !== "CLAIMED" ||
              reward.claimedAt === null ||
              reward.claimedAt.getTime() > cutoff.getTime()
            ) {
              return false;
            }
            const reverted = await tx.adoptionSurvivalReward.updateMany({
              where: {
                id: candidate.id,
                status: "CLAIMED",
                claimedAt: { lte: cutoff },
              },
              data: { status: "CLAIMABLE", claimedAt: null },
            });
            return reverted.count === 1;
          },
          { isolationLevel: "Serializable" },
        ),
      );
      if (restored) {
        restoredCount += 1;
      } else {
        skippedCount += 1;
      }
    } catch (error) {
      skippedCount += 1;
      console.error(
        "[payments] adoption bonus reconcile row failed",
        { rewardId: candidate.id },
        error,
      );
    }
  }

  return { restoredCount, skippedCount };
}

async function cancelPendingAdoption(
  prisma: PrismaClient,
  type: "ADOPT_TREE" | "ADOPT_HEX",
  purposeId: string,
): Promise<void> {
  await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx): Promise<void> => {
        const activePayment = await tx.payment.findFirst({
          where: {
            type,
            purposeId,
            status: { not: "CANCELLED" },
          },
          select: { paymentId: true },
        });
        if (activePayment) {
          return;
        }
        if (type === "ADOPT_TREE") {
          await tx.treeAdoption.updateMany({
            where: { id: purposeId, status: "PENDING", paymentId: null },
            data: { status: "CANCELLED" },
          });
          return;
        }
        await tx.hexAdoption.updateMany({
          where: { id: purposeId, status: "PENDING", paymentId: null },
          data: { status: "CANCELLED" },
        });
      },
      { isolationLevel: "Serializable" },
    ),
  );
}
