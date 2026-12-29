import { verificationV2Config } from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import { evaluatePanelistCollusion } from "../../rules";
import type {
  DisputePanelAssignmentDto,
  TreePolicingStorePort,
  TreeResult,
} from "../../types";
import { failure, type SerializableRunner } from "../shared";
import { dedupeUrls, loadEligiblePanelist } from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export function createDisputePanelStore(
  runSerializable: SerializableRunner,
): Pick<
  TreePolicingStorePort,
  "claimNextDisputePanelAssignment" | "releaseDisputePanelAssignment"
> {
  async function claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    try {
      return await runSerializable<TreeResult<DisputePanelAssignmentDto>>(
        async (tx) => {
          const eligibility = await loadEligiblePanelist(
            tx,
            input.panelistId,
            now,
          );
          if (!eligibility.ok) {
            return eligibility;
          }
          const user = eligibility.user;
          const existingAssignments = await tx.disputePanelAssignment.findMany({
            where: { panelistId: user.id },
            select: { reportId: true, status: true, expiresAt: true },
          });
          if (
            existingAssignments.some(
              (assignment) =>
                assignment.status === "ASSIGNED" &&
                assignment.expiresAt.getTime() > now.getTime(),
            )
          ) {
            return failure(
              "active_assignment_exists",
              409,
              "You already have an active dispute panel assignment",
            );
          }
          const previouslyAssignedReportIds = new Set(
            existingAssignments.map((assignment) => assignment.reportId),
          );
          const timeoutMs =
            verificationV2Config.disputePanelTimeoutHours * 60 * 60 * 1000;
          const cutoff = new Date(now.getTime() - timeoutMs);
          const reports = await tx.treeReport.findMany({
            where: {
              status: "PENDING",
              escalatedToAdmin: false,
              createdAt: { gt: cutoff },
            },
            orderBy: { createdAt: "asc" },
            take: 50,
            select: {
              id: true,
              reporterId: true,
              treeId: true,
              report: true,
              createdAt: true,
              reporter: {
                select: { username: true, referrer: true },
              },
              milestone: {
                select: {
                  stage: true,
                  media: {
                    where: { type: "IMAGE" },
                    select: { url: true },
                  },
                },
              },
              panelVotes: { select: { panelistId: true } },
              panelAssignments: {
                where: { status: "ASSIGNED", expiresAt: { gt: now } },
                select: { id: true },
              },
              tree: {
                select: {
                  planterId: true,
                  latitude: true,
                  longitude: true,
                  localBounty: { select: { creatorId: true } },
                  planter: { select: { username: true, referrer: true } },
                  mediaEvidence: {
                    where: { type: "IMAGE" },
                    select: { url: true },
                  },
                  verifications: { select: { verifierId: true } },
                },
              },
            },
          });
          const candidateTreeIds = [
            ...new Set(reports.map((report) => report.treeId)),
          ];
          const milestoneRows =
            candidateTreeIds.length === 0
              ? []
              : await tx.milestoneVerification.findMany({
                  where: {
                    verifierId: input.panelistId,
                    milestone: { treeId: { in: candidateTreeIds } },
                  },
                  select: { milestone: { select: { treeId: true } } },
                });
          const involvedMilestoneTrees = new Set(
            milestoneRows
              .map((row) => row.milestone?.treeId)
              .filter(
                (treeId): treeId is string => typeof treeId === "string",
              ),
          );
          const windowStart = new Date(now.getTime() - 30 * DAY_MS);
          const recentVerifications = await tx.milestoneVerification.findMany({
            where: {
              verifierId: input.panelistId,
              createdAt: { gte: windowStart },
            },
            select: {
              milestone: {
                select: { tree: { select: { planterId: true } } },
              },
            },
          });
          const pairwiseByPlanter = new Map<string, number>();
          for (const row of recentVerifications) {
            const planterId = row.milestone?.tree?.planterId;
            if (typeof planterId !== "string") {
              continue;
            }
            pairwiseByPlanter.set(
              planterId,
              (pairwiseByPlanter.get(planterId) ?? 0) + 1,
            );
          }
          const report = reports.find((candidate) => {
            if (!candidate.tree) {
              return false;
            }
            if (previouslyAssignedReportIds.has(candidate.id)) {
              return false;
            }
            if (
              candidate.createdAt.getTime() + timeoutMs <=
              now.getTime()
            ) {
              return false;
            }
            if (candidate.reporterId === input.panelistId) {
              return false;
            }
            if (candidate.tree.planterId === input.panelistId) {
              return false;
            }
            if (
              candidate.tree.verifications.some(
                (verification) =>
                  verification.verifierId === input.panelistId,
              )
            ) {
              return false;
            }
            if (involvedMilestoneTrees.has(candidate.treeId)) {
              return false;
            }
            if (
              candidate.panelVotes.some(
                (vote) => vote.panelistId === input.panelistId,
              )
            ) {
              return false;
            }
            if (
              candidate.panelVotes.length +
                (candidate.panelAssignments ?? []).length >=
              verificationV2Config.disputePanelSize
            ) {
              return false;
            }
            const collusion = evaluatePanelistCollusion({
              panelistId: user.id,
              panelistUsername: user.username,
              panelistReferrer: user.referrer,
              tree: {
                planterId: candidate.tree.planterId,
                planterUsername: candidate.tree.planter.username,
                planterReferrer: candidate.tree.planter.referrer,
                localBounty: candidate.tree.localBounty
                  ? { creatorId: candidate.tree.localBounty.creatorId }
                  : null,
              },
              reporter: {
                id: candidate.reporterId,
                username: candidate.reporter.username,
                referrer: candidate.reporter.referrer,
              },
              pairwiseCount30d:
                pairwiseByPlanter.get(candidate.tree.planterId) ?? 0,
            });
            return collusion.ok;
          });
          if (!report || !report.tree) {
            return failure(
              "not_found",
              404,
              "No dispute panel cases available",
            );
          }
          const reportDueAt = new Date(report.createdAt.getTime() + timeoutMs);
          const expiresAt = new Date(
            Math.min(
              now.getTime() +
                verificationV2Config.juryAssignmentTtlMinutes * 60 * 1000,
              reportDueAt.getTime(),
            ),
          );
          const milestoneMediaUrls =
            report.milestone?.media.map((item) => item.url) ?? [];
          const treeMediaUrls = report.tree.mediaEvidence.map(
            (item) => item.url,
          );
          const mediaUrls = dedupeUrls(
            milestoneMediaUrls.length > 0
              ? milestoneMediaUrls
              : treeMediaUrls,
          );
          await tx.disputePanelAssignment.create({
            data: {
              reportId: report.id,
              panelistId: user.id,
              status: "ASSIGNED",
              assignedAt: now,
              expiresAt,
              createdAt: now,
              updatedAt: now,
            },
            select: { id: true },
          });
          return {
            ok: true as const,
            reportId: report.id,
            expiresAt,
            reportDueAt,
            treeId: report.treeId,
            reportText: report.report,
            milestoneStage: report.milestone?.stage ?? null,
            latitude: report.tree.latitude,
            longitude: report.tree.longitude,
            mediaUrls,
          };
        },
      );
    } catch (error) {
      if (isP2002Error(error)) {
        // disputePanelAssignment.create (@@unique([reportId, panelistId])) is the only unique-constrained write in this transaction.
        return failure(
          "active_assignment_exists",
          409,
          "You already have an active dispute panel assignment",
        );
      }
      throw error;
    }
  }

  async function releaseDisputePanelAssignment(
    input: { panelistId: string; reportId: string },
    now: Date,
  ): Promise<TreeResult<{ reportId: string }>> {
    return runSerializable<TreeResult<{ reportId: string }>>(async (tx) => {
      const assignment = await tx.disputePanelAssignment.findUnique({
        where: {
          reportId_panelistId: {
            reportId: input.reportId,
            panelistId: input.panelistId,
          },
        },
        select: { id: true, status: true },
      });
      if (!assignment) {
        return failure(
          "not_found",
          404,
          "Dispute panel assignment not found",
        );
      }
      if (assignment.status === "EXPIRED") {
        return { ok: true as const, reportId: input.reportId };
      }
      if (assignment.status !== "ASSIGNED") {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      const released = await tx.disputePanelAssignment.updateMany({
        where: { id: assignment.id, status: "ASSIGNED" },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (released.count !== 1) {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      return { ok: true as const, reportId: input.reportId };
    });
  }

  return { claimNextDisputePanelAssignment, releaseDisputePanelAssignment };
}
