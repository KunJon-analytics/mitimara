import { subMonths } from "date-fns";

import {
  MIN_POLICING_POINTS,
  MONTHS_BEFORE_TREES_ARCHIVE,
  treeLogicConfig,
} from "@/config/rules";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { isWithinEvent } from "@/lib/local-bounty/utils";

import {
  EDITABLE_TREE_STATUSES,
  VERIFIABLE_TREE_STATUSES,
  checkVerificationComplete,
  evaluateTreeReportEligibility,
  getTreeEvidenceAuthorization,
  matchesTreeCode,
  planReportResolution,
  planVerificationMaturity,
} from "./rules";
import type {
  BountyRewardAdjustment,
  EvidenceAuthSnapshot,
  MediaType,
  ReportableTree,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  Reporter,
  TreeEvent,
  TreeEventPort,
  TreeFailure,
  TreeFailureCode,
  TreeReportStatus,
  TreeResult,
  TreeStatus,
  TreeStepPort,
  TreeStores,
  UserPointAdjustment,
  VerificationCompletedStoreResult,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "./types";

const MAX_SERIALIZABLE_RETRIES = 3;

function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === code
  );
}

function isP2034Error(error: unknown): boolean {
  return isPrismaErrorCode(error, "P2034");
}

function isP2002Error(error: unknown): boolean {
  return isPrismaErrorCode(error, "P2002");
}

function isEditableStatus(status: TreeStatus): boolean {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

function isVerifiableStatus(status: TreeStatus): boolean {
  return (VERIFIABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

export async function withSerializableRetry<T>(
  run: () => Promise<T>,
  maxRetries = MAX_SERIALIZABLE_RETRIES,
): Promise<T> {
  const retries =
    Number.isFinite(maxRetries) && maxRetries > 0
      ? Math.floor(maxRetries)
      : 0;
  let attempt = 0;

  for (;;) {
    try {
      return await run();
    } catch (error) {
      if (isP2034Error(error) && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw error;
    }
  }
}

type BountyRewardSnapshot = Readonly<{
  isClaimed: boolean;
  treesPlanted: number;
  treesVerified: number;
}>;

type UserPointBalance = Readonly<{
  points: number;
  policingPoints: number;
}>;

async function loadBountyRewards(
  tx: Prisma.TransactionClient,
  localBountyId: string | null,
): Promise<Map<string, BountyRewardSnapshot>> {
  const rewards = new Map<string, BountyRewardSnapshot>();
  if (localBountyId === null) {
    return rewards;
  }

  const rows = await tx.participantReward.findMany({
    where: { localBountyId },
    select: {
      userId: true,
      isClaimed: true,
      treesPlanted: true,
      treesVerified: true,
    },
  });

  for (const row of rows) {
    rewards.set(row.userId, {
      isClaimed: row.isClaimed,
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
  }

  return rewards;
}

async function applyUserPoints(
  tx: Prisma.TransactionClient,
  adjustments: readonly UserPointAdjustment[],
): Promise<void> {
  for (const adjustment of adjustments) {
    if (adjustment.ecosystemDelta === 0 && adjustment.policingDelta === 0) {
      continue;
    }

    const needsFreshBalance =
      adjustment.ecosystemDelta < 0 || adjustment.policingDelta < 0;
    let fresh: UserPointBalance | null = null;
    if (needsFreshBalance) {
      fresh = await tx.user.findUnique({
        where: { id: adjustment.userId },
        select: { points: true, policingPoints: true },
      });
      if (!fresh) {
        continue;
      }
    }

    const data: {
      points?: number | { increment: number };
      policingPoints?: number | { increment: number };
    } = {};

    if (adjustment.ecosystemDelta > 0) {
      data.points = { increment: adjustment.ecosystemDelta };
    } else if (adjustment.ecosystemDelta < 0 && fresh) {
      data.points = Math.max(
        0,
        fresh.points + adjustment.ecosystemDelta,
      );
    }

    if (adjustment.policingDelta > 0) {
      data.policingPoints = { increment: adjustment.policingDelta };
    } else if (adjustment.policingDelta < 0 && fresh) {
      data.policingPoints = Math.max(
        0,
        fresh.policingPoints + adjustment.policingDelta,
      );
    }

    if (Object.keys(data).length === 0) {
      continue;
    }

    await tx.user.updateMany({
      where: { id: adjustment.userId },
      data,
    });
  }
}

async function applyTreePatch(
  tx: Prisma.TransactionClient,
  treeId: string,
  treePatch: ReportResolutionPlan["treePatch"],
  now: Date,
): Promise<void> {
  const hasTreePatch =
    treePatch.isAuthentic !== undefined ||
    treePatch.archivedAt !== undefined ||
    treePatch.rewardClaimed !== undefined;
  if (!hasTreePatch) {
    return;
  }
  const treeData: {
    isAuthentic?: boolean;
    archivedAt?: Date | null;
    rewardClaimed?: boolean;
    updatedAt: Date;
  } = { updatedAt: now };
  if (treePatch.isAuthentic !== undefined) {
    treeData.isAuthentic = treePatch.isAuthentic;
  }
  if (treePatch.archivedAt !== undefined) {
    treeData.archivedAt = treePatch.archivedAt;
  }
  if (treePatch.rewardClaimed !== undefined) {
    treeData.rewardClaimed = treePatch.rewardClaimed;
  }
  await tx.tree.update({
    where: { id: treeId },
    data: treeData,
    select: { id: true },
  });
}

async function applyVerifierRewards(
  tx: Prisma.TransactionClient,
  rewards: readonly VerifierClaimUpdate[],
  now: Date,
): Promise<void> {
  for (const reward of rewards) {
    await tx.treeVerification.updateMany({
      where: {
        id: reward.verificationId,
        verifierId: reward.verifierId,
      },
      data: { rewardClaimed: reward.rewardClaimed, updatedAt: now },
    });
  }
}

async function applyBountyRewards(
  tx: Prisma.TransactionClient,
  adjustments: readonly BountyRewardAdjustment[],
  now: Date,
): Promise<void> {
  for (const adjustment of adjustments) {
    const existing = await tx.participantReward.findUnique({
      where: {
        bountyRewardId: {
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
        },
      },
      select: {
        id: true,
        isClaimed: true,
        treesPlanted: true,
        treesVerified: true,
      },
    });

    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        const next = Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        );
        const data =
          adjustment.field === "treesPlanted"
            ? { treesPlanted: next, updatedAt: now }
            : { treesVerified: next, updatedAt: now };
        await tx.participantReward.updateMany({
          where: { id: existing.id, isClaimed: false },
          data,
        });
      } else if (adjustment.createIfMissing) {
        await tx.participantReward.create({
          data: {
            localBountyId: adjustment.localBountyId,
            userId: adjustment.userId,
            treesPlanted:
              adjustment.field === "treesPlanted" ? adjustment.delta : 0,
            treesVerified:
              adjustment.field === "treesVerified" ? adjustment.delta : 0,
            isClaimed: false,
            createdAt: now,
            updatedAt: now,
          },
          select: { id: true },
        });
      }
      continue;
    }

    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      const next = Math.max(
        0,
        existing[adjustment.field] + adjustment.delta,
      );
      const data =
        adjustment.field === "treesPlanted"
          ? { treesPlanted: next, updatedAt: now }
          : { treesVerified: next, updatedAt: now };
      await tx.participantReward.updateMany({
        where: { id: existing.id, isClaimed: false },
        data,
      });
    }
  }
}

export function createPrismaTreeStores(prisma: PrismaClient): TreeStores {
  function runSerializable<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return withSerializableRetry(() =>
      prisma.$transaction(
        async (tx) => run(tx),
        { isolationLevel: "Serializable" },
      ),
    );
  }

  async function createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      localBountyId?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return runSerializable<TreeResult<{ treeId: string }>>(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: { points: true },
      });
      if (!user) {
        return failure("not_found", 404, "User not found");
      }
      if (user.points < treeLogicConfig.minPlanterPoints) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const bountyId =
        input.localBountyId && input.localBountyId.length > 0
          ? input.localBountyId
          : undefined;
      if (bountyId !== undefined) {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            paymentId: true,
            startDate: true,
            endDate: true,
            centerLatitude: true,
            centerLongitude: true,
            radius: true,
          },
        });
        if (!bounty || bounty.paymentId === null) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
        if (
          bounty.startDate.getTime() > now.getTime() ||
          bounty.endDate.getTime() < now.getTime()
               ) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
        const geometry = isWithinEvent({
          eventLat: bounty.centerLatitude,
          eventLng: bounty.centerLongitude,
          eventRadius: bounty.radius,
          userLat: input.latitude,
          userLng: input.longitude,
        });
        if (!geometry.withinEvent) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
      }

      const debit = await tx.user.updateMany({
        where: {
          id: input.callerId,
          points: { gte: treeLogicConfig.minPlanterPoints },
        },
        data: { points: { decrement: treeLogicConfig.minPlanterPoints } },
      });
      if (debit.count !== 1) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const tree = await tx.tree.create({
        data: {
          planterId: input.callerId,
          latitude: input.latitude,
          longitude: input.longitude,
          status: "PLANTED",
          localBountyId: bountyId ?? null,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return { ok: true as const, treeId: tree.id };
    });
  }

  async function editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>> {
    return runSerializable<TreeResult<{ treeId: string; updatedAt: Date }>>(
      async (tx) => {
        const updated = await tx.tree.updateMany({
          where: {
            id: input.treeId,
            planterId: input.callerId,
            archivedAt: null,
            status: { in: [...EDITABLE_TREE_STATUSES] },
          },
          data: {
            ...(input.additionalInfo === undefined
              ? {}
              : { additionalInfo: input.additionalInfo }),
            updatedAt: now,
          },
        });

        if (updated.count !== 1) {
          const tree = await tx.tree.findUnique({
            where: { id: input.treeId },
            select: { planterId: true, status: true, archivedAt: true },
          });
          if (!tree) {
            return failure("not_found", 404, "Tree not found");
          }
          if (tree.planterId !== input.callerId) {
            return failure(
              "forbidden",
              403,
              "You can only edit trees you planted",
            );
          }
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        return { ok: true as const, treeId: input.treeId, updatedAt: now };
      },
    );
  }

  async function getEvidenceAuthSnapshot(
    treeId: string,
  ): Promise<EvidenceAuthSnapshot | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        planterId: true,
        status: true,
        archivedAt: true,
        _count: { select: { mediaEvidence: true } },
      },
    });
    if (!tree) {
      return null;
    }

    return {
      treeId: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      archivedAt: tree.archivedAt,
      mediaCount: tree._count.mediaEvidence,
    };
  }

  async function addEvidence(
    input: {
      callerId: string;
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>> {
    try {
      return await runSerializable<
        TreeResult<{ treeId: string; evidenceId: string }>
      >(async (tx) => {
        const tree = await tx.tree.findUnique({
          where: { id: input.treeId },
          select: {
            id: true,
            planterId: true,
            status: true,
            archivedAt: true,
            _count: { select: { mediaEvidence: true } },
          },
        });
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }

        const authorization = getTreeEvidenceAuthorization(
          {
            treeId: tree.id,
            planterId: tree.planterId,
            status: tree.status,
            archivedAt: tree.archivedAt,
            mediaCount: tree._count.mediaEvidence,
          },
          input.callerId,
        );
        if (!authorization.ok) {
          return authorization;
        }

        const media = await tx.media.create({
          data: {
            url: input.url,
            type: input.type,
            handle: input.handle ?? null,
            treeId: tree.id,
          },
          select: { id: true },
        });

        await tx.tree.update({
          where: { id: tree.id },
          data: { status: "LISTED", updatedAt: now },
          select: { id: true },
        });

        return { ok: true as const, treeId: tree.id, evidenceId: media.id };
      });
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function deleteEvidence(
    input: {
      callerId: string;
      evidenceId: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      evidenceId: string;
      url: string;
      type: MediaType;
      handle: string | null;
    }>
  > {
    return runSerializable<
      TreeResult<{
        evidenceId: string;
        url: string;
        type: MediaType;
        handle: string | null;
      }>
    >(async (tx) => {
      const item = await tx.media.findUnique({
        where: { id: input.evidenceId },
        select: {
          id: true,
          url: true,
          type: true,
          handle: true,
          treeId: true,
          tree: {
            select: {
              id: true,
              planterId: true,
              status: true,
              archivedAt: true,
            },
          },
        },
      });
      if (!item || item.treeId === null || !item.tree) {
        return failure("not_found", 404, "Evidence not found");
      }

      const tree = item.tree;
      if (tree.planterId !== input.callerId) {
        return failure(
          "forbidden",
          403,
          "You can only manage evidence for trees you planted",
        );
      }
      if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
        return failure("tree_not_editable", 409, "Tree is not editable");
      }

      const deleted = await tx.media.deleteMany({
        where: {
          id: item.id,
          tree: {
            planterId: input.callerId,
            archivedAt: null,
            status: { in: [...EDITABLE_TREE_STATUSES] },
          },
        },
      });
      if (deleted.count !== 1) {
        return failure("tree_not_editable", 409, "Tree is not editable");
      }

      const remaining = await tx.media.count({
        where: { treeId: tree.id },
      });
      if (remaining === 0 && tree.status === "LISTED") {
        await tx.tree.updateMany({
          where: { id: tree.id, status: "LISTED" },
          data: { status: "PLANTED", updatedAt: now },
        });
      }

      return {
        ok: true as const,
        evidenceId: item.id,
        url: item.url,
        type: item.type,
        handle: item.handle,
      };
    });
  }

  async function submitVerification(
    input: {
      callerId: string;
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  > {
    try {
      return await runSerializable<
        TreeResult<{
          verificationId: string;
          treeId: string;
          treeStatus: "VERIFYING" | "VERIFIED";
        }>
      >(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: input.callerId },
          select: { id: true, points: true },
        });
        if (!user) {
          return failure("not_found", 404, "User not found");
        }

        const tree = await tx.tree.findFirst({
          where: { id: input.treeId, archivedAt: null },
          select: {
            id: true,
            code: true,
            planterId: true,
            status: true,
            archivedAt: true,
          },
        });
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        if (!isVerifiableStatus(tree.status)) {
          return failure(
            "verification_closed",
            409,
            "Tree verification is closed",
          );
        }
        if (tree.planterId === input.callerId) {
          return failure(
            "self_verification",
            403,
            "You cannot verify your own tree",
          );
        }

        const existingVerifications = await tx.treeVerification.findMany({
          where: { treeId: tree.id },
          select: { treeIsAuthentic: true, verifierId: true },
          orderBy: { id: "asc" },
        });
        if (
          existingVerifications.some(
            (verification) => verification.verifierId === input.callerId,
          )
        ) {
          return failure(
            "already_verified",
            409,
            "You have already verified this tree",
          );
        }
        if (!matchesTreeCode(tree.code, input.code)) {
          return failure("wrong_tree_code", 400, "Wrong Tree Code");
        }
        if (user.points < treeLogicConfig.minVerifierPoints) {
          return failure("insufficient_points", 400, "Insufficient points");
        }

        const debit = await tx.user.updateMany({
          where: {
            id: input.callerId,
            points: { gte: treeLogicConfig.minVerifierPoints },
          },
          data: {
            points: { decrement: treeLogicConfig.minVerifierPoints },
          },
        });
        if (debit.count !== 1) {
          return failure("insufficient_points", 400, "Insufficient points");
        }

        const submissions = existingVerifications.map(
          (verification) => verification.treeIsAuthentic,
        );
        const completion = checkVerificationComplete(
          submissions,
          input.isAuthentic,
        );
        const treeStatus: "VERIFYING" | "VERIFIED" =
          completion.status === "complete" ? "VERIFIED" : "VERIFYING";

        await tx.tree.update({
          where: { id: tree.id },
          data:
            completion.status === "complete"
              ? {
                  status: treeStatus,
                  isAuthentic: completion.result,
                  dateVerified: now,
                  updatedAt: now,
                }
              : { status: treeStatus, updatedAt: now },
          select: { id: true },
        });

        const verification = await tx.treeVerification.create({
          data: {
            treeId: tree.id,
            verifierId: input.callerId,
            treeIsAuthentic: input.isAuthentic,
            additionalInfo: input.additionalInfo ?? null,
            createdAt: now,
            updatedAt: now,
            ...(input.type && input.url
              ? {
                  mediaEvidence: {
                    create: { type: input.type, url: input.url },
                  },
                }
              : {}),
          },
          select: { id: true },
        });

        return {
          ok: true as const,
          verificationId: verification.id,
          treeId: tree.id,
          treeStatus,
        };
      });
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function createReport(
    input: {
      callerId: string;
      treeId: string;
      report: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        reporterUsername: string;
        treeIsAuthentic: boolean;
      }>
    >(async (tx) => {
      const tree = await tx.tree.findFirst({
        where: {
          id: input.treeId,
          archivedAt: null,
          status: "MATURED",
        },
        select: {
          id: true,
          status: true,
          archivedAt: true,
          isAuthentic: true,
          planter: { select: { id: true } },
          verifications: { select: { verifierId: true } },
          report: { select: { id: true } },
        },
      });

      if (!tree) {
        const existing = await tx.tree.findFirst({
          where: { id: input.treeId, archivedAt: null },
          select: { status: true },
        });
        if (existing && existing.status !== "MATURED") {
          return failure(
            "forbidden",
            403,
            "Only matured trees can be reported",
          );
        }
      }

      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: { id: true, username: true, policingPoints: true },
      });

      const reportable:
        | (ReportableTree & {
            status?: TreeStatus;
            archivedAt?: Date | null;
          })
        | null = tree
        ? {
            isAuthentic: tree.isAuthentic,
            planter: { id: tree.planter.id },
            verifications: tree.verifications.map((verification) => ({
              verifierId: verification.verifierId,
            })),
            report: tree.report ? { id: tree.report.id } : null,
            status: tree.status,
            archivedAt: tree.archivedAt,
          }
        : null;
      const reporter: Reporter = user
        ? { id: user.id, policingPoints: user.policingPoints }
        : null;

      const eligibility = evaluateTreeReportEligibility(reportable, reporter);
      if (!eligibility.ok) {
        return eligibility;
      }
      if (!tree || !user) {
        return failure("not_found", 404, "Tree not found");
      }

      const debit = await tx.user.updateMany({
        where: {
          id: user.id,
          policingPoints: { gte: MIN_POLICING_POINTS },
        },
        data: {
          policingPoints: { decrement: MIN_POLICING_POINTS },
        },
      });
      if (debit.count !== 1) {
        return failure(
          "insufficient_policing_points",
          400,
          `You don't have enough policing points (minimum ${MIN_POLICING_POINTS} required)`,
        );
      }

      const report = await tx.treeReport.create({
        data: {
          treeId: tree.id,
          reporterId: user.id,
          report: input.report,
          status: "PENDING",
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return {
        ok: true as const,
        reportId: report.id,
        reporterUsername: user.username,
        treeIsAuthentic: tree.isAuthentic,
      };
    });
  }

  async function resolveReport(
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
      adminUsername: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      treeId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      treeWasAuthentic: boolean;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
      }>
    >(async (tx) => {
      const report = await tx.treeReport.findUnique({
        where: { id: input.reportId },
        select: {
          id: true,
          status: true,
          reporterId: true,
          reporter: { select: { policingPoints: true } },
          tree: {
            select: {
              id: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              rewardClaimed: true,
              planter: { select: { points: true } },
              verifications: {
                select: {
                  id: true,
                  verifierId: true,
                  treeIsAuthentic: true,
                  rewardClaimed: true,
                  verifier: { select: { points: true } },
                },
                orderBy: { id: "asc" },
              },
            },
          },
        },
      });
      if (!report) {
        return failure("not_found", 404, "Report not found");
      }
      if (report.status !== "PENDING") {
        return failure(
          "report_not_pending",
          409,
          "This report has already been resolved",
        );
      }

      const tree = report.tree;
      if (!tree) {
        return failure("not_found", 404, "Tree not found");
      }

      const treeWasAuthentic = tree.isAuthentic;
      const rewards = await loadBountyRewards(tx, tree.localBountyId);
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: report.reporter.policingPoints,
        },
        tree: {
          id: tree.id,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt,
          planterId: tree.planterId,
          planterPoints: tree.planter.points,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: rewards.get(tree.planterId) ?? null,
        },
        verifications: tree.verifications.map((verification) => ({
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          rewardClaimed: verification.rewardClaimed,
          verifierPoints: verification.verifier.points,
          bountyReward: rewards.get(verification.verifierId) ?? null,
        })),
      };

      const plan = planReportResolution(
        snapshot,
        input.resolution,
        input.adminUsername,
        input.notes,
        now,
      );

      const locked = await tx.treeReport.updateMany({
        where: { id: report.id, status: "PENDING" },
        data: {
          status: plan.reportPatch.status,
          resolver: plan.reportPatch.resolver,
          updatedAt: now,
        },
      });
      if (locked.count !== 1) {
        return failure(
          "report_not_pending",
          409,
          "This report has already been resolved",
        );
      }

      await applyTreePatch(tx, plan.treeId, plan.treePatch, now);

      await applyUserPoints(tx, plan.userPoints);
      await applyVerifierRewards(tx, plan.verifierRewards, now);
      await applyBountyRewards(tx, plan.bountyRewards, now);

      await tx.adminLogAction.create({
        data: {
          action: plan.adminLog.action,
          reason: plan.adminLog.reason,
          admin: plan.adminLog.admin,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return {
        ok: true as const,
        reportId: report.id,
        treeId: plan.treeId,
        resolution: plan.resolution,
        resolver: plan.reportPatch.resolver,
        treeWasAuthentic,
      };
    });
  }

  async function completeVerification(
    treeId: string,
    now: Date,
  ): Promise<VerificationCompletedStoreResult> {
    return runSerializable<VerificationCompletedStoreResult>(
      async (tx) => {
        const tree = await tx.tree.findUnique({
          where: { id: treeId },
          select: {
            id: true,
            status: true,
            isAuthentic: true,
            planterId: true,
            localBountyId: true,
            rewardClaimed: true,
            mediaEvidence: {
              select: { url: true, type: true },
              orderBy: { id: "asc" },
            },
            verifications: {
              select: {
                id: true,
                verifierId: true,
                treeIsAuthentic: true,
                rewardClaimed: true,
              },
              orderBy: { id: "asc" },
            },
          },
        });
        if (!tree) {
          return { outcome: "ignored" as const };
        }

        const rewards = await loadBountyRewards(tx, tree.localBountyId);
        const evidence = tree.mediaEvidence.map((item) => ({
          url: item.url,
          type: item.type,
        }));
        const snapshot: VerificationMaturitySnapshot = {
          tree: {
            id: tree.id,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            planterId: tree.planterId,
            localBountyId: tree.localBountyId,
            rewardClaimed: tree.rewardClaimed,
            mediaEvidence: evidence,
            planterBountyReward: rewards.get(tree.planterId) ?? null,
          },
          verifications: tree.verifications.map((verification) => ({
            id: verification.id,
            verifierId: verification.verifierId,
            treeIsAuthentic: verification.treeIsAuthentic,
            rewardClaimed: verification.rewardClaimed,
            bountyReward: rewards.get(verification.verifierId) ?? null,
          })),
        };

        const plan = planVerificationMaturity(snapshot);
        if (!plan) {
          return { outcome: "ignored" as const };
        }

        const transitioned = await tx.tree.updateMany({
          where: { id: tree.id, status: "VERIFIED" },
          data: {
            status: "MATURED",
            isAuthentic: plan.treeIsAuthentic,
            rewardClaimed: plan.treeRewardClaimed,
            updatedAt: now,
          },
        });
        if (transitioned.count !== 1) {
          return { outcome: "ignored" as const };
        }

        await applyUserPoints(tx, plan.userPoints);
        await applyVerifierRewards(tx, plan.verifierRewards, now);
        await applyBountyRewards(tx, plan.bountyRewards, now);

        return {
          outcome: "matured" as const,
          treeId: tree.id,
          treeIsAuthentic: plan.treeIsAuthentic,
          mediaEvidence: evidence,
        };
      },
    );
  }

  async function archiveOutdated(now: Date): Promise<{ archivedCount: number }> {
    const cutoff = subMonths(now, MONTHS_BEFORE_TREES_ARCHIVE);
    return runSerializable<{ archivedCount: number }>(async (tx) => {
      const result = await tx.tree.updateMany({
        where: {
          archivedAt: null,
          updatedAt: { lt: cutoff },
          AND: [
            {
              OR: [
                { report: { is: null } },
                { report: { is: { status: { not: "PENDING" } } } },
              ],
            },
            {
              OR: [
                { status: { in: [...EDITABLE_TREE_STATUSES] } },
                { status: "MATURED", isAuthentic: false },
              ],
            },
          ],
        },
        data: { archivedAt: now, updatedAt: now },
      });
      return { archivedCount: result.count };
    });
  }

  async function getPlantedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    latitude: number;
    longitude: number;
  }> | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        latitude: true,
        longitude: true,
        planter: { select: { username: true } },
      },
    });
    if (!tree) {
      return null;
    }
    return {
      planterUsername: tree.planter.username,
      latitude: tree.latitude,
      longitude: tree.longitude,
    };
  }

  async function getUpdatedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    additionalInfo: string | null;
    updatedAt: Date;
  }> | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        planter: { select: { username: true } },
        additionalInfo: true,
        updatedAt: true,
      },
    });
    if (!tree) {
      return null;
    }
    return {
      planterUsername: tree.planter.username,
      additionalInfo: tree.additionalInfo,
      updatedAt: tree.updatedAt,
    };
  }

  async function getEvidence(evidenceId: string): Promise<Readonly<{
    evidenceId: string;
    url: string;
    type: MediaType;
    planterUsername: string | null;
  }> | null> {
    const media = await prisma.media.findUnique({
      where: { id: evidenceId },
      select: {
        id: true,
        url: true,
        type: true,
        tree: {
          select: { planter: { select: { username: true } } },
        },
        treeVerification: {
          select: {
            tree: { select: { planter: { select: { username: true } } } },
          },
        },
      },
    });
    if (!media) {
      return null;
    }

    const planterUsername =
      media.tree?.planter.username ??
      media.treeVerification?.tree.planter.username ??
      null;

    return {
      evidenceId: media.id,
      url: media.url,
      type: media.type,
      planterUsername,
    };
  }

  async function getVerification(verificationId: string): Promise<Readonly<{
    verificationId: string;
    verifierUsername: string;
    additionalInfo: string | null;
    treeIsAuthentic: boolean;
    tree: Readonly<{
      id: string;
      status: TreeStatus;
      isAuthentic: boolean;
    }>;
  }> | null> {
    const verification = await prisma.treeVerification.findUnique({
      where: { id: verificationId },
      select: {
        id: true,
        additionalInfo: true,
        treeIsAuthentic: true,
        verifier: { select: { username: true } },
        tree: { select: { id: true, status: true, isAuthentic: true } },
      },
    });
    if (!verification || !verification.tree) {
      return null;
    }
    return {
      verificationId: verification.id,
      verifierUsername: verification.verifier.username,
      additionalInfo: verification.additionalInfo,
      treeIsAuthentic: verification.treeIsAuthentic,
      tree: {
        id: verification.tree.id,
        status: verification.tree.status,
        isAuthentic: verification.tree.isAuthentic,
      },
    };
  }

  async function getReportContext(treeId: string): Promise<Readonly<{
    reportId: string;
    treeId: string;
    report: string;
    reporterUsername: string;
    treeIsAuthentic: boolean;
  }> | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        isAuthentic: true,
        report: {
          select: {
            id: true,
            report: true,
            reporter: { select: { username: true } },
          },
        },
      },
    });
    if (!tree || !tree.report) {
      return null;
    }
    return {
      reportId: tree.report.id,
      treeId: tree.id,
      report: tree.report.report,
      reporterUsername: tree.report.reporter.username,
      treeIsAuthentic: tree.isAuthentic,
    };
  }

  async function getReportResolutionContext(reportId: string): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    treeIsAuthentic: boolean;
    treeArchivedAt: Date | null;
  }> | null> {
    const report = await prisma.treeReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        status: true,
        resolver: true,
        tree: {
          select: { id: true, isAuthentic: true, archivedAt: true },
        },
      },
    });
    if (
      !report ||
      report.status === "PENDING" ||
      report.resolver === null
    ) {
      return null;
    }
    const status: Exclude<TreeReportStatus, "PENDING"> = report.status;
    const resolver = report.resolver;
    const tree = report.tree;
    if (!tree) {
      return null;
    }

    const adminLog = await prisma.adminLogAction.findFirst({
      where: { action: `REPORT_RESOLUTION_${reportId}` },
      select: { reason: true },
      orderBy: { createdAt: "asc" },
    });

    return {
      reportId: report.id,
      resolution: status,
      resolver,
      notes: adminLog?.reason ?? "",
      treeId: tree.id,
      treeIsAuthentic: tree.isAuthentic,
      treeArchivedAt: tree.archivedAt,
    };
  }

  async function settleLegacyResolvedReport(
    reportId: string,
    notes: string,
    now: Date,
  ): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    treeWasAuthentic: boolean;
  }> | null> {
    return runSerializable<Readonly<{
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      notes: string;
      treeId: string;
      treeWasAuthentic: boolean;
    }> | null>(async (tx) => {
      const report = await tx.treeReport.findUnique({
        where: { id: reportId },
        select: {
          id: true,
          status: true,
          resolver: true,
          reporterId: true,
          reporter: { select: { policingPoints: true } },
          tree: {
            select: {
              id: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              rewardClaimed: true,
              planter: { select: { points: true } },
              verifications: {
                select: {
                  id: true,
                  verifierId: true,
                  treeIsAuthentic: true,
                  rewardClaimed: true,
                  verifier: { select: { points: true } },
                },
                orderBy: { id: "asc" },
              },
            },
          },
        },
      });
      if (
        !report ||
        report.status === "PENDING" ||
        report.resolver === null
      ) {
        return null;
      }
      const tree = report.tree;
      if (!tree) {
        return null;
      }

      const existingLog = await tx.adminLogAction.findFirst({
        where: { action: `REPORT_RESOLUTION_${reportId}` },
        select: { reason: true },
        orderBy: { createdAt: "asc" },
      });
      if (existingLog) {
        return {
          reportId: report.id,
          resolution: report.status,
          resolver: report.resolver,
          notes: notes || existingLog.reason,
          treeId: tree.id,
          treeWasAuthentic:
            report.status === "AGREED"
              ? !tree.isAuthentic
              : tree.isAuthentic,
        };
      }

      const rewards = await loadBountyRewards(tx, tree.localBountyId);
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: report.reporter.policingPoints,
        },
        tree: {
          id: tree.id,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt,
          planterId: tree.planterId,
          planterPoints: tree.planter.points,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: rewards.get(tree.planterId) ?? null,
        },
        verifications: tree.verifications.map((verification) => ({
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          rewardClaimed: verification.rewardClaimed,
          verifierPoints: verification.verifier.points,
          bountyReward: rewards.get(verification.verifierId) ?? null,
        })),
      };
      const plan = planReportResolution(
        snapshot,
        report.status,
        report.resolver,
        notes,
        now,
      );

      await applyTreePatch(tx, plan.treeId, plan.treePatch, now);
      await applyUserPoints(tx, plan.userPoints);
      await applyVerifierRewards(tx, plan.verifierRewards, now);
      await applyBountyRewards(tx, plan.bountyRewards, now);
      await tx.adminLogAction.create({
        data: {
          action: plan.adminLog.action,
          reason: plan.adminLog.reason,
          admin: plan.adminLog.admin,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return {
        reportId: report.id,
        resolution: report.status,
        resolver: report.resolver,
        notes,
        treeId: tree.id,
        treeWasAuthentic: tree.isAuthentic,
      };
    });
  }

  return {
    lifecycle: {
      createTree,
      editTreeInfo,
      getEvidenceAuthSnapshot,
      addEvidence,
      deleteEvidence,
      submitVerification,
    },
    policing: {
      createReport,
      resolveReport,
    },
    workers: {
      completeVerification,
      archiveOutdated,
      getPlantedTree,
      getUpdatedTree,
      getEvidence,
      getVerification,
      getReportContext,
      getReportResolutionContext,
      settleLegacyResolvedReport,
    },
  };
}

export function createInngestTreeEvents(
  send: (event: TreeEvent) => Promise<unknown>,
): TreeEventPort {
  return {
    async send(event: TreeEvent): Promise<void> {
      await send(event);
    },
  };
}

export type InngestStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(id: string, payload: TreeEvent): Promise<unknown>;
};

type InngestRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: TreeEvent): Promise<unknown>;
};

export function createInngestTreeStepPort(
  step: InngestStepLike,
): TreeStepPort {
  const runtime = step as InngestRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: TreeEvent): Promise<void> {
      await runtime.sendEvent(stepId, event);
    },
  };
}
