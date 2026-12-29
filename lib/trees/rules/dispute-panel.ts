import { verificationV2Config } from "@/config/rules";

import type { TreeFailure } from "../types";
import { evaluateCollusionGuards } from "./milestones";

export type DisputePanelVoteValue = "AGREED" | "DECLINED";

export type PanelistCollusionInput = Readonly<{
  panelistId: string;
  panelistUsername: string;
  panelistReferrer: string | null;
  tree: Readonly<{
    planterId: string;
    planterUsername: string;
    planterReferrer: string | null;
    localBounty: Readonly<{ creatorId: string }> | null;
  }>;
  reporter: Readonly<{
    id: string;
    username: string;
    referrer: string | null;
  }>;
  pairwiseCount30d: number;
}>;

export function evaluatePanelistCollusion(
  input: PanelistCollusionInput,
): { ok: true } | TreeFailure {
  if (input.tree.localBounty?.creatorId === input.panelistId) {
    return {
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "You cannot judge a dispute on your own bounty",
    };
  }

  const planterGuard = evaluateCollusionGuards({
    planterId: input.tree.planterId,
    planterUsername: input.tree.planterUsername,
    planterReferrer: input.tree.planterReferrer,
    verifierId: input.panelistId,
    verifierUsername: input.panelistUsername,
    verifierReferrer: input.panelistReferrer,
    pairwiseCount30d: input.pairwiseCount30d,
  });
  if (!planterGuard.ok) {
    return planterGuard;
  }

  const reporterGuard = evaluateCollusionGuards({
    planterId: input.reporter.id,
    planterUsername: input.reporter.username,
    planterReferrer: input.reporter.referrer,
    verifierId: input.panelistId,
    verifierUsername: input.panelistUsername,
    verifierReferrer: input.panelistReferrer,
    pairwiseCount30d: 0,
  });
  if (!reporterGuard.ok) {
    return reporterGuard;
  }

  return { ok: true };
}

export type DisputePanelVoteInput = Readonly<{
  votes: readonly DisputePanelVoteValue[];
  newVote: DisputePanelVoteValue;
  localBountyTotalPi: number | null;
}>;

export type DisputePanelVoteEvaluation =
  | Readonly<{ action: "pending" }>
  | Readonly<{
      action: "auto_resolve";
      resolution: DisputePanelVoteValue;
    }>
  | Readonly<{
      action: "escalate_admin";
      reason: "panel_split" | "high_value_bounty";
    }>;

export function evaluateDisputePanelVote(
  input: DisputePanelVoteInput,
): DisputePanelVoteEvaluation {
  const allVotes = [...input.votes, input.newVote];

  if (allVotes.length < verificationV2Config.disputePanelSize) {
    return { action: "pending" };
  }

  const firstVote = allVotes[0];
  const unanimous = allVotes.every((vote) => vote === firstVote);
  if (!unanimous) {
    return { action: "escalate_admin", reason: "panel_split" };
  }

  if (
    input.localBountyTotalPi !== null &&
    input.localBountyTotalPi >=
      verificationV2Config.highValueBountyAdminThresholdPi
  ) {
    return { action: "escalate_admin", reason: "high_value_bounty" };
  }

  return { action: "auto_resolve", resolution: firstVote };
}
