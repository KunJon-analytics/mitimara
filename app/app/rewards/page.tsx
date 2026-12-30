import Link from "next/link";

import { PageHeader } from "@/components/app/operate-primitives";
import RewardLinks from "./_components/reward-links";
import RewardsDashboard from "./_components/rewards-dashboard";

export default function RewardsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Rewards"
        description="See this 28-day payout cycle, claim your Pi rewards and staged Local Bounty payouts, and check your trust level and points."
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Want the exact payout caps and claim rules? Read{" "}
        <Link
          href="/docs/points-and-rewards"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Points and rewards
        </Link>
        .
      </p>
      <RewardsDashboard />
      <RewardLinks />
    </div>
  );
}
