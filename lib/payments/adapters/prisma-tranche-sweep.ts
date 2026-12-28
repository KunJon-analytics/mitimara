import type { PrismaClient } from "@/generated/prisma/client";
import { survivalEscrowConfig } from "@/config/rules";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
} from "@/lib/local-bounty/utils";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import { floorToStroops } from "../rules/u2a";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 100;

type SweepStage = "SURVIVAL_90D" | "SURVIVAL_365D";

const SWEEP_STAGES: readonly SweepStage[] = ["SURVIVAL_90D", "SURVIVAL_365D"];

export type SweepEmptyBountyTranchesOptions = Readonly<{
  treeRewardPotName: string;
  localBountyTax: number;
  now?: () => Date;
  batchSize?: number;
}>;

export type SweepEmptyBountyTranchesResult = Readonly<{
  swept90Count: number;
  swept365Count: number;
  totalSweptPi: number;
}>;

function unlockOffsetDays(stage: SweepStage): number {
  return stage === "SURVIVAL_90D"
    ? survivalEscrowConfig.day90UnlockOffsetDays
    : survivalEscrowConfig.day365UnlockOffsetDays;
}

async function sweepCandidate(
  prisma: PrismaClient,
  bountyId: string,
  stage: SweepStage,
  options: SweepEmptyBountyTranchesOptions,
  now: Date,
): Promise<number | null> {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            id: true,
            totalBounty: true,
            bountyClaimed: true,
            paymentId: true,
            mode: true,
            endDate: true,
            survival90SweptAt: true,
            survival365SweptAt: true,
          },
        });

        if (
          !bounty ||
          bounty.mode !== "SURVIVAL_ESCROW" ||
          bounty.paymentId === null
        ) {
          return null;
        }

        if (stage === "SURVIVAL_90D" && bounty.survival90SweptAt !== null) {
          return null;
        }
        if (
          stage === "SURVIVAL_365D" &&
          bounty.survival365SweptAt !== null
        ) {
          return null;
        }

        if (now.getTime() < getTrancheUnlockDate(bounty.endDate, stage).getTime()) {
          return null;
        }

        const activeRewards = await tx.bountyTrancheReward.count({
          where: {
            localBountyId: bountyId,
            stage,
            OR: [{ treesPlanted: { gt: 0 } }, { treesVerified: { gt: 0 } }],
          },
        });
        if (activeRewards > 0) {
          return null;
        }

        const trancheBudgetPi = getTrancheBudgetPi(
          bounty.totalBounty,
          options.localBountyTax,
          stage,
        );
        const remainingPi = floorToStroops(
          bounty.totalBounty - bounty.bountyClaimed,
        );
        const sweepAmount = Math.min(trancheBudgetPi, remainingPi);
        if (!Number.isFinite(sweepAmount) || sweepAmount < 0) {
          return null;
        }

        const updated =
          stage === "SURVIVAL_90D"
            ? await tx.localBounty.updateMany({
                where: {
                  id: bountyId,
                  mode: "SURVIVAL_ESCROW",
                  paymentId: { not: null },
                  survival90SweptAt: null,
                },
                data: {
                  survival90SweptAt: now,
                  bountyClaimed: { increment: sweepAmount },
                },
              })
            : await tx.localBounty.updateMany({
                where: {
                  id: bountyId,
                  mode: "SURVIVAL_ESCROW",
                  paymentId: { not: null },
                  survival365SweptAt: null,
                },
                data: {
                  survival365SweptAt: now,
                  bountyClaimed: { increment: sweepAmount },
                },
              });

        if (updated.count !== 1) {
          return null;
        }

        if (sweepAmount > 0) {
          const potUpdated = await tx.pot.updateMany({
            where: { name: options.treeRewardPotName },
            data: { balance: { increment: sweepAmount } },
          });
          if (potUpdated.count !== 1) {
            throw new Error(
              `Tree reward pot "${options.treeRewardPotName}" not found while sweeping ${stage} tranche`,
            );
          }
        }

        return sweepAmount;
      },
      { isolationLevel: "Serializable" },
    ),
  );
}

/**
 * Daily sweep for expired `SURVIVAL_ESCROW` survival tranches that have zero
 * active surviving-tree rewards. Swept Pi moves from the bounty's locked
 * escrow into the open Planter / Verifier Rewards Pot, and the bounty's
 * `bountyClaimed` ledger is incremented so the budget can never be double
 * counted. Strictly idempotent: repeat runs find no eligible rows.
 */
export async function sweepExpiredBountyTranches(
  prisma: PrismaClient,
  options: SweepEmptyBountyTranchesOptions,
): Promise<SweepEmptyBountyTranchesResult> {
  const clock = options.now ?? (() => new Date());
  const now = clock();
  const requestedBatch = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const batchSize =
    Number.isFinite(requestedBatch) && requestedBatch >= 1
      ? Math.floor(requestedBatch)
      : DEFAULT_BATCH_SIZE;

  let swept90Count = 0;
  let swept365Count = 0;
  let totalSweptPi = 0;

  for (const stage of SWEEP_STAGES) {
    const offsetMs = unlockOffsetDays(stage) * DAY_MS;
    // One day of margin absorbs DST/calendar differences; the exact unlock
    // instant is re-checked inside the Serializable transaction.
    const cutoff = new Date(now.getTime() - offsetMs + DAY_MS);
    let cursor: string | undefined;

    for (;;) {
      const candidates = await prisma.localBounty.findMany({
        where: {
          mode: "SURVIVAL_ESCROW",
          paymentId: { not: null },
          endDate: { lte: cutoff },
          ...(stage === "SURVIVAL_90D"
            ? { survival90SweptAt: null }
            : { survival365SweptAt: null }),
          trancheRewards: {
            none: {
              stage,
              OR: [{ treesPlanted: { gt: 0 } }, { treesVerified: { gt: 0 } }],
            },
          },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: "asc" },
        take: batchSize,
        select: { id: true },
      });

      if (candidates.length === 0) {
        break;
      }

      for (const candidate of candidates) {
        const sweptAmount = await sweepCandidate(
          prisma,
          candidate.id,
          stage,
          options,
          now,
        );
        if (sweptAmount === null) {
          continue;
        }
        if (stage === "SURVIVAL_90D") {
          swept90Count += 1;
        } else {
          swept365Count += 1;
        }
        totalSweptPi = floorToStroops(totalSweptPi + sweptAmount);
      }

      cursor = candidates[candidates.length - 1]?.id;
      if (candidates.length < batchSize || !cursor) {
        break;
      }
    }
  }

  return { swept90Count, swept365Count, totalSweptPi };
}
