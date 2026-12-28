import { BadgeCheck, Coins, Trees, Users } from "lucide-react";

import { MetricTile } from "@/components/app/operate-primitives";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";

type StatsTabProps = {
  bountyHunt: GetBountyHuntDetail;
};

export function StatsTab({ bountyHunt }: StatsTabProps) {
  if (!bountyHunt) {
    return null;
  }

  const totalTrees = bountyHunt.trees.length;
  const totalParticipants = bountyHunt._count.participantRewards;
  const verifiedTrees = bountyHunt.trees.filter(
    (tree) => tree.isAuthentic,
  ).length;

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4">
      <MetricTile
        label="Trees Planted"
        value={totalTrees}
        icon={<Trees />}
      />
      <MetricTile
        label="Verified Authentic"
        value={verifiedTrees}
        icon={<BadgeCheck />}
        accent="success"
      />
      <MetricTile
        label="Participants"
        value={totalParticipants}
        icon={<Users />}
        accent="info"
      />
      <MetricTile
        label="Total Pool (π)"
        value={`π ${bountyHunt.totalBounty}`}
        icon={<Coins />}
        accent="primary"
      />
    </div>
  );
}
