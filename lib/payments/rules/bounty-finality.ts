import type { Prisma } from "@/generated/prisma/client";
import { survivalWindowConfig } from "@/config/rules";
import type { SurvivalTrancheStage } from "@/lib/local-bounty/utils";

export const IN_VERIFICATION_MILESTONE_STATUSES = [
  "AI_SCREENING",
  "AI_PENDING_RETRY",
  "AI_REJECTED",
  "OPEN_LOCAL",
  "OPEN_JURY",
] as const;

export const LEGACY_PENDING_TREE_STATUSES = [
  "PLANTED",
  "LISTED",
  "VERIFYING",
] as const;

export const PENDING_STAGE_TREES_MESSAGE =
  "Payouts open once all trees in this stage finish verification";

const DAY_MS = 24 * 60 * 60 * 1000;
const IN_VERIFICATION_IN = { in: [...IN_VERIFICATION_MILESTONE_STATUSES] };
const LEGACY_PENDING_IN = { in: [...LEGACY_PENDING_TREE_STATUSES] };

/**
 * Builds the Prisma tree filter for unarchived bounty trees that are still
 * awaiting finality for a stage. Abandoned `PLANTING` milestones in
 * `AWAITING_EVIDENCE` without a closing window (`windowClosesAt: null`) must
 * not freeze bounty payouts for months.
 */
export function buildPendingBountyStageTreesWhere(
  bountyId: string,
  stage: SurvivalTrancheStage,
  now: Date,
): Prisma.TreeWhereInput {
  const base = {
    localBountyId: bountyId,
    archivedAt: null,
  } as const;
  const stagePending: Prisma.TreeWhereInput[] = [
    {
      milestones: {
        some: {
          stage,
          status: IN_VERIFICATION_IN,
        },
      },
    },
    {
      milestones: {
        some: {
          stage,
          status: "AWAITING_EVIDENCE",
          windowClosesAt: { gt: now },
        },
      },
    },
  ];

  if (stage === "PLANTING") {
    return {
      ...base,
      OR: [
        ...stagePending,
        {
          milestones: { none: {} },
          status: LEGACY_PENDING_IN,
        },
      ],
    };
  }

  if (stage === "SURVIVAL_90D") {
    const day90Cutoff = new Date(
      now.getTime() - survivalWindowConfig.day90CloseDays * DAY_MS,
    );
    return {
      ...base,
      OR: [
        ...stagePending,
        {
          milestones: {
            some: {
              stage: "PLANTING",
              status: IN_VERIFICATION_IN,
            },
          },
        },
        {
          milestones: {
            some: {
              stage: "PLANTING",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: { gt: now },
            },
          },
        },
        {
          milestones: { none: {} },
          status: LEGACY_PENDING_IN,
        },
        {
          dateVerified: { gt: day90Cutoff },
          milestones: {
            some: {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            none: { stage: "SURVIVAL_90D" },
          },
        },
      ],
    };
  }

  const day90Cutoff = new Date(
    now.getTime() - survivalWindowConfig.day90CloseDays * DAY_MS,
  );
  const day365Cutoff = new Date(
    now.getTime() - survivalWindowConfig.day365CloseDays * DAY_MS,
  );
  return {
    ...base,
    OR: [
      ...stagePending,
      {
        milestones: {
          some: {
            stage: { in: ["PLANTING", "SURVIVAL_90D"] },
            status: IN_VERIFICATION_IN,
          },
        },
      },
      {
        milestones: {
          some: {
            stage: "PLANTING",
            status: "AWAITING_EVIDENCE",
            windowClosesAt: { gt: now },
          },
        },
      },
      {
        milestones: {
          some: {
            stage: "SURVIVAL_90D",
            status: "AWAITING_EVIDENCE",
            windowClosesAt: { gt: now },
          },
        },
      },
      {
        milestones: { none: {} },
        status: LEGACY_PENDING_IN,
      },
      {
        dateVerified: { gt: day365Cutoff },
        milestones: {
          some: {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          none: { stage: "SURVIVAL_365D" },
        },
      },
      {
        dateVerified: { gt: day90Cutoff },
        milestones: {
          some: {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          none: { stage: "SURVIVAL_90D" },
        },
      },
    ],
  };
}
