import type { Prisma } from "@/generated/prisma/client";
import type {
  LocalBountyMode,
  MilestoneStage,
} from "@/generated/prisma/enums";

import {
  getAdditionalReversalStages,
  planReportResolutionTrust,
} from "../../rules";
import type {
  AdditionalTrancheReversalSnapshot,
  TreeFailure,
} from "../../types";
import {
  applyEpochShareRevocations,
  failure,
  type BountyTrancheRewardSnapshot,
} from "../shared";
import { applyUserTrustUpdates } from "../milestone-settlement";

export type SettledTargetMilestone = Readonly<{
  id: string;
  status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  stage: MilestoneStage;
}>;

export async function loadSettledTargetMilestone(
  tx: Prisma.TransactionClient,
  treeId: string,
  milestoneId: string | null,
): Promise<SettledTargetMilestone | null> {
  const target =
    milestoneId !== null
      ? await tx.treeMilestone.findFirst({
          where: { id: milestoneId, treeId },
          select: { id: true, status: true, stage: true },
        })
      : await tx.treeMilestone.findFirst({
          where: {
            treeId,
            status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
          },
          orderBy: [{ verifiedAt: "desc" }, { createdAt: "desc" }],
          select: { id: true, status: true, stage: true },
        });
  if (!target) {
    return null;
  }
  if (
    target.status !== "VERIFIED_AUTHENTIC" &&
    target.status !== "VERIFIED_FAKE"
  ) {
    return null;
  }
  return {
    id: target.id,
    status: target.status,
    stage: target.stage,
  };
}

export async function loadAdditionalTrancheReversals(
  tx: Prisma.TransactionClient,
  input: {
    treeId: string;
    planterId: string;
    localBountyId: string | null;
    bountyMode: LocalBountyMode | null;
    targetWasAuthentic: boolean;
    resolution: "AGREED" | "DECLINED";
    reportMilestoneId: string | null;
    targetStage: MilestoneStage | null;
  },
): Promise<AdditionalTrancheReversalSnapshot[]> {
  if (
    input.resolution !== "AGREED" ||
    !input.targetWasAuthentic ||
    input.localBountyId === null ||
    input.bountyMode !== "SURVIVAL_ESCROW" ||
    input.targetStage === null
  ) {
    return [];
  }
  const stages = getAdditionalReversalStages(
    input.reportMilestoneId,
    input.targetStage,
  );
  if (stages.length === 0) {
    return [];
  }
  const milestones = await tx.treeMilestone.findMany({
    where: {
      treeId: input.treeId,
      status: "VERIFIED_AUTHENTIC",
      stage: { in: stages },
    },
    select: {
      id: true,
      stage: true,
      verifications: {
        select: {
          verifierId: true,
          treeIsAuthentic: true,
        },
      },
    },
  });
  if (milestones.length === 0) {
    return [];
  }
  const matchedStages = [...new Set(milestones.map((m) => m.stage))];
  const rewardRows = await tx.bountyTrancheReward.findMany({
    where: {
      localBountyId: input.localBountyId,
      stage: { in: matchedStages },
    },
    select: {
      stage: true,
      userId: true,
      isClaimed: true,
      treesPlanted: true,
      treesVerified: true,
    },
  });
  const rewardsByStage = new Map<
    MilestoneStage,
    Map<string, BountyTrancheRewardSnapshot>
  >();
  for (const row of rewardRows) {
    let stageMap = rewardsByStage.get(row.stage);
    if (!stageMap) {
      stageMap = new Map();
      rewardsByStage.set(row.stage, stageMap);
    }
    stageMap.set(row.userId, {
      isClaimed: row.isClaimed,
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
  }
  const entries: AdditionalTrancheReversalSnapshot[] = [];
  for (const milestone of milestones) {
    const tranches =
      rewardsByStage.get(milestone.stage) ??
      new Map<string, BountyTrancheRewardSnapshot>();
    const planterTranche = tranches.get(input.planterId) ?? null;
    entries.push({
      stage: milestone.stage,
      planterTrancheReward: planterTranche
        ? {
            isClaimed: planterTranche.isClaimed,
            treesPlanted: planterTranche.treesPlanted,
          }
        : null,
      verifications: milestone.verifications.map((verification) => {
        const tranche = tranches.get(verification.verifierId) ?? null;
        return {
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          trancheReward: tranche
            ? {
                isClaimed: tranche.isClaimed,
                treesVerified: tranche.treesVerified,
              }
            : null,
        };
      }),
    });
  }
  return entries;
}

export async function applyReportResolutionTrustAdjustments(
  tx: Prisma.TransactionClient,
  input: {
    treeId: string;
    treePlanterId: string;
    treeLocalBountyId: string | null;
    reporterId: string;
    resolution: "AGREED" | "DECLINED";
    milestoneId: string | null;
    targetMilestone: SettledTargetMilestone | null;
  },
  now: Date,
): Promise<void> {
  const settledTarget = input.targetMilestone;

  let milestoneVerifications: Array<{
    verifierId: string;
    treeIsAuthentic: boolean;
  }> = [];
  if (input.resolution === "AGREED" && settledTarget) {
    milestoneVerifications = await tx.milestoneVerification.findMany({
      where: { milestoneId: settledTarget.id },
      select: { verifierId: true, treeIsAuthentic: true },
    });
  }

  const plan = planReportResolutionTrust({
    resolution: input.resolution,
    reporterId: input.reporterId,
    milestone: settledTarget,
    verifications: milestoneVerifications,
  });

  if (plan.milestoneFlip && settledTarget) {
    const flipped = await tx.treeMilestone.updateMany({
      where: { id: settledTarget.id, status: settledTarget.status },
      data: { status: plan.milestoneFlip.nextStatus, updatedAt: now },
    });
    if (flipped.count !== 1) {
      throw new Error("Milestone status changed during report resolution");
    }
    if (plan.milestoneFlip.nextStatus === "VERIFIED_FAKE") {
      await applyEpochShareRevocations(tx, settledTarget.id, now, {
        planterId: input.treePlanterId,
        stage: settledTarget.stage,
        treeLocalBountyId: input.treeLocalBountyId,
      });
      const downstreamStages: readonly MilestoneStage[] =
        settledTarget.stage === "PLANTING"
          ? ["SURVIVAL_90D", "SURVIVAL_365D"]
          : settledTarget.stage === "SURVIVAL_90D"
            ? ["SURVIVAL_365D"]
            : [];
      if (downstreamStages.length > 0) {
        const downstreamMilestones = await tx.treeMilestone.findMany({
          where: {
            treeId: input.treeId,
            status: "VERIFIED_AUTHENTIC",
            stage: { in: [...downstreamStages] },
          },
          select: { id: true, stage: true },
        });
        for (const milestone of downstreamMilestones) {
          await applyEpochShareRevocations(
            tx,
            milestone.id,
            now,
            milestone.stage === "SURVIVAL_90D"
              ? {
                  planterId: input.treePlanterId,
                  stage: "SURVIVAL_90D",
                  treeLocalBountyId: input.treeLocalBountyId,
                }
              : undefined,
          );
        }
      }
    }
  }

  const deltas = new Map<string, number>();
  const addDelta = (userId: string, delta: number) => {
    deltas.set(userId, (deltas.get(userId) ?? 0) + delta);
  };
  addDelta(input.reporterId, plan.reporterDelta);
  for (const update of plan.verifierUpdates) {
    addDelta(update.userId, update.delta);
  }
  const trustUpdates = [...deltas.entries()]
    .filter(([, delta]) => delta !== 0)
    .map(([userId, delta]) => ({ userId, delta }));
  if (trustUpdates.length > 0) {
    await applyUserTrustUpdates(tx, trustUpdates, null, now);
  }
}

export function dedupeUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const url of urls) {
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    result.push(url);
  }
  return result;
}

type PanelistUser = Readonly<{
  id: string;
  username: string;
  referrer: string | null;
  trustTier: "STEWARD" | "GUARDIAN";
}>;

export async function loadEligiblePanelist(
  tx: Prisma.TransactionClient,
  panelistId: string,
  now: Date,
): Promise<{ ok: true; user: PanelistUser } | TreeFailure> {
  const user = await tx.user.findUnique({
    where: { id: panelistId },
    select: {
      id: true,
      username: true,
      referrer: true,
      trustTier: true,
      stewardSuspendedUntil: true,
    },
  });
  if (!user) {
    return failure("not_found", 404, "User not found");
  }
  const tier = user.trustTier ?? "SEEDLING";
  const suspended =
    user.stewardSuspendedUntil !== null &&
    user.stewardSuspendedUntil.getTime() > now.getTime();
  if ((tier !== "STEWARD" && tier !== "GUARDIAN") || suspended) {
    return failure(
      "forbidden",
      403,
      "Only active Stewards and Guardians can serve on the dispute panel",
    );
  }
  return {
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      referrer: user.referrer ?? null,
      trustTier: tier,
    },
  };
}
