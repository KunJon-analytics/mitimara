import type { PrismaClient } from "@/generated/prisma/client";
import {
  isP2002Error,
  withSerializableRetry,
} from "@/lib/shared/prisma-errors";

import type {
  AdRewardLedgerSnapshot,
  AdRewardStore,
  GrantRewardedAdInput,
  GrantRewardedAdResult,
} from "./types";
import { computeRewardedPointsDelta } from "./validation";

function parseMediatorGrantedAt(raw: string | null): Date | null {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return null;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function createPrismaAdRewardStore(
  prisma: PrismaClient,
): AdRewardStore {
  return {
    async findByAdId(adId: string): Promise<AdRewardLedgerSnapshot | null> {
      const row = await prisma.adRewardLedger.findUnique({
        where: { adId },
        select: { adId: true, userId: true, rewardType: true },
      });
      if (!row) return null;
      return {
        adId: row.adId,
        userId: row.userId,
        rewardType: row.rewardType,
      };
    },

    async countGrantedInWindow(
      userId: string,
      start: Date,
      end: Date,
    ): Promise<number> {
      return prisma.adRewardLedger.count({
        where: { userId, createdAt: { gte: start, lt: end } },
      });
    },

    async getUserPoints(userId: string): Promise<number | null> {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { points: true },
      });
      return user ? user.points : null;
    },

    async grantRewardedAdAtomic(
      input: GrantRewardedAdInput,
    ): Promise<GrantRewardedAdResult> {
      try {
        return await withSerializableRetry(() =>
          prisma.$transaction(async (tx): Promise<GrantRewardedAdResult> => {
            const existing = await tx.adRewardLedger.findUnique({
              where: { adId: input.adId },
              select: { id: true },
            });
            if (existing) {
              return { status: "replay" };
            }

            const usedToday = await tx.adRewardLedger.count({
              where: {
                userId: input.userId,
                createdAt: { gte: input.dayStart, lt: input.dayEnd },
              },
            });
            if (usedToday >= input.maxPerDay) {
              return { status: "daily_cap_reached" };
            }

            const user = await tx.user.findUnique({
              where: { id: input.userId },
              select: { points: true, freeAiRecsRemaining: true },
            });
            if (!user) {
              return { status: "user_not_found" };
            }

            let pointsCredited = 0;
            let freeAiRecsCredited = 0;

            if (input.rewardType === "OPERATIONAL_POINTS") {
              if (user.points >= input.pointsSoftCap) {
                return { status: "soft_cap_reached" };
              }
              pointsCredited = computeRewardedPointsDelta(
                user.points,
                input.pointsPerAd,
                input.pointsSoftCap,
              );
              if (pointsCredited <= 0) {
                return { status: "soft_cap_reached" };
              }
            } else {
              const perAd = Math.floor(input.freeAiRecsPerAd);
              if (!Number.isFinite(perAd) || perAd <= 0) {
                throw new Error("freeAiRecsPerAd must be greater than 0");
              }
              freeAiRecsCredited = perAd;
            }

            await tx.adRewardLedger.create({
              data: {
                adId: input.adId,
                userId: input.userId,
                rewardType: input.rewardType,
                pointsCredited,
                freeAiRecsCredited,
                mediatorAckStatus: input.mediatorAckStatus,
                mediatorGrantedAt: parseMediatorGrantedAt(
                  input.mediatorGrantedAt,
                ),
              },
            });

            const updated =
              input.rewardType === "OPERATIONAL_POINTS"
                ? await tx.user.update({
                    where: { id: input.userId },
                    data: { points: { increment: pointsCredited } },
                    select: { points: true, freeAiRecsRemaining: true },
                  })
                : await tx.user.update({
                    where: { id: input.userId },
                    data: {
                      freeAiRecsRemaining: {
                        increment: freeAiRecsCredited,
                      },
                    },
                    select: { points: true, freeAiRecsRemaining: true },
                  });

            return {
              status: "granted",
              pointsCredited,
              freeAiRecsCredited,
              newPoints: updated.points,
              newFreeAiRecsRemaining: updated.freeAiRecsRemaining,
              remainingToday: Math.max(
                0,
                input.maxPerDay - (usedToday + 1),
              ),
            };
          }, { isolationLevel: "Serializable" }),
        );
      } catch (error) {
        if (isP2002Error(error)) {
          return { status: "replay" };
        }
        throw error;
      }
    },
  };
}
