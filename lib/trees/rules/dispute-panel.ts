import { verificationV2Config } from "@/config/rules";

export type DisputePanelVoteValue = "AGREED" | "DECLINED";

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
