import { PageHeader } from "@/components/app/operate-primitives";
import RewardLinks from "./_components/reward-links";
import RewardsDashboard from "./_components/rewards-dashboard";

export default function RewardsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Rewards"
        description="Track the active 28-day Reward Epoch, claim Epoch payouts and Survival Escrow tranches, and check your Trust Tier and operational points."
      />
      <RewardsDashboard />
      <RewardLinks />
    </div>
  );
}
