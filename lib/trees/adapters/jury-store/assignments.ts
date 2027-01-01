import type { Prisma } from "@/generated/prisma/client";
import { trustTierConfig, verificationV2Config } from "@/config/rules";

import {
  computeEffectiveStake,
  evaluateCollusionGuards,
  readMatchesPriorLandmark,
} from "../../rules";
import type {
  ExifStatus,
  JuryAssignmentDto,
  MilestoneStage,
  TreeLifecycleStorePort,
  TreeResult,
} from "../../types";
import { failure, type SerializableRunner } from "../shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function priorStagesForStage(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

export function createJuryAssignmentStore(
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  "claimNextJuryAssignment" | "releaseJuryAssignment"
> {
  async function claimNextJuryAssignment(
    input: { stewardId: string; random: () => number },
    now: Date,
  ): Promise<TreeResult<JuryAssignmentDto>> {
    return runSerializable<TreeResult<JuryAssignmentDto>>(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.stewardId },
        select: {
          id: true,
          username: true,
          referrer: true,
          trustTier: true,
          stewardSuspendedUntil: true,
          points: true,
          collusionFlaggedUntil: true,
          collusionClusterKey: true,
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
          "Only active Stewards and Guardians can claim jury assignments",
        );
      }

      const activeAssigned = await tx.juryAssignment.count({
        where: {
          stewardId: user.id,
          status: "ASSIGNED",
          expiresAt: { gt: now },
        },
      });
      if (activeAssigned > 0) {
        return failure(
          "active_assignment_exists",
          409,
          "You already have an active jury assignment",
        );
      }

      const priorAssignments = await tx.juryAssignment.findMany({
        where: {
          stewardId: user.id,
          status: { in: ["ASSIGNED", "SUBMITTED"] },
        },
        select: { milestoneId: true, honeypotMilestoneId: true },
      });
      const assignedMilestoneIds = new Set<string>();
      for (const prior of priorAssignments) {
        if (prior.milestoneId !== null) {
          assignedMilestoneIds.add(prior.milestoneId);
        }
        if (prior.honeypotMilestoneId !== null) {
          assignedMilestoneIds.add(prior.honeypotMilestoneId);
        }
      }

      const windowStart = new Date(now.getTime() - 30 * DAY_MS);
      const recentVerifications = await tx.milestoneVerification.findMany({
        where: {
          verifierId: user.id,
          createdAt: { gte: windowStart },
        },
        select: {
          milestoneId: true,
          milestone: { select: { tree: { select: { planterId: true } } } },
        },
      });
      const votedMilestoneIds = new Set(
        recentVerifications.map((verification) => verification.milestoneId),
      );
      const pairwiseByPlanter = new Map<string, number>();
      for (const verification of recentVerifications) {
        const planterId = verification.milestone.tree.planterId;
        pairwiseByPlanter.set(
          planterId,
          (pairwiseByPlanter.get(planterId) ?? 0) + 1,
        );
      }
      const stewardFlagged =
        user.collusionFlaggedUntil !== null &&
        user.collusionFlaggedUntil !== undefined &&
        user.collusionFlaggedUntil.getTime() > now.getTime();
      const stewardClusterKey = stewardFlagged
        ? (user.collusionClusterKey ?? null)
        : null;
      const honeypotRate = stewardFlagged
        ? verificationV2Config.collusionFlaggedHoneypotRate
        : verificationV2Config.honeypotRate;
      const isCandidateEligible = (candidate: {
        tree: {
          planterId: string;
          planter: {
            username: string;
            referrer: string | null;
            collusionFlaggedUntil?: Date | null;
            collusionClusterKey?: string | null;
          };
          localBounty?: { creatorId: string } | null;
        };
      }): boolean => {
        if (candidate.tree.planterId === user.id) {
          return false;
        }
        if (candidate.tree.localBounty?.creatorId === user.id) {
          return false;
        }
        if (
          stewardClusterKey !== null &&
          candidate.tree.planter.collusionFlaggedUntil != null &&
          candidate.tree.planter.collusionFlaggedUntil.getTime() >
            now.getTime() &&
          candidate.tree.planter.collusionClusterKey === stewardClusterKey
        ) {
          return false;
        }
        const guard = evaluateCollusionGuards({
          planterId: candidate.tree.planterId,
          planterUsername: candidate.tree.planter.username,
          planterReferrer: candidate.tree.planter.referrer,
          verifierId: user.id,
          verifierUsername: user.username,
          verifierReferrer: user.referrer,
          pairwiseCount30d:
            pairwiseByPlanter.get(candidate.tree.planterId) ?? 0,
        });
        return guard.ok;
      };

      type Candidate = {
        id: string;
        treeId: string;
        stage: MilestoneStage;
        contestReason: string | null;
        aiUnverifiedFlag?: boolean | null;
        aiRawSignals?: Prisma.JsonValue | null;
        tree: {
          id: string;
          planterId: string;
          latitude: number;
          longitude: number;
          localBounty?: { creatorId: string } | null;
          planter: {
            username: string;
            referrer: string | null;
            collusionFlaggedUntil?: Date | null;
            collusionClusterKey?: string | null;
          };
        };
        media: Array<{
          url: string;
          exifStatus: ExifStatus;
          captureWarnings?: string[] | null;
          gpsAccuracyMeters?: number | null;
          isLandmarkPhoto?: boolean | null;
        }>;
      };
      let selected: Candidate | null = null;
      let isHoneypot = false;

      if (input.random() < honeypotRate) {
        const previousHoneypots = await tx.juryAssignment.findMany({
          where: { stewardId: user.id, isHoneypot: true },
          select: { honeypotMilestoneId: true },
        });
        const usedHoneypotIds = new Set(
          previousHoneypots
            .map((assignment) => assignment.honeypotMilestoneId)
            .filter((id): id is string => id !== null),
        );
        const honeypotWhere: Prisma.TreeMilestoneWhereInput = {
          status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
          media: { some: { type: "IMAGE" } },
          tree: {
            archivedAt: null,
            status: { not: "FLAGGED" },
            planterId: { not: user.id },
            OR: [
              { localBountyId: null },
              { localBounty: { is: { creatorId: { not: user.id } } } },
            ],
          },
        };
        const honeypotSelect = {
          id: true,
          treeId: true,
          stage: true,
          contestReason: true,
          aiUnverifiedFlag: true,
          aiRawSignals: true,
          tree: {
            select: {
              id: true,
              planterId: true,
              latitude: true,
              longitude: true,
              localBounty: { select: { creatorId: true } },
              planter: {
                select: {
                  username: true,
                  referrer: true,
                  collusionFlaggedUntil: true,
                  collusionClusterKey: true,
                },
              },
            },
          },
          media: {
            where: { type: "IMAGE" as const },
            orderBy: { id: "asc" as const },
            select: {
              url: true,
              exifStatus: true,
              captureWarnings: true,
              gpsAccuracyMeters: true,
              isLandmarkPhoto: true,
            },
          },
        } satisfies Prisma.TreeMilestoneSelect;
        const honeypotTotal = await tx.treeMilestone.count({
          where: honeypotWhere,
        });
        if (honeypotTotal > 0) {
          const pageSize = 25;
          const maxSkip = Math.max(0, honeypotTotal - pageSize);
          const skip =
            maxSkip > 0
              ? Math.min(
                  maxSkip,
                  Math.floor(input.random() * (maxSkip + 1)),
                )
              : 0;
          const eligibleHoneypotCandidates = async (
            candidates: Candidate[],
          ): Promise<Candidate[]> => {
            if (candidates.length === 0) {
              return [];
            }
            const honeypotVotes = await tx.milestoneVerification.findMany({
              where: {
                verifierId: user.id,
                milestoneId: {
                  in: candidates.map((candidate) => candidate.id),
                },
              },
              select: { milestoneId: true },
            });
            const votedIds = new Set(
              honeypotVotes.map((vote) => vote.milestoneId),
            );
            return candidates.filter(
              (candidate) =>
                !usedHoneypotIds.has(candidate.id) &&
                !assignedMilestoneIds.has(candidate.id) &&
                !votedIds.has(candidate.id) &&
                !votedMilestoneIds.has(candidate.id) &&
                isCandidateEligible(candidate),
            );
          };
          const pageCandidates = await tx.treeMilestone.findMany({
            where: honeypotWhere,
            orderBy: { id: "asc" },
            skip,
            take: pageSize,
            select: honeypotSelect,
          });
          let eligible = await eligibleHoneypotCandidates(pageCandidates);
          if (
            eligible.length === 0 &&
            (skip > 0 || honeypotTotal > pageSize)
          ) {
            const fallbackCandidates = await tx.treeMilestone.findMany({
              where: honeypotWhere,
              orderBy: { id: "asc" },
              skip: 0,
              take: 50,
              select: honeypotSelect,
            });
            eligible = await eligibleHoneypotCandidates(fallbackCandidates);
          }
          if (eligible.length > 0) {
            const index = Math.min(
              eligible.length - 1,
              Math.floor(input.random() * eligible.length),
            );
            selected = eligible[index] ?? null;
            isHoneypot = selected !== null;
          }
        }
      }

      if (!selected) {
        const candidates = await tx.treeMilestone.findMany({
          where: {
            status: "OPEN_JURY",
            tree: {
              archivedAt: null,
              status: { not: "FLAGGED" },
              planterId: { not: user.id },
              OR: [
                { localBountyId: null },
                { localBounty: { is: { creatorId: { not: user.id } } } },
              ],
            },
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: 100,
          select: {
            id: true,
            treeId: true,
            stage: true,
            contestReason: true,
            aiUnverifiedFlag: true,
            aiRawSignals: true,
            tree: {
              select: {
                id: true,
                planterId: true,
                latitude: true,
                longitude: true,
                localBounty: { select: { creatorId: true } },
                planter: {
                  select: {
                    username: true,
                    referrer: true,
                    collusionFlaggedUntil: true,
                    collusionClusterKey: true,
                  },
                },
              },
            },
            media: {
              where: { type: "IMAGE" },
              orderBy: { id: "asc" },
              select: {
                url: true,
                exifStatus: true,
                captureWarnings: true,
                gpsAccuracyMeters: true,
                isLandmarkPhoto: true,
              },
            },
          },
        });
        const openCandidateIds = candidates.map((candidate) => candidate.id);
        if (openCandidateIds.length > 0) {
          const openVotes = await tx.milestoneVerification.findMany({
            where: {
              verifierId: user.id,
              milestoneId: { in: openCandidateIds },
            },
            select: { milestoneId: true },
          });
          for (const vote of openVotes) {
            votedMilestoneIds.add(vote.milestoneId);
          }
        }
        for (const candidate of candidates) {
          if (
            votedMilestoneIds.has(candidate.id) ||
            assignedMilestoneIds.has(candidate.id) ||
            !isCandidateEligible(candidate)
          ) {
            continue;
          }
          const submittedCount = await tx.milestoneVerification.count({
            where: { milestoneId: candidate.id },
          });
          const activeAssignedCount = await tx.juryAssignment.count({
            where: {
              milestoneId: candidate.id,
              status: "ASSIGNED",
              expiresAt: { gt: now },
            },
          });
          if (
            submittedCount + activeAssignedCount <
            verificationV2Config.juryQuorumMaxVerifications
          ) {
            selected = candidate;
            break;
          }
        }
      }

      if (!selected) {
        return failure("not_found", 404, "No jury assignments available");
      }

      const stake = computeEffectiveStake(
        trustTierConfig.baseStakes.JURY_VERIFY,
        tier,
      );
      if (user.points < stake) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const expiresAt = new Date(
        now.getTime() +
          verificationV2Config.juryAssignmentTtlMinutes * MINUTE_MS,
      );
      const assignment = await tx.juryAssignment.create({
        data: {
          stewardId: user.id,
          milestoneId: isHoneypot ? null : selected.id,
          honeypotMilestoneId: isHoneypot ? selected.id : null,
          isHoneypot,
          status: "ASSIGNED",
          assignedAt: now,
          expiresAt,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      const stages = priorStagesForStage(selected.stage);
      const priorMediaUrls: string[] = [];
      if (stages.length > 0) {
        const priorMilestones = await tx.treeMilestone.findMany({
          where: {
            treeId: selected.treeId,
            status: "VERIFIED_AUTHENTIC",
            stage: { in: stages },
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
        for (const milestone of priorMilestones) {
          for (const item of milestone.media) {
            priorMediaUrls.push(item.url);
          }
        }
      }

      const captureWarnings = Array.from(
        new Set(
          selected.media.flatMap((item) => item.captureWarnings ?? []),
        ),
      );
      return {
        ok: true as const,
        assignmentId: assignment.id,
        stage: selected.stage,
        expiresAt,
        mediaUrls: selected.media.map((item) => item.url),
        priorMediaUrls,
        latitude: selected.tree.latitude,
        longitude: selected.tree.longitude,
        exifStatus: selected.media[0]?.exifStatus ?? "UNKNOWN",
        contestReason: selected.contestReason ?? null,
        aiUnverifiedFlag: selected.aiUnverifiedFlag === true,
        captureWarnings,
        gpsAccuracyMeters: selected.media[0]?.gpsAccuracyMeters ?? null,
        matchesPriorLandmark: readMatchesPriorLandmark(selected.aiRawSignals),
        hasLandmarkPhoto: selected.media.some(
          (item) => item.isLandmarkPhoto === true,
        ),
      };
    });
  }

  async function releaseJuryAssignment(
    input: { stewardId: string; assignmentId: string },
    now: Date,
  ): Promise<TreeResult<{ assignmentId: string }>> {
    return runSerializable<TreeResult<{ assignmentId: string }>>(
      async (tx) => {
        const assignment = await tx.juryAssignment.findUnique({
          where: { id: input.assignmentId },
          select: { id: true, stewardId: true, status: true },
        });
        if (!assignment) {
          return failure("not_found", 404, "Jury assignment not found");
        }
        if (assignment.stewardId !== input.stewardId) {
          return failure(
            "forbidden",
            403,
            "This jury assignment belongs to another steward",
          );
        }
        if (assignment.status !== "ASSIGNED") {
          return failure(
            "assignment_not_active",
            409,
            "This jury assignment is no longer active",
          );
        }
        const released = await tx.juryAssignment.updateMany({
          where: {
            id: assignment.id,
            stewardId: input.stewardId,
            status: "ASSIGNED",
          },
          data: { status: "EXPIRED", expiresAt: now, updatedAt: now },
        });
        if (released.count !== 1) {
          return failure(
            "assignment_not_active",
            409,
            "This jury assignment is no longer active",
          );
        }
        return { ok: true as const, assignmentId: assignment.id };
      },
    );
  }

  return { claimNextJuryAssignment, releaseJuryAssignment };
}
