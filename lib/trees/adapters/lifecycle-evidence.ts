import { Prisma } from "@/generated/prisma/client";
import { treeLogicConfig } from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  EDITABLE_TREE_STATUSES,
  checkVerificationComplete,
  getTreeEvidenceAuthorization,
  matchesTreeCode,
} from "../rules";
import type {
  MediaType,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import {
  failure,
  isEditableStatus,
  isVerifiableStatus,
  type SerializableRunner,
} from "./shared";

const MILESTONE_EDITABLE_STATUSES = [
  "AWAITING_EVIDENCE",
  "AI_SCREENING",
  "OPEN_LOCAL",
] as const;

function isEditableMilestoneStatus(status: string): boolean {
  return (MILESTONE_EDITABLE_STATUSES as readonly string[]).includes(status);
}

export function createLifecycleEvidenceStore(
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  "addEvidence" | "deleteEvidence" | "submitVerification"
> {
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

        const milestoneCount = await tx.treeMilestone.count({
          where: { treeId: tree.id },
        });
        if (milestoneCount > 0) {
          if (input.type === "IMAGE") {
            return failure(
              "verification_v2_required",
              409,
              "Upload photo evidence through the active milestone",
            );
          }
          const planting = await tx.treeMilestone.findFirst({
            where: { treeId: tree.id, stage: "PLANTING" },
            select: { id: true, status: true },
          });
          if (
            !planting ||
            planting.status !== "AWAITING_EVIDENCE" ||
            (await tx.milestoneVerification.count({
              where: { milestoneId: planting.id },
            })) > 0
          ) {
            return failure("tree_not_editable", 409, "Tree is not editable");
          }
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
          data:
            milestoneCount > 0
              ? { updatedAt: now }
              : { status: "LISTED", updatedAt: now },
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
          milestoneId: true,
          milestone: {
            select: {
              id: true,
              stage: true,
              status: true,
              windowClosesAt: true,
            },
          },
          tree: {
            select: {
              id: true,
              planterId: true,
              status: true,
              archivedAt: true,
              _count: { select: { milestones: true } },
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

      const milestoneCount = tree._count?.milestones ?? 0;
      if (milestoneCount === 0) {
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
      }

      if (tree.archivedAt !== null || tree.status === "FLAGGED") {
        return failure("tree_not_editable", 409, "Tree is not editable");
      }

      if (item.milestoneId != null) {
        const milestone = item.milestone;
        if (
          !milestone ||
          !isEditableMilestoneStatus(milestone.status) ||
          (milestone.windowClosesAt != null &&
            now.getTime() > milestone.windowClosesAt.getTime())
        ) {
          return failure(
            "milestone_not_editable",
            409,
            "Milestone is not editable",
          );
        }
        if (
          (await tx.milestoneVerification.count({
            where: { milestoneId: milestone.id },
          })) > 0 ||
          (await tx.juryAssignment.count({
            where: {
              milestoneId: milestone.id,
              status: "ASSIGNED",
              expiresAt: { gt: now },
            },
          })) > 0
        ) {
          return failure(
            "milestone_not_editable",
            409,
            "Milestone is not editable",
          );
        }

        const deleted = await tx.media.deleteMany({
          where: {
            id: item.id,
            treeId: tree.id,
            milestoneId: milestone.id,
          },
        });
        if (deleted.count !== 1) {
          return failure(
            "milestone_not_editable",
            409,
            "Milestone is not editable",
          );
        }

        if (item.type === "IMAGE") {
          const remainingImages = await tx.media.count({
            where: { milestoneId: milestone.id, type: "IMAGE" },
          });
          if (remainingImages === 0) {
            const resetMilestone = await tx.treeMilestone.updateMany({
              where: {
                id: milestone.id,
                status: { in: [...MILESTONE_EDITABLE_STATUSES] },
              },
              data: {
                status: "AWAITING_EVIDENCE",
                openedLocalAt: null,
                aiVerdict: null,
                aiConfidence: null,
                aiSummary: null,
                aiRawSignals: Prisma.JsonNull,
                updatedAt: now,
              },
            });
            if (resetMilestone.count !== 1) {
              throw new Error(
                "Milestone status changed during evidence deletion",
              );
            }
            if (milestone.stage === "PLANTING" && tree.status === "LISTED") {
              await tx.tree.updateMany({
                where: { id: tree.id, status: "LISTED" },
                data: { status: "PLANTED", updatedAt: now },
              });
            }
          }
        }
      } else {
        if (!isEditableStatus(tree.status)) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }
        const planting = await tx.treeMilestone.findFirst({
          where: { treeId: tree.id, stage: "PLANTING" },
          select: { id: true, status: true },
        });
        if (planting) {
          const hasVerification =
            (await tx.milestoneVerification.count({
              where: { milestoneId: planting.id },
            })) > 0;
          if (planting.status === "OPEN_JURY" || hasVerification) {
            return failure("tree_not_editable", 409, "Tree is not editable");
          }
        }
        const deleted = await tx.media.deleteMany({
          where: {
            id: item.id,
            treeId: tree.id,
            milestoneId: null,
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
            localBounty: { select: { creatorId: true } },
          },
        });
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        const milestoneCount = await tx.treeMilestone.count({
          where: { treeId: tree.id },
        });
        if (milestoneCount > 0) {
          return failure(
            "verification_v2_required",
            409,
            "Use v2 local or jury verification for this tree",
          );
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
        if (tree.localBounty?.creatorId === input.callerId) {
          return failure(
            "forbidden",
            403,
            "Local bounty creators cannot verify trees in their own bounty",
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

  return { addEvidence, deleteEvidence, submitVerification };
}
