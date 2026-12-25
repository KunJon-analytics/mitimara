import { PageHeader } from "@/components/app/operate-primitives";
import RewardLinks from "./_components/reward-links";

export default function RewardsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Rewards"
        description="Exchange Ecosystem Points for Pi or claim your ended Local Bounty rewards."
      />
      <RewardLinks />
    </div>
  );
}
