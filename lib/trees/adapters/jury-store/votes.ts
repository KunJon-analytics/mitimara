import {
  operationalPointsConfig,
  trustTierConfig,
} from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  checkMilestoneQuorum,
  computeEffectiveStake,
  computeSoftCappedRefill,
  computeTrustTier,
  evaluateHoneypotOutcome,
  planMilestoneSettlement,
} from "../../rules";
import type {
  JuryVoteResult,
  MilestoneSettlementSnapshot,
  TreeLifecycleStorePort,
  TreeResult,
} from "../../types";
import { applyMilestoneSettlementPlan } from "../milestone-settlement";
import {
  applyEpochShares,
  failure,
  getOpenEpochContext,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "../shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export function createJuryVoteStore(
  runSerializable: SerializableRunner,
): Pick<TreeLifecycleStorePort, "submitJuryVote"> {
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
              const openEpoch = await getOpenEpochContext(tx);
              if (openEpoch !== null) {
                await applyEpochShares(
                  tx,
                  [
                    {
                      epochId: openEpoch.id,
                      userId: user.id,
                      pool: "WORK",
                      sourceType: "HONEYPOT_PASS",
                      sourceId: assignment.id,
                      shares: openEpoch.workWeights.honeypotPass,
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
              treeId: tree.id,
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
          const openEpoch = await getOpenEpochContext(tx);
          const planterReward =
            tree.localBountyId !== null
              ? rewards.get(tree.planterId)
              : undefined;
          const planterTranche =
            tree.localBountyId !== null
              ? trancheRewards.get(tree.planterId)
              : undefined;
          const snapshot: MilestoneSettlementSnapshot = {
            openEpochId: openEpoch?.id ?? null,
            openEpochWeights: openEpoch?.workWeights ?? null,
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
          const applied = await applyMilestoneSettlementPlan(
            tx,
            plan,
            snapshot,
            now,
          );
          return {
            ok: true as const,
            assignmentId: assignment.id,
            outcome: "submitted" as const,
            settled: true,
            milestoneStatus: outcome,
            treeId: tree.id,
            milestoneId: milestone.id,
            planterId: tree.planterId,
            referralActivation: applied.referralActivation,
            adoptionNotifications: applied.adoptionNotifications,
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

  return { submitJuryVote };
}
