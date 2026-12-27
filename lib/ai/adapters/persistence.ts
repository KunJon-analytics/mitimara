import { isPlainRecord } from "@/lib/shared/guards";
import { isP2025Error } from "@/lib/shared/prisma-errors";

import {
  AiPortError,
  type AiStepPort,
  type TreeRecommendationCompleteResult,
  type TreeRecommendationCreateResult,
  type TreeRecommendationDebitKind,
  type TreeRecommendationEvent,
  type TreeRecommendationEvents,
  type TreeRecommendationFailResult,
  type TreeRecommendationRow,
  type TreeRecommendationStatus,
  type TreeRecommendationStore,
} from "../types";

type PrismaTransactionClientLike = Readonly<{
  user: Readonly<{
    update(args: unknown): Promise<unknown>;
    updateMany(args: unknown): Promise<unknown>;
  }>;
  treeRecommendation: Readonly<{
    create(args: unknown): Promise<unknown>;
    updateMany(args: unknown): Promise<unknown>;
    findUnique(args: unknown): Promise<unknown>;
  }>;
}>;

type PrismaTreeRecommendationStoreClientLike = Readonly<{
  treeRecommendation: Readonly<{
    findUnique(args: unknown): Promise<unknown>;
  }>;
  $transaction<T>(
    fn: (tx: PrismaTransactionClientLike) => Promise<T>,
  ): Promise<T>;
}>;

function isTreeRecommendationStatus(
  value: unknown,
): value is TreeRecommendationStatus {
  return value === "PENDING" || value === "COMPLETED" || value === "FAILED";
}

function parseTreeRecommendationRow(
  value: unknown,
): TreeRecommendationRow | null {
  if (!isPlainRecord(value)) return null;
  const { requestId, status, latitude, longitude, error } = value;
  if (
    typeof requestId !== "string" ||
    !isTreeRecommendationStatus(status) ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    (error !== null && typeof error !== "string")
  ) {
    return null;
  }
  return { requestId, status, latitude, longitude, error };
}

function assertNonEmptyRequestId(
  requestId: unknown,
): asserts requestId is string {
  if (typeof requestId !== "string" || requestId.trim().length === 0) {
    throw new AiPortError(
      "store",
      "rejected",
      "requestId must be a non-empty string",
    );
  }
}

export function createPrismaTreeRecommendationStore(
  prisma: PrismaTreeRecommendationStoreClientLike,
  options: Readonly<{ now?: () => Date }> = {},
): TreeRecommendationStore {
  const clock = options.now ?? (() => new Date());

  return {
    async getByRequestId(
      requestId: string,
    ): Promise<TreeRecommendationRow | null> {
      assertNonEmptyRequestId(requestId);
      const row = await prisma.treeRecommendation.findUnique({
        where: { requestId },
        select: {
          requestId: true,
          status: true,
          latitude: true,
          longitude: true,
          error: true,
        },
      });
      return parseTreeRecommendationRow(row);
    },

    async createPendingWithDebit(input): Promise<TreeRecommendationCreateResult> {
      assertNonEmptyRequestId(input.requestId);
      try {
        const debitKind = await prisma.$transaction<TreeRecommendationDebitKind>(
          async (tx) => {
            const now = clock();
            const freeUpdate = await tx.user.updateMany({
              where: {
                id: input.userId,
                supporterUntil: { gt: now },
                freeAiRecsRemaining: { gt: 0 },
              },
              data: { freeAiRecsRemaining: { decrement: 1 } },
            });

            let kind: TreeRecommendationDebitKind = "free_rec";
            if (!isPlainRecord(freeUpdate) || freeUpdate.count !== 1) {
              kind = "points";
              await tx.user.update({
                where: { id: input.userId, points: { gte: input.cost } },
                data: { points: { decrement: input.cost } },
              });
            }

            await tx.treeRecommendation.create({
              data: {
                userId: input.userId,
                requestId: input.requestId,
                status: "PENDING",
                latitude: input.latitude,
                longitude: input.longitude,
              },
            });
            return kind;
          },
        );
        return {
          outcome: "created",
          requestId: input.requestId,
          debitKind,
        };
      } catch (error) {
        if (isP2025Error(error)) {
          return { outcome: "insufficient_points" };
        }
        throw error;
      }
    },

    async complete(input): Promise<TreeRecommendationCompleteResult> {
      assertNonEmptyRequestId(input.requestId);
      return prisma.$transaction(async (tx) => {
        const updated = await tx.treeRecommendation.updateMany({
          where: { requestId: input.requestId, status: "PENDING" },
          data: {
            status: "COMPLETED",
            ...input.fields,
            imageUrl: input.imageUrl,
          },
        });
        if (!isPlainRecord(updated) || updated.count !== 1) {
          return { outcome: "not_pending" as const };
        }
        const row = await tx.treeRecommendation.findUnique({
          where: { requestId: input.requestId },
          select: { id: true },
        });
        if (!isPlainRecord(row) || typeof row.id !== "string") {
          return { outcome: "not_pending" as const };
        }
        return { outcome: "completed" as const, id: row.id };
      });
    },

    async failAndRefund(input): Promise<TreeRecommendationFailResult> {
      assertNonEmptyRequestId(input.requestId);
      return prisma.$transaction(async (tx) => {
        const updated = await tx.treeRecommendation.updateMany({
          where: { requestId: input.requestId, status: "PENDING" },
          data: { status: "FAILED", error: input.error },
        });
        if (!isPlainRecord(updated) || updated.count !== 1) {
          return { outcome: "not_pending" as const };
        }
        const row = await tx.treeRecommendation.findUnique({
          where: { requestId: input.requestId },
          select: { userId: true },
        });
        if (!isPlainRecord(row) || typeof row.userId !== "string") {
          return { outcome: "not_pending" as const };
        }
        if (input.refundKind === "free_rec") {
          await tx.user.update({
            where: { id: row.userId },
            data: { freeAiRecsRemaining: { increment: 1 } },
          });
          return { outcome: "failed" as const, refunded: 0 };
        }
        await tx.user.update({
          where: { id: row.userId },
          data: { points: { increment: input.refund } },
        });
        return { outcome: "failed" as const, refunded: input.refund };
      });
    },
  };
}

export function createInngestTreeRecommendationEvents(
  send: (event: TreeRecommendationEvent) => Promise<unknown>,
): TreeRecommendationEvents {
  return {
    async send(event: TreeRecommendationEvent): Promise<void> {
      await send({ id: event.id, name: event.name, data: event.data });
    },
  };
}

export function createInngestAiStepPort(step: AiStepPort): AiStepPort {
  return {
    run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return step.run(id, fn);
    },
  };
}
