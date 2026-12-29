import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  epochShareWeights,
  operationalPointsConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  checkMilestoneQuorum,
  computeEffectiveStake,
  computeSoftCappedRefill,
  computeTrustTier,
  evaluateCollusionGuards,
  evaluateHoneypotOutcome,
  planMilestoneSettlement,
} from "../rules";
import type {
  ExifStatus,
  JuryAssignmentDto,
  JuryVoteResult,
  MilestoneSettlementSnapshot,
  MilestoneStage,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import { applyMilestoneSettlementPlan } from "./milestone-settlement";
import {
  applyEpochShares,
  failure,
  getOpenEpochId,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "./shared";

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

export function createJuryStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  "claimNextJuryAssignment" | "submitJuryVote" | "releaseJuryAssignment"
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
      const isCandidateEligible = (candidate: {
        tree: {
          planterId: string;
          planter: { username: string; referrer: string | null };
          localBounty?: { creatorId: string } | null;
        };
      }): boolean => {
        if (candidate.tree.planterId === user.id) {
          return false;
        }
        if (candidate.tree.localBounty?.creatorId === user.id) {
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
        tree: {
          id: string;
          planterId: string;
          latitude: number;
          longitude: number;
          localBounty?: { creatorId: string } | null;
          planter: { username: string; referrer: string | null };
        };
        media: Array<{ url: string; exifStatus: ExifStatus }>;
      };
      let selected: Candidate | null = null;
      let isHoneypot = false;

      if (input.random() < verificationV2Config.honeypotRate) {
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
          tree: {
            select: {
              id: true,
              planterId: true,
              latitude: true,
              longitude: true,
              localBounty: { select: { creatorId: true } },
              planter: { select: { username: true, referrer: true } },
            },
          },
          media: {
            where: { type: "IMAGE" as const },
            orderBy: { id: "asc" as const },
            select: { url: true, exifStatus: true },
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
            tree: {
              select: {
                id: true,
                planterId: true,
                latitude: true,
                longitude: true,
                localBounty: { select: { creatorId: true } },
                planter: { select: { username: true, referrer: true } },
              },
            },
            media: {
              where: { type: "IMAGE" },
              orderBy: { id: "asc" },
              select: { url: true, exifStatus: true },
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
      };
    });
  }

  async function submitJuryVote(
    input: {
      stewardId: string;
      assignmentId: string;
      isAuthentic: boolean;
      notes?: string;
    },
    now: Date,
  ): Promise<TreeResult<JuryVoteResult>> {
    try {
      return await runSerializable<TreeResult<JuryVoteResult>>(
        async (tx) => {
          const assignment = await tx.juryAssignment.findUnique({
            where: { id: input.assignmentId },
            select: {
              id: true,
              stewardId: true,
              milestoneId: true,
              honeypotMilestoneId: true,
              isHoneypot: true,
              status: true,
              expiresAt: true,
            },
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
          if (
            assignment.status !== "ASSIGNED" ||
            assignment.expiresAt.getTime() <= now.getTime()
          ) {
            return failure(
              "assignment_not_active",
              409,
              "This jury assignment is no longer active",
            );
          }
          const user = await tx.user.findUnique({
            where: { id: input.stewardId },
            select: {
              id: true,
              points: true,
              trustScore: true,
              trustTier: true,
              accurateVerifications: true,
              totalVerifications: true,
              createdAt: true,
              stewardSuspendedUntil: true,
            },
          });
          if (!user) {
            return failure("not_found", 404, "User not found");
          }
          const voterTier = user.trustTier ?? "SEEDLING";
          const voterSuspendedUntil = user.stewardSuspendedUntil ?? null;
          const voterSuspended =
            voterSuspendedUntil !== null &&
            voterSuspendedUntil.getTime() > now.getTime();
          if (
            (voterTier !== "STEWARD" && voterTier !== "GUARDIAN") ||
            voterSuspended
          ) {
            return failure(
              "forbidden",
              403,
              "Only active Stewards and Guardians can vote on jury assignments",
            );
          }

          if (assignment.isHoneypot) {
            const target = assignment.honeypotMilestoneId
              ? await tx.treeMilestone.findUnique({
                  where: { id: assignment.honeypotMilestoneId },
                  select: {
                    id: true,
                    status: true,
                    tree: {
                      select: {
                        localBounty: { select: { creatorId: true } },
                      },
                    },
                  },
                })
              : null;
            if (
              !target ||
              (target.status !== "VERIFIED_AUTHENTIC" &&
                target.status !== "VERIFIED_FAKE")
            ) {
              return failure(
                "assignment_not_active",
                409,
                "Honeypot milestone is no longer available",
              );
            }
            if (target.tree?.localBounty?.creatorId === input.stewardId) {
              return failure(
                "forbidden",
                403,
                "Local bounty creators cannot verify trees in their own bounty",
              );
            }
            const expected = target.status === "VERIFIED_AUTHENTIC";
            const passed = input.isAuthentic === expected;
            const recentFails30d = await tx.juryAssignment.count({
              where: {
                stewardId: user.id,
                isHoneypot: true,
                status: "SUBMITTED",
                passedHoneypot: false,
                submittedAt: { gte: new Date(now.getTime() - 30 * DAY_MS) },
              },
            });
            const outcome = evaluateHoneypotOutcome({
              passed,
              currentScore: user.trustScore,
              recentFails30d,
              now,
            });
            const tier = user.trustTier ?? "SEEDLING";
            const stake = computeEffectiveStake(
              trustTierConfig.baseStakes.JURY_VERIFY,
              tier,
            );
            if (user.points < stake) {
              return failure("insufficient_points", 400, "Insufficient points");
            }
            const nextSuspendedUntil =
              outcome.suspendUntil ?? user.stewardSuspendedUntil ?? null;
            const verifiedTrees = await tx.tree.count({
              where: {
                planterId: user.id,
                isAuthentic: true,
                status: { in: ["ESTABLISHED", "MATURED"] },
              },
            });
            const nextTier = computeTrustTier({
              trustScore: outcome.nextScore,
              accurateVerifications: user.accurateVerifications,
              totalVerifications: user.totalVerifications,
              verifiedTrees,
              accountCreatedAt: user.createdAt,
              stewardSuspendedUntil: nextSuspendedUntil,
              now,
            });
            const debit = await tx.user.updateMany({
              where: { id: user.id, points: { gte: stake } },
              data: { points: { decrement: stake } },
            });
            if (debit.count !== 1) {
              return failure("insufficient_points", 400, "Insufficient points");
            }
            const updatedAssignment = await tx.juryAssignment.updateMany({
              where: { id: assignment.id, status: "ASSIGNED" },
              data: {
                status: "SUBMITTED",
                submittedAt: now,
                passedHoneypot: passed,
                updatedAt: now,
              },
            });
            if (updatedAssignment.count !== 1) {
              throw new Error("Jury assignment changed during submission");
            }
            const refill = passed
              ? computeSoftCappedRefill({
                  postDebitPoints: user.points - stake,
                  stakeRefund: stake,
                  activityRefill: operationalPointsConfig.verifyRefill,
                })
              : 0;
            await tx.user.updateMany({
              where: { id: user.id },
              data: {
                trustScore: outcome.nextScore,
                trustTier: nextTier,
                stewardSuspendedUntil: nextSuspendedUntil,
                ...(passed
                  ? {
                      points: {
                        increment: stake + refill,
                      },
                    }
                  : {}),
              },
            });
            if (passed) {
              const openEpochId = await getOpenEpochId(tx);
              if (openEpochId !== null) {
                await applyEpochShares(
                  tx,
                  [
                    {
                      epochId: openEpochId,
                      userId: user.id,
                      pool: "WORK",
                      sourceType: "HONEYPOT_PASS",
                      sourceId: assignment.id,
                      shares: epochShareWeights.honeypotPass,
                    },
                  ],
                  now,
                );
              }
            }
            return {
              ok: true as const,
              assignmentId: assignment.id,
              outcome: "honeypot_scored" as const,
              passedHoneypot: passed,
              suspendedUntil: outcome.suspendUntil,
              settled: false,
            };
          }

          const milestone = assignment.milestoneId
            ? await tx.treeMilestone.findUnique({
                where: { id: assignment.milestoneId },
                select: {
                  id: true,
                  treeId: true,
                  stage: true,
                  status: true,
                  stakeDebited: true,
                  tree: {
                    select: {
                      id: true,
                      planterId: true,
                      status: true,
                      isAuthentic: true,
                      dateVerified: true,
                      localBountyId: true,
                      localBounty: { select: { mode: true, creatorId: true } },
                      archivedAt: true,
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
                },
              })
            : null;
          if (
            !milestone ||
            !milestone.tree ||
            milestone.tree.archivedAt !== null
          ) {
            return failure("not_found", 404, "Milestone not found");
          }
          const tree = milestone.tree;
          if (tree.status === "FLAGGED") {
            return failure(
              "verification_closed",
              409,
              "This tree is flagged under dispute review",
            );
          }
          if (milestone.status !== "OPEN_JURY") {
            return failure(
              "verification_closed",
              409,
              "This milestone is not open for jury review",
            );
          }
          if (tree.localBounty?.creatorId === input.stewardId) {
            return failure(
              "forbidden",
              403,
              "Local bounty creators cannot verify trees in their own bounty",
            );
          }
          const existing = await tx.milestoneVerification.findMany({
            where: { milestoneId: milestone.id },
            orderBy: { id: "asc" },
            select: { treeIsAuthentic: true, verifierId: true },
          });
          if (
            existing.some(
              (verification) => verification.verifierId === input.stewardId,
            )
          ) {
            return failure(
              "already_verified",
              409,
              "You have already verified this milestone",
            );
          }
          const stake = computeEffectiveStake(
            trustTierConfig.baseStakes.JURY_VERIFY,
            voterTier,
          );
          if (user.points < stake) {
            return failure("insufficient_points", 400, "Insufficient points");
          }
          const stakeDebit = await tx.user.updateMany({
            where: { id: user.id, points: { gte: stake } },
            data: { points: { decrement: stake } },
          });
          if (stakeDebit.count !== 1) {
            return failure("insufficient_points", 400, "Insufficient points");
          }
          await tx.milestoneVerification.create({
            data: {
              milestoneId: milestone.id,
              verifierId: user.id,
              channel: "STEWARD_JURY",
              treeIsAuthentic: input.isAuthentic,
              stakeDebited: stake,
              additionalInfo: input.notes ?? null,
              rewardSettled: false,
              createdAt: now,
              updatedAt: now,
            },
            select: { id: true },
          });
          const assignmentUpdate = await tx.juryAssignment.updateMany({
            where: { id: assignment.id, status: "ASSIGNED" },
            data: { status: "SUBMITTED", submittedAt: now, updatedAt: now },
          });
          if (assignmentUpdate.count !== 1) {
            throw new Error("Jury assignment changed during submission");
          }

          const quorum = checkMilestoneQuorum(
            existing.map((item) => item.treeIsAuthentic),
            input.isAuthentic,
            "OPEN_JURY",
          );
          if (quorum.status !== "complete") {
            if (milestone.stage === "PLANTING") {
              await tx.tree.updateMany({
                where: {
                  id: tree.id,
                  status: { in: ["PLANTED", "LISTED"] },
                },
                data: { status: "VERIFYING", updatedAt: now },
              });
            }
            return {
              ok: true as const,
              assignmentId: assignment.id,
              outcome: "submitted" as const,
              settled: false,
              milestoneStatus: "OPEN_JURY" as const,
            };
          }

          const outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" = quorum.result
            ? "VERIFIED_AUTHENTIC"
            : "VERIFIED_FAKE";
          const transitioned = await tx.treeMilestone.updateMany({
            where: { id: milestone.id, status: "OPEN_JURY" },
            data: { status: outcome, verifiedAt: now, updatedAt: now },
          });
          if (transitioned.count !== 1) {
            throw new Error("Milestone status changed during settlement");
          }
          const allVerifications = await tx.milestoneVerification.findMany({
            where: { milestoneId: milestone.id },
            orderBy: { id: "asc" },
            select: {
              id: true,
              verifierId: true,
              treeIsAuthentic: true,
              channel: true,
              rewardSettled: true,
              stakeDebited: true,
              verifier: { select: { points: true } },
            },
          });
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
              status: outcome,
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
            verifications: allVerifications.map((item) => {
              const reward =
                tree.localBountyId !== null
                  ? rewards.get(item.verifierId)
                  : undefined;
              const tranche =
                tree.localBountyId !== null
                  ? trancheRewards.get(item.verifierId)
                  : undefined;
              return {
                id: item.id,
                verifierId: item.verifierId,
                treeIsAuthentic: item.treeIsAuthentic,
                channel: item.channel,
                rewardSettled: item.rewardSettled,
                stakeDebited: item.stakeDebited,
                verifierPoints: item.verifier.points,
                bountyReward: reward
                  ? { isClaimed: reward.isClaimed }
                  : null,
                trancheReward: tranche
                  ? { isClaimed: tranche.isClaimed }
                  : null,
              };
            }),
          };
          const plan = planMilestoneSettlement(snapshot, now);
          await applyMilestoneSettlementPlan(tx, plan, snapshot, now);
          return {
            ok: true as const,
            assignmentId: assignment.id,
            outcome: "submitted" as const,
            settled: true,
            milestoneStatus: outcome,
          };
        },
      );
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "already_verified",
          409,
          "You have already verified this milestone",
        );
      }
      throw error;
    }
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

  return { claimNextJuryAssignment, submitJuryVote, releaseJuryAssignment };
}
