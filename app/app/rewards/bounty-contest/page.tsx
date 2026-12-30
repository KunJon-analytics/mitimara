import { Suspense } from "react";

import { PageHeader } from "@/components/app/operate-primitives";
import { RewardsList } from "./_components/rewards-list";
import { RewardsListSkeleton } from "./_components/reward-list-skeleton";

export default function RewardsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Local Bounty Payouts"
        description="Claim your share of Pi from ended local tree drives."
        backHref="/app/rewards"
        backLabel="Rewards"
      />
      <Suspense fallback={<RewardsListSkeleton />}>
        <RewardsList />
      </Suspense>
    </div>
  );
}
