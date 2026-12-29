import { isPlainRecord } from "@/lib/shared/guards";
import {
  isP2002Error,
  isP2025Error,
  withSerializableRetry,
} from "@/lib/shared/prisma-errors";

import { MAX_PENDING_TREE_RECOMMENDATIONS } from "../rules";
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
    count(args: unknown): Promise<unknown>;
  }>;
}>;

type PrismaTreeRecommendationStoreClientLike = Readonly<{
  treeRecommendation: Readonly<{
    findUnique(args: unknown): Promise<unknown>;
    findMany(args: unknown): Promise<unknown>;
  }>;
  $transaction<T>(
    fn: (tx: PrismaTransactionClientLike) => Promise<T>,
    options?: { isolationLevel?: "Serializable" },
  ): Promise<T>;
}>;

function isTreeRecommendationStatus(
  value: unknown,
): value is TreeRecommendationStatus {
  return value === "PENDING" || value === "COMPLETED" || value === "FAILED";
}

function toPrismaDebitKind(
  kind: TreeRecommendationDebitKind,
): "FREE_CREDIT" | "POINTS" {
  return kind === "free_rec" ? "FREE_CREDIT" : "POINTS";
}

function fromPrismaDebitKind(
  value: unknown,
): TreeRecommendationDebitKind | null {
  if (value === "FREE_CREDIT") return "free_rec";
  if (value === "POINTS") return "points";
  return null;
}

function classifyExistingRecommendation(
  value: unknown,
  input: Readonly<{ userId: string; requestId: string }>,
): TreeRecommendationCreateResult | null {
  if (!isPlainRecord(value)) return null;
  const { userId, status, debitKind } = value;
  if (
    typeof userId !== "string" ||
    !isTreeRecommendationStatus(status)
  ) {
    return null;
  }
  if (userId !== input.userId) {
    return { outcome: "conflict" };
  }
  if (status === "FAILED") {
    return { outcome: "existing_failed", requestId: input.requestId };
  }
  return {
    outcome: "existing",
    requestId: input.requestId,
    status,
    debitKind: fromPrismaDebitKind(debitKind),
  };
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
      const requestId = input.requestId;
      try {
        return await withSerializableRetry(() =>
          prisma.$transaction(
            async (tx): Promise<TreeRecommendationCreateResult> => {
              const existing = await tx.treeRecommendation.findUnique({
                where: { requestId },
                select: {
                  requestId: true,
                  userId: true,
                  status: true,
                  debitKind: true,
                },
              });
              const classified = classifyExistingRecommendation(existing, {
                userId: input.userId,
                requestId,
              });
              if (classified !== null) return classified;

              const maxPending =
                input.maxPending ?? MAX_PENDING_TREE_RECOMMENDATIONS;
              const pendingCount = await tx.treeRecommendation.count({
                where: { userId: input.userId, status: "PENDING" },
              });
              if (
                typeof pendingCount === "number" &&
                pendingCount >= maxPending
              ) {
                return { outcome: "too_many_pending" };
              }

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
                  requestId,
                  status: "PENDING",
                  latitude: input.latitude,
                  longitude: input.longitude,
                  debitKind: toPrismaDebitKind(kind),
                  pointsDebited: kind === "free_rec" ? 0 : input.cost,
                },
              });
              return { outcome: "created", requestId, debitKind: kind };
            },
            { isolationLevel: "Serializable" },
          ),
        );
      } catch (error) {
        if (isP2025Error(error)) {
          return { outcome: "insufficient_points" };
        }
        if (isP2002Error(error)) {
          const existing = await prisma.treeRecommendation.findUnique({
            where: { requestId },
            select: {
              requestId: true,
              userId: true,
              status: true,
              debitKind: true,
            },
          });
          const classified = classifyExistingRecommendation(existing, {
            userId: input.userId,
            requestId,
          });
          if (classified !== null) return classified;
          throw error;
        }
        throw error;
      }
    },

    async complete(input): Promise<TreeRecommendationCompleteResult> {
      assertNonEmptyRequestId(input.requestId);
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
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
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async failAndRefund(input): Promise<TreeRecommendationFailResult> {
      assertNonEmptyRequestId(input.requestId);
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<TreeRecommendationFailResult> => {
            const updated = await tx.treeRecommendation.updateMany({
              where: { requestId: input.requestId, status: "PENDING" },
              data: { status: "FAILED", error: input.error },
            });
            if (!isPlainRecord(updated) || updated.count !== 1) {
              return { outcome: "not_pending" as const };
            }
            const row = await tx.treeRecommendation.findUnique({
              where: { requestId: input.requestId },
              select: {
                userId: true,
                debitKind: true,
                pointsDebited: true,
              },
            });
            if (!isPlainRecord(row) || typeof row.userId !== "string") {
              return { outcome: "not_pending" as const };
            }
            const persistedKind = fromPrismaDebitKind(row.debitKind);
            const effectiveKind =
              persistedKind ?? input.refundKind ?? "points";
            if (effectiveKind === "free_rec") {
              await tx.user.update({
                where: { id: row.userId },
                data: { freeAiRecsRemaining: { increment: 1 } },
              });
              return { outcome: "failed" as const, refunded: 0 };
            }
            const refundAmount =
              typeof row.pointsDebited === "number" &&
              Number.isFinite(row.pointsDebited) &&
              row.pointsDebited >= 0
                ? row.pointsDebited
                : input.refund;
            if (refundAmount > 0) {
              await tx.user.update({
                where: { id: row.userId },
                data: { points: { increment: refundAmount } },
              });
            }
            return { outcome: "failed" as const, refunded: refundAmount };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async listStalePendingRequestIds(
      olderThan: Date,
      limit = 50,
    ): Promise<readonly string[]> {
      const rows = await prisma.treeRecommendation.findMany({
        where: { status: "PENDING", recommendedAt: { lt: olderThan } },
        orderBy: { recommendedAt: "asc" },
        take: limit,
        select: { requestId: true },
      });
      if (!Array.isArray(rows)) return [];
      const requestIds: string[] = [];
      for (const row of rows) {
        if (!isPlainRecord(row)) continue;
        const requestId = row.requestId;
        if (typeof requestId === "string" && requestId.trim().length > 0) {
          requestIds.push(requestId);
        }
      }
      return requestIds;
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
