import {
  Prisma,
  type PrismaClient,
} from "@/generated/prisma/client";
import { trustTierConfig, verificationV2Config } from "@/config/rules";

import {
  computeEffectiveStake,
  computeSurvivalWindow,
  planMilestoneSettlement,
} from "../rules";
import type {
  ExpireAiRejectedResult,
  ExpireStaleJuryResult,
  EscalateUnverifiedResult,
  MilestoneScreenApplyResult,
  MilestoneScreeningContext,
  MilestoneSettlementSnapshot,
  MilestoneStage,
  OpenSurvivalWindowsResult,
  TreeWorkerStorePort,
} from "../types";
import { applyMilestoneSettlementPlan } from "./milestone-settlement";
import {
  getOpenEpochId,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "./shared";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function priorStagesForStage(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

export function createWorkersV2Store(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeWorkerStorePort,
  | "loadMilestoneForScreening"
  | "applyMilestoneScreen"
  | "escalateUnverifiedMilestones"
  | "openSurvivalWindows"
  | "expireStaleJuryAssignments"
  | "expireAiRejectedMilestones"
  | "escalateTimedOutDisputes"
> {
  async function loadMilestoneForScreening(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null> {
    const milestone = await prisma.treeMilestone.findUnique({
      where: { id: milestoneId },
      select: {
        id: true,
        treeId: true,
        stage: true,
        status: true,
        aiSummary: true,
        tree: {
          select: {
            id: true,
            code: true,
            latitude: true,
            longitude: true,
          },
        },
        media: {
          where: {
            type: "IMAGE",
            ...(mediaId !== undefined ? { id: mediaId } : {}),
          },
          orderBy: { id: "asc" },
          select: { url: true, exifStatus: true },
        },
      },
    });
    if (!milestone || !milestone.tree) {
      return null;
    }
    const priorImageUrls: string[] = [];
    const priorStages = priorStagesForStage(milestone.stage);
    if (priorStages.length > 0) {
      const priorMilestones = await prisma.treeMilestone.findMany({
        where: {
          treeId: milestone.tree.id,
          status: "VERIFIED_AUTHENTIC",
          stage: { in: priorStages },
        },
        orderBy: { createdAt: "asc" },
        select: {
          media: {
            where: { type: "IMAGE" },
            orderBy: { id: "asc" },
            select: { url: true },
          },
        },
      });
      for (const prior of priorMilestones) {
        for (const item of prior.media) {
          priorImageUrls.push(item.url);
        }
      }
    }
    return {
      milestoneId: milestone.id,
      treeId: milestone.tree.id,
      stage: milestone.stage,
      status: milestone.status,
      code: milestone.tree.code,
      latitude: milestone.tree.latitude,
      longitude: milestone.tree.longitude,
      exifStatus: milestone.media[0]?.exifStatus ?? "UNKNOWN",
      imageUrls: milestone.media.map((item) => item.url),
      priorImageUrls,
      aiSummary: milestone.aiSummary,
    };
  }

  async function applyMilestoneScreen(
    milestoneId: string,
    result: {
      route: "AI_REJECTED" | "OPEN_LOCAL";
      verdict:
        | "PASS"
        | "NEEDS_REVIEW"
        | "REJECT"
        | "ERROR";
      confidence: number | null;
      summary: string;
      rawSignals?: unknown;
    },
    now: Date,
    mediaId?: string,
  ): Promise<MilestoneScreenApplyResult> {
    return runSerializable<MilestoneScreenApplyResult>(async (tx) => {
      const milestone = await tx.treeMilestone.findUnique({
        where: { id: milestoneId },
        select: {
          id: true,
          stage: true,
          status: true,
          openedLocalAt: true,
          tree: { select: { id: true, status: true } },
        },
      });
      if (
        !milestone ||
        !milestone.tree ||
        milestone.status !== "AI_SCREENING"
      ) {
        return { outcome: "ignored" };
      }
      const matchingImages = await tx.media.count({
        where: {
          milestoneId: milestone.id,
          type: "IMAGE",
          ...(mediaId !== undefined ? { id: mediaId } : {}),
        },
      });
      if (matchingImages === 0) {
        return { outcome: "ignored" };
      }
      const rejected = result.route === "AI_REJECTED";
      const data: Prisma.TreeMilestoneUpdateManyMutationInput = {
        status: rejected ? "AI_REJECTED" : "OPEN_LOCAL",
        aiVerdict: result.verdict,
        aiConfidence: result.confidence,
        aiSummary: result.summary,
        rejectedAt: rejected ? now : null,
        updatedAt: now,
      };
      if (rejected) {
        data.openedLocalAt = milestone.openedLocalAt;
      } else {
        data.openedLocalAt = now;
      }
      if (result.rawSignals !== undefined) {
        data.aiRawSignals =
          result.rawSignals === null
            ? Prisma.JsonNull
            : (result.rawSignals as Prisma.InputJsonValue);
      }
      const updated = await tx.treeMilestone.updateMany({
        where: { id: milestone.id, status: "AI_SCREENING" },
        data,
      });
      if (updated.count !== 1) {
        return { outcome: "ignored" };
      }
      let nextTreeStatus = milestone.tree.status;
      if (milestone.stage === "PLANTING") {
        if (rejected) {
          nextTreeStatus = "PLANTED";
        } else if (
          milestone.tree.status === "PLANTED" ||
          milestone.tree.status === "LISTED"
        ) {
          nextTreeStatus = "LISTED";
        }
      }
      await tx.tree.updateMany({
        where: { id: milestone.tree.id },
        data: { status: nextTreeStatus, updatedAt: now },
      });
      return { outcome: rejected ? "ai_rejected" : "open_local" };
    });
  }

  async function escalateUnverifiedMilestones(
    now: Date,
  ): Promise<EscalateUnverifiedResult> {
    return runSerializable<EscalateUnverifiedResult>(async (tx) => {
      const cutoff = new Date(
        now.getTime() -
          verificationV2Config.localVerificationWindowDays * DAY_MS,
      );
      const updated = await tx.treeMilestone.updateMany({
        where: {
          status: "OPEN_LOCAL",
          openedLocalAt: { lte: cutoff },
          tree: { status: { not: "FLAGGED" } },
        },
        data: {
          status: "OPEN_JURY",
          escalatedJuryAt: now,
          updatedAt: now,
        },
      });
      return { escalatedCount: updated.count };
    });
  }

  async function openSurvivalWindows(
    now: Date,
  ): Promise<OpenSurvivalWindowsResult> {
    return runSerializable<OpenSurvivalWindowsResult>(async (tx) => {
      let openedCount = 0;
      let expiredDeadCount = 0;
      const trees = await tx.tree.findMany({
        where: {
          status: "ESTABLISHED",
          isAuthentic: true,
          archivedAt: null,
          dateVerified: { not: null },
          milestones: {
            some: { legacyGrandfathered: false },
            none: { legacyGrandfathered: true },
          },
        },
        select: {
          id: true,
          dateVerified: true,
          milestones: {
            select: {
              id: true,
              stage: true,
              status: true,
              windowClosesAt: true,
              legacyGrandfathered: true,
            },
          },
        },
      });
      for (const tree of trees) {
        if (tree.dateVerified === null) {
          continue;
        }
        if (tree.milestones.some((milestone) => milestone.legacyGrandfathered)) {
          continue;
        }
        const anchor = tree.dateVerified;
        const loadMilestones = () =>
          tx.treeMilestone.findMany({
            where: { treeId: tree.id },
            select: {
              id: true,
              stage: true,
              status: true,
              windowClosesAt: true,
            },
          });
        const createWindow = async (
          stage: "SURVIVAL_90D" | "SURVIVAL_365D",
          window: { opensAt: Date; closesAt: Date },
        ): Promise<void> => {
          const expired = now.getTime() > window.closesAt.getTime();
          await tx.treeMilestone.create({
            data: {
              treeId: tree.id,
              stage,
              status: expired ? "EXPIRED_DEAD" : "AWAITING_EVIDENCE",
              windowOpensAt: window.opensAt,
              windowClosesAt: window.closesAt,
              createdAt: now,
              updatedAt: now,
            },
            select: { id: true },
          });
          if (expired) {
            expiredDeadCount += 1;
          } else {
            openedCount += 1;
          }
        };
        const expireIfOverdue = async (
          milestone: { id: string; status: string; windowClosesAt: Date | null },
        ): Promise<boolean> => {
          if (
            (milestone.status === "AWAITING_EVIDENCE" ||
              milestone.status === "AI_REJECTED") &&
            milestone.windowClosesAt !== null &&
            now.getTime() > milestone.windowClosesAt.getTime()
          ) {
            const updated = await tx.treeMilestone.updateMany({
              where: { id: milestone.id, status: milestone.status },
              data: { status: "EXPIRED_DEAD", updatedAt: now },
            });
            if (updated.count !== 1) {
              return false;
            }
            expiredDeadCount += 1;
            return true;
          }
          return false;
        };

        let milestones = await loadMilestones();
        let survival90 = milestones.find(
          (milestone) => milestone.stage === "SURVIVAL_90D",
        );
        const window90 = computeSurvivalWindow(anchor, "SURVIVAL_90D");
        if (!survival90) {
          if (now.getTime() >= window90.opensAt.getTime()) {
            await createWindow("SURVIVAL_90D", window90);
            milestones = await loadMilestones();
            survival90 = milestones.find(
              (milestone) => milestone.stage === "SURVIVAL_90D",
            );
          }
        } else if (await expireIfOverdue(survival90)) {
          milestones = await loadMilestones();
          survival90 = milestones.find(
            (milestone) => milestone.stage === "SURVIVAL_90D",
          );
        }
        if (!survival90 || survival90.status !== "VERIFIED_AUTHENTIC") {
          continue;
        }
        const survival365 = milestones.find(
          (milestone) => milestone.stage === "SURVIVAL_365D",
        );
        const window365 = computeSurvivalWindow(anchor, "SURVIVAL_365D");
        if (!survival365) {
          if (now.getTime() >= window365.opensAt.getTime()) {
            await createWindow("SURVIVAL_365D", window365);
          }
        } else {
          await expireIfOverdue(survival365);
        }
      }
      return { openedCount, expiredDeadCount };
    });
  }

  async function expireStaleJuryAssignments(
    now: Date,
  ): Promise<ExpireStaleJuryResult> {
    return runSerializable<ExpireStaleJuryResult>(async (tx) => {
      const updated = await tx.juryAssignment.updateMany({
        where: { status: "ASSIGNED", expiresAt: { lte: now } },
        data: { status: "EXPIRED", updatedAt: now },
      });
      const expiredPanelAssignments =
        await tx.disputePanelAssignment.updateMany({
          where: { status: "ASSIGNED", expiresAt: { lte: now } },
          data: { status: "EXPIRED", updatedAt: now },
        });
      return { expiredCount: updated.count + expiredPanelAssignments.count };
    });
  }

  async function expireAiRejectedMilestones(
    now: Date,
  ): Promise<ExpireAiRejectedResult> {
    return runSerializable<ExpireAiRejectedResult>(async (tx) => {
      const graceCutoff = new Date(
        now.getTime() -
          verificationV2Config.aiRejectGraceHours * HOUR_MS,
      );
      let expiredFakeCount = 0;
      let expiredUnresolvedCount = 0;

      const screeningCutoff = new Date(now.getTime() - HOUR_MS);
      const stalledScreening = await tx.treeMilestone.findMany({
        where: {
          status: "AI_SCREENING",
          updatedAt: { lte: screeningCutoff },
          tree: { status: { not: "FLAGGED" } },
        },
        select: { id: true },
        take: 100,
      });
      for (const milestone of stalledScreening) {
        await tx.treeMilestone.updateMany({
          where: { id: milestone.id, status: "AI_SCREENING" },
          data: {
            status: "OPEN_LOCAL",
            openedLocalAt: now,
            aiVerdict: "ERROR",
            updatedAt: now,
          },
        });
      }

      const rejected = await tx.treeMilestone.findMany({
        where: {
          status: "AI_REJECTED",
          OR: [
            { rejectedAt: { lte: graceCutoff } },
            { rejectedAt: null, updatedAt: { lte: graceCutoff } },
          ],
          tree: { status: { not: "FLAGGED" } },
        },
        select: {
          id: true,
          treeId: true,
          stage: true,
          stakeDebited: true,
          tree: {
            select: {
              id: true,
              planterId: true,
              status: true,
              isAuthentic: true,
              dateVerified: true,
              localBountyId: true,
              localBounty: { select: { mode: true } },
              planter: {
                select: {
                  points: true,
                  trustTier: true,
                  referrer: true,
                  referralActivatedAt: true,
                  referralSurvivalBonusAt: true,
                },
              },
            },
          },
          verifications: {
            select: {
              id: true,
              verifierId: true,
              treeIsAuthentic: true,
              channel: true,
              rewardSettled: true,
              stakeDebited: true,
              verifier: { select: { points: true } },
            },
          },
        },
        take: 100,
      });
      for (const milestone of rejected) {
        if (!milestone.tree) {
          continue;
        }
        const tree = milestone.tree;
        const rewards = await loadBountyRewards(tx, tree.localBountyId);
        const trancheRewards = await loadBountyTrancheRewards(
          tx,
          tree.localBountyId,
          milestone.stage,
        );
        const openEpochId = await getOpenEpochId(tx);
        const planterReward =
          tree.localBountyId !== null
            ? rewards.get(tree.planterId)
            : undefined;
        const planterTranche =
          tree.localBountyId !== null
            ? trancheRewards.get(tree.planterId)
            : undefined;
        const snapshot: MilestoneSettlementSnapshot = {
          openEpochId,
          milestone: {
            id: milestone.id,
            treeId: milestone.treeId,
            stage: milestone.stage,
            status: "VERIFIED_FAKE",
            stakeDebited: milestone.stakeDebited ?? null,
          },
          tree: {
            id: tree.id,
            planterId: tree.planterId,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            dateVerified: tree.dateVerified,
            localBountyId: tree.localBountyId,
            bountyMode: tree.localBounty?.mode ?? null,
            planterPoints: tree.planter.points,
            planterTrustTier: tree.planter.trustTier,
            planterReferrer: tree.planter.referrer,
            planterReferralActivatedAt:
              tree.planter.referralActivatedAt ?? null,
            planterReferralSurvivalBonusAt:
              tree.planter.referralSurvivalBonusAt ?? null,
            planterBountyReward: planterReward
              ? { isClaimed: planterReward.isClaimed }
              : null,
            planterTrancheReward: planterTranche
              ? { isClaimed: planterTranche.isClaimed }
              : null,
          },
          verifications: milestone.verifications.map((verification) => {
            const reward =
              tree.localBountyId !== null
                ? rewards.get(verification.verifierId)
                : undefined;
            const tranche =
              tree.localBountyId !== null
                ? trancheRewards.get(verification.verifierId)
                : undefined;
            return {
              ...verification,
              verifierPoints: verification.verifier.points,
              bountyReward: reward ? { isClaimed: reward.isClaimed } : null,
              trancheReward: tranche
                ? { isClaimed: tranche.isClaimed }
                : null,
            };
          }),
        };
        const plan = planMilestoneSettlement(snapshot, now);
        const updated = await tx.treeMilestone.updateMany({
          where: { id: milestone.id, status: "AI_REJECTED" },
          data: {
            status: "VERIFIED_FAKE",
            verifiedAt: plan.milestonePatch.verifiedAt,
            updatedAt: now,
          },
        });
        if (updated.count !== 1) {
          continue;
        }
        await applyMilestoneSettlementPlan(tx, plan, snapshot, now);
        expiredFakeCount += 1;
      }

      const unresolvedCutoff = new Date(
        now.getTime() -
          verificationV2Config.unresolvedJuryExpiryDays * DAY_MS,
      );
      const unresolved = await tx.treeMilestone.findMany({
        where: {
          status: "OPEN_JURY",
          OR: [
            { escalatedJuryAt: { lte: unresolvedCutoff } },
            { escalatedJuryAt: null, updatedAt: { lte: unresolvedCutoff } },
          ],
          tree: { status: { not: "FLAGGED" } },
        },
        select: {
          id: true,
          treeId: true,
          stage: true,
          stakeDebited: true,
          tree: {
            select: {
              planterId: true,
              planter: { select: { trustTier: true } },
            },
          },
          verifications: {
            where: { rewardSettled: false },
            select: { id: true, verifierId: true, stakeDebited: true },
          },
        },
        take: 100,
      });
      for (const milestone of unresolved) {
        if (!milestone.tree) {
          continue;
        }
        const updated = await tx.treeMilestone.updateMany({
          where: { id: milestone.id, status: "OPEN_JURY" },
          data: { status: "EXPIRED_UNRESOLVED", updatedAt: now },
        });
        if (updated.count !== 1) {
          continue;
        }
        if (milestone.stage === "PLANTING") {
          const refund =
            milestone.stakeDebited ??
            computeEffectiveStake(
              trustTierConfig.baseStakes.PLANTING,
              milestone.tree.planter.trustTier ?? "SEEDLING",
            );
          if (refund > 0) {
            await tx.user.updateMany({
              where: { id: milestone.tree.planterId },
              data: { points: { increment: refund } },
            });
          }
          await tx.tree.updateMany({
            where: { id: milestone.treeId, archivedAt: null },
            data: { archivedAt: now, updatedAt: now },
          });
        }
        for (const verification of milestone.verifications ?? []) {
          const settled = await tx.milestoneVerification.updateMany({
            where: { id: verification.id, rewardSettled: false },
            data: { rewardSettled: true, updatedAt: now },
          });
          if (settled.count !== 1) {
            continue;
          }
          if (verification.stakeDebited > 0) {
            await tx.user.updateMany({
              where: { id: verification.verifierId },
              data: { points: { increment: verification.stakeDebited } },
            });
          }
        }
        await tx.juryAssignment.updateMany({
          where: { milestoneId: milestone.id, status: "ASSIGNED" },
          data: { status: "EXPIRED", updatedAt: now },
        });
        expiredUnresolvedCount += 1;
      }

      return { expiredFakeCount, expiredUnresolvedCount };
    });
  }

  async function escalateTimedOutDisputes(
    now: Date,
  ): Promise<{ escalatedCount: number }> {
    return runSerializable<{ escalatedCount: number }>(async (tx) => {
      const cutoff = new Date(
        now.getTime() -
          verificationV2Config.disputePanelTimeoutHours * HOUR_MS,
      );
      const updated = await tx.treeReport.updateMany({
        where: {
          status: "PENDING",
          escalatedToAdmin: false,
          createdAt: { lte: cutoff },
        },
        data: {
          escalatedToAdmin: true,
          updatedAt: now,
        },
      });
      await tx.disputePanelAssignment.updateMany({
        where: {
          status: "ASSIGNED",
          report: { status: "PENDING", createdAt: { lte: cutoff } },
        },
        data: { status: "EXPIRED", updatedAt: now },
      });
      return { escalatedCount: updated.count };
    });
  }

  return {
    loadMilestoneForScreening,
    applyMilestoneScreen,
    escalateUnverifiedMilestones,
    openSurvivalWindows,
    expireStaleJuryAssignments,
    expireAiRejectedMilestones,
    escalateTimedOutDisputes,
  };
}
