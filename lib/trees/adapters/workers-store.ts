import { subMonths } from "date-fns";

import { MONTHS_BEFORE_TREES_ARCHIVE } from "@/config/rules";
import type { PrismaClient } from "@/generated/prisma/client";

import { EDITABLE_TREE_STATUSES, planVerificationMaturity } from "../rules";
import type {
  MediaType,
  TreeStatus,
  TreeWorkerStorePort,
  VerificationCompletedStoreResult,
  VerificationMaturitySnapshot,
} from "../types";
import { sweepArchivedTreeAdoptionRewards } from "./adoption-settlement";
import {
  applyBountyRewards,
  applyUserPoints,
  applyVerifierRewards,
  loadBountyRewards,
  type SerializableRunner,
} from "./shared";
import { createWorkersSettlementStore } from "./workers-settlement";

export function createWorkersStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeWorkerStorePort,
  | "completeVerification"
  | "archiveOutdated"
  | "getPlantedTree"
  | "getUpdatedTree"
  | "getEvidence"
  | "getVerification"
  | "getReportContext"
  | "getReportResolutionContext"
  | "settleLegacyResolvedReport"
> {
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
            planter: { select: { points: true } },
            localBountyId: true,
            localBounty: { select: { mode: true } },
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
                verifier: { select: { points: true } },
              },
              orderBy: { id: "asc" },
            },
          },
        });
        if (!tree) {
          return { outcome: "ignored" as const };
        }
        const milestoneCount = await tx.treeMilestone.count({
          where: { treeId: tree.id },
        });
        if (milestoneCount > 0) {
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
            planterPoints: tree.planter?.points ?? 0,
            localBountyId: tree.localBountyId,
            bountyMode: tree.localBounty?.mode ?? null,
            rewardClaimed: tree.rewardClaimed,
            mediaEvidence: evidence,
            planterBountyReward: rewards.get(tree.planterId) ?? null,
          },
          verifications: tree.verifications.map((verification) => ({
            id: verification.id,
            verifierId: verification.verifierId,
            treeIsAuthentic: verification.treeIsAuthentic,
            rewardClaimed: verification.rewardClaimed,
            verifierPoints: verification.verifier?.points ?? 0,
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
      const where = {
        archivedAt: null,
        updatedAt: { lt: cutoff },
        AND: [
          {
            reports: { none: { status: "PENDING" as const } },
          },
          {
            milestones: {
              none: {
                status: {
                  in: [
                    "AI_SCREENING" as const,
                    "AI_PENDING_RETRY" as const,
                    "OPEN_JURY" as const,
                  ],
                },
              },
            },
          },
          {
            OR: [
              { status: { in: [...EDITABLE_TREE_STATUSES] } },
              { status: "MATURED" as const, isAuthentic: false },
            ],
          },
        ],
      };
      const result = await tx.tree.updateMany({
        where,
        data: { archivedAt: now, updatedAt: now },
      });
      if (result.count > 0) {
        await sweepArchivedTreeAdoptionRewards(tx, { now });
      }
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
        reports: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            report: true,
            reporter: { select: { username: true } },
          },
        },
      },
    });
    const report = tree?.reports[0];
    if (!tree || !report) {
      return null;
    }
    return {
      reportId: report.id,
      treeId: tree.id,
      report: report.report,
      reporterUsername: report.reporter.username,
      treeIsAuthentic: tree.isAuthentic,
    };
  }

  return {
    completeVerification,
    archiveOutdated,
    getPlantedTree,
    getUpdatedTree,
    getEvidence,
    getVerification,
    getReportContext,
    ...createWorkersSettlementStore(prisma, runSerializable),
  };
}
