import type { Prisma } from "@/generated/prisma/client";
import type { MilestoneStage } from "@/generated/prisma/enums";
import {
  CUTOFF_VERIFICATIONS,
  getVerificationQuorum,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { tryGetPublicLocation } from "@/lib/geo/h3";
import { EDITABLE_TREE_STATUSES } from "@/lib/trees/rules";
import type {
  TreeCodeResult,
  TreeDetail,
  TreeForReportRecord,
  TreeMilestoneSummary,
  UnverifiedTreeSummary,
} from "../types";
import {
  SETTLED_MILESTONE_STATUSES,
  mergeTreeVerifications,
  type TreeQueryDb,
} from "./shared";

const ACTIVE_MILESTONE_STATUSES = new Set([
  "AWAITING_EVIDENCE",
  "AI_SCREENING",
  "AI_PENDING_RETRY",
  "AI_REJECTED",
  "OPEN_LOCAL",
  "OPEN_JURY",
]);

const SETTLED_OR_EXPIRED_MILESTONE_STATUSES = new Set([
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
  "EXPIRED_DEAD",
  "EXPIRED_UNRESOLVED",
]);

const QUORUM_STAGE_PRIORITY: Readonly<Record<string, number>> = {
  PLANTING: 0,
  SURVIVAL_90D: 1,
  SURVIVAL_365D: 2,
};

type QuorumMilestoneInput = Readonly<{
  stage?: string;
  status: string;
  verificationCount?: number;
  escalatedJuryAt?: Date | string | null;
  legacyGrandfathered?: boolean;
}>;

function pickHighestStageMilestone<T extends { stage?: string }>(
  milestones: readonly T[],
): T | undefined {
  let selected: T | undefined;
  let selectedPriority = Number.NEGATIVE_INFINITY;
  for (const milestone of milestones) {
    const priority = QUORUM_STAGE_PRIORITY[milestone.stage ?? ""] ?? 0;
    if (priority >= selectedPriority) {
      selected = milestone;
      selectedPriority = priority;
    }
  }
  return selected;
}

export type ActiveQuorumDisplay = {
  currentCount: number;
  quorumCount: number;
  maxCount: number;
};

export function deriveActiveQuorumDisplay(
  tree: {
    milestones?: readonly QuorumMilestoneInput[];
  },
  mergedVerifications: readonly unknown[],
): ActiveQuorumDisplay {
  const legacy: ActiveQuorumDisplay = {
    currentCount: mergedVerifications.length,
    quorumCount: CUTOFF_VERIFICATIONS,
    maxCount: treeLogicConfig.maxNoOfTreeVerifications,
  };
  const nonLegacyMilestones = (tree.milestones ?? []).filter(
    (milestone) => milestone.legacyGrandfathered !== true,
  );
  if (nonLegacyMilestones.length === 0) {
    return legacy;
  }

  const target =
    pickHighestStageMilestone(
      nonLegacyMilestones.filter((milestone) =>
        ACTIVE_MILESTONE_STATUSES.has(milestone.status),
      ),
    ) ??
    pickHighestStageMilestone(
      nonLegacyMilestones.filter((milestone) =>
        SETTLED_OR_EXPIRED_MILESTONE_STATUSES.has(milestone.status),
      ),
    );
  if (!target) {
    return legacy;
  }

  const isJury =
    target.status === "OPEN_JURY" || target.escalatedJuryAt != null;
  const maxCount = isJury
    ? verificationV2Config.juryQuorumMaxVerifications
    : treeLogicConfig.maxNoOfTreeVerifications;
  return {
    currentCount: Math.max(0, target.verificationCount ?? 0),
    quorumCount: getVerificationQuorum(maxCount),
    maxCount,
  };
}

export async function queryTreeById(
  db: TreeQueryDb,
  id: string,
): Promise<TreeDetail | null> {
  const tree = (await db.tree.findUnique({
    where: { id, archivedAt: null },
    select: {
      localBounty: {
        select: {
          centerLatitude: true,
          centerLongitude: true,
          totalBounty: true,
          radius: true,
          title: true,
          id: true,
          startDate: true,
          endDate: true,
          description: true,
          location: true,
        },
      },
      planter: {
        select: { id: true, username: true, supporterUntil: true },
      },
      createdAt: true,
      id: true,
      status: true,
      isAuthentic: true,
      rewardClaimed: true,
      additionalInfo: true,
      speciesName: true,
      mediaEvidence: {
        select: { id: true, type: true, url: true, milestoneId: true },
      },
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      countryCode: true,
      reports: {
        where: { status: "PENDING" },
        select: { id: true },
        take: 1,
      },
      milestones: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          stage: true,
          status: true,
          windowOpensAt: true,
          windowClosesAt: true,
          openedLocalAt: true,
          escalatedJuryAt: true,
          verifiedAt: true,
          rejectedAt: true,
          aiSummary: true,
          aiReuploadUsed: true,
          legacyGrandfathered: true,
          requiresLandmarkPhoto: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { verifications: true } },
          verifications: {
            where: {
              milestone: {
                status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
              },
            },
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              createdAt: true,
              rewardSettled: true,
              verifier: { select: { username: true } },
            },
          },
        },
      },
      verifications: {
        select: {
          id: true,
          createdAt: true,
          rewardClaimed: true,
          verifier: { select: { username: true } },
        },
      },
    } satisfies Prisma.TreeSelect,
  })) as
    | (Omit<TreeDetail, "report"> & {
        reports: { id: string }[];
        milestones?: TreeMilestoneSummary[];
      })
    | null;

  if (!tree) {
    return null;
  }

  const {
    reports,
    milestones: rawMilestones,
    latitude: rawLatitude,
    longitude: rawLongitude,
    h3Res9: rawH3Res9,
    isPublicExactPin: rawIsPublicExactPin,
    countryCode: rawCountryCode,
    speciesName: rawSpeciesName,
    ...rest
  } = tree;
  const publicLocation = tryGetPublicLocation({
    latitude: rawLatitude,
    longitude: rawLongitude,
    h3Res9: rawH3Res9,
    isPublicExactPin: rawIsPublicExactPin,
  });
  if (!publicLocation) {
    return null;
  }
  const milestones = rawMilestones?.map((milestone) => {
    const { _count, ...milestoneWithoutCount } = milestone as
      TreeMilestoneSummary & {
        _count?: { verifications: number };
      };
    const verificationCount = _count?.verifications;
    const mapped: TreeMilestoneSummary = {
      ...milestoneWithoutCount,
      ...(verificationCount !== undefined ? { verificationCount } : {}),
    };
    if (
      (SETTLED_MILESTONE_STATUSES as readonly string[]).includes(
        milestone.status,
      )
    ) {
      return mapped;
    }
    delete mapped.verifications;
    return mapped;
  });
  const hasVerificationData =
    Array.isArray(rest.verifications) || Array.isArray(rawMilestones);
  const mergedVerifications = mergeTreeVerifications({
    verifications: rest.verifications ?? [],
    milestones: milestones ?? [],
  });
  return {
    ...rest,
    latitude: publicLocation.latitude,
    longitude: publicLocation.longitude,
    h3Res9: publicLocation.h3Res9,
    zoneCode: publicLocation.zoneCode,
    isPublicExactPin: publicLocation.isPublicExactPin,
    publicHexBoundary: publicLocation.hexBoundary,
    countryCode: rawCountryCode ?? null,
    ...(rawSpeciesName !== undefined ? { speciesName: rawSpeciesName } : {}),
    ...(milestones !== undefined ? { milestones } : {}),
    ...(hasVerificationData ? { verifications: mergedVerifications } : {}),
    report: reports[0] ?? null,
  } as TreeDetail;
}

type FailedMilestoneStatus = NonNullable<
  UnverifiedTreeSummary["failedMilestoneStatus"]
>;

type FailedMilestoneOutcome = {
  failedMilestoneStage: MilestoneStage | null;
  failedMilestoneStatus: FailedMilestoneStatus | null;
};

function deriveFailedMilestoneOutcome(
  milestones:
    | readonly Readonly<{ stage: MilestoneStage; status?: string }>[]
    | undefined,
): FailedMilestoneOutcome {
  const byStage = new Map<
    MilestoneStage,
    { hasFake: boolean; hasExpired: boolean }
  >();
  for (const milestone of milestones ?? []) {
    if (
      milestone.status !== "VERIFIED_FAKE" &&
      milestone.status !== "EXPIRED_DEAD"
    ) {
      continue;
    }
    if (
      milestone.stage !== "SURVIVAL_365D" &&
      milestone.stage !== "SURVIVAL_90D"
    ) {
      continue;
    }
    const entry = byStage.get(milestone.stage) ?? {
      hasFake: false,
      hasExpired: false,
    };
    if (milestone.status === "VERIFIED_FAKE") {
      entry.hasFake = true;
    } else {
      entry.hasExpired = true;
    }
    byStage.set(milestone.stage, entry);
  }

  const stage: MilestoneStage | null = byStage.has("SURVIVAL_365D")
    ? "SURVIVAL_365D"
    : byStage.has("SURVIVAL_90D")
      ? "SURVIVAL_90D"
      : null;
  if (!stage) {
    return { failedMilestoneStage: null, failedMilestoneStatus: null };
  }
  const entry = byStage.get(stage);
  return {
    failedMilestoneStage: stage,
    failedMilestoneStatus: entry?.hasFake ? "VERIFIED_FAKE" : "EXPIRED_DEAD",
  };
}

export async function queryTreesAwaitingVerification(
  db: TreeQueryDb,
  userId: string,
  now: Date = new Date(),
): Promise<UnverifiedTreeSummary[]> {
  const rows = (await db.tree.findMany({
    where: {
      planterId: userId,
      archivedAt: null,
      OR: [
        { status: { in: [...EDITABLE_TREE_STATUSES] } },
        { status: "VERIFYING" },
        { status: "FLAGGED" },
        { status: "MATURED", isAuthentic: false },
        {
          status: "ESTABLISHED",
          milestones: {
            some: {
              OR: [
                {
                  status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
                  AND: [
                    {
                      OR: [
                        { windowOpensAt: null },
                        { windowOpensAt: { lte: now } },
                      ],
                    },
                    {
                      OR: [
                        { windowClosesAt: null },
                        { windowClosesAt: { gte: now } },
                      ],
                    },
                  ],
                },
                {
                  status: {
                    in: [
                      "AI_SCREENING",
                      "AI_PENDING_RETRY",
                      "OPEN_LOCAL",
                      "OPEN_JURY",
                    ],
                  },
                },
              ],
            },
          },
        },
        {
          status: "ESTABLISHED",
          milestones: {
            some: {
              status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      latitude: true,
      longitude: true,
      createdAt: true,
      status: true,
      isAuthentic: true,
      milestones: {
        where: { status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] } },
        orderBy: { createdAt: "asc" },
        select: { stage: true, status: true },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  })) as (Omit<
    UnverifiedTreeSummary,
    "failedMilestoneStage" | "failedMilestoneStatus"
  > & {
    milestones?: readonly { stage: MilestoneStage; status?: string }[];
  })[];

  return rows.map(({ milestones: failedMilestones, ...tree }) => ({
    ...tree,
    ...deriveFailedMilestoneOutcome(failedMilestones),
  }));
}

export async function queryTreeForReport(
  db: TreeQueryDb,
  treeId: string,
): Promise<TreeForReportRecord | null> {
  try {
    const tree = (await db.tree.findUnique({
      where: {
        id: treeId,
        archivedAt: null,
        status: { in: ["ESTABLISHED", "MATURED", "FLAGGED"] },
      },
      select: {
        id: true,
        isAuthentic: true,
        createdAt: true,
        latitude: true,
        longitude: true,
        h3Res9: true,
        isPublicExactPin: true,
        planter: {
          select: {
            id: true,
            username: true,
          },
        },
        verifications: {
          select: {
            verifierId: true,
          },
        },
        milestones: {
          select: {
            id: true,
            stage: true,
            status: true,
            verifiedAt: true,
            verifications: {
              select: { verifierId: true },
            },
          },
        },
        reports: {
          where: { status: "PENDING" },
          select: { id: true },
          take: 1,
        },
      },
    })) as
      | (Omit<TreeForReportRecord, "report"> & {
          reports: { id: string }[];
          milestones?: TreeForReportRecord["milestones"];
        })
      | null;

    if (!tree) {
      return null;
    }

    const {
      reports,
      milestones,
      latitude: rawLatitude,
      longitude: rawLongitude,
      h3Res9: rawH3Res9,
      isPublicExactPin: rawIsPublicExactPin,
      ...rest
    } = tree;
    const publicLocation = tryGetPublicLocation({
      latitude: rawLatitude,
      longitude: rawLongitude,
      h3Res9: rawH3Res9,
      isPublicExactPin: rawIsPublicExactPin,
    });
    if (!publicLocation) {
      return null;
    }
    const mergedVerifications = milestones
      ? [
          ...(rest.verifications ?? []),
          ...milestones.flatMap((milestone) => milestone.verifications),
        ]
      : rest.verifications;
    return {
      ...rest,
      latitude: publicLocation.latitude,
      longitude: publicLocation.longitude,
      h3Res9: publicLocation.h3Res9,
      zoneCode: publicLocation.zoneCode,
      isPublicExactPin: publicLocation.isPublicExactPin,
      publicHexBoundary: publicLocation.hexBoundary,
      ...(milestones !== undefined ? { milestones } : {}),
      ...(mergedVerifications !== undefined
        ? { verifications: mergedVerifications }
        : {}),
      report: reports[0] ?? null,
    };
  } catch (error) {
    console.error("Error fetching tree for report:", error);
    return null;
  }
}

export type TreeExactLocationResult =
  | Readonly<{
      status: "ok";
      data: Readonly<{
        latitude: number;
        longitude: number;
        h3Res9: string | null;
        isPublicExactPin: boolean;
      }>;
    }>
  | Readonly<{ status: "not_found" }>
  | Readonly<{ status: "forbidden" }>;

type TreeExactLocationRow = Readonly<{
  id: string;
  planterId: string;
  latitude: number;
  longitude: number;
  h3Res9: string | null;
  isPublicExactPin: boolean;
  archivedAt: Date | null;
}>;

export async function queryTreeExactLocation(
  db: TreeQueryDb,
  treeId: string,
  callerId: string,
  isAdmin: boolean,
): Promise<TreeExactLocationResult> {
  const tree = (await db.tree.findUnique({
    where: { id: treeId },
    select: {
      id: true,
      planterId: true,
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      archivedAt: true,
    },
  })) as TreeExactLocationRow | null;

  if (!tree || tree.archivedAt !== null) {
    return { status: "not_found" };
  }

  if (!tree.isPublicExactPin && tree.planterId !== callerId && !isAdmin) {
    return { status: "forbidden" };
  }

  return {
    status: "ok",
    data: {
      latitude: tree.latitude,
      longitude: tree.longitude,
      h3Res9: tree.h3Res9,
      isPublicExactPin: tree.isPublicExactPin,
    },
  };
}

export async function queryTreeCode(
  db: TreeQueryDb,
  treeId: string,
  planterId: string,
): Promise<TreeCodeResult> {
  if (!treeId) {
    return null;
  }

  try {
    return (await db.tree.findFirst({
      where: {
        id: treeId,
        planterId,
        archivedAt: null,
      },
      select: { code: true },
    })) as TreeCodeResult;
  } catch (error) {
    console.error("Failed to get tree code:", error);
    return null;
  }
}
