import { Suspense } from "react";

import { getBountiesByCreator } from "@/lib/queries";
import { BountyHuntsSkeleton } from "../../_components/bounty-hunts-skeleton";
import { BountyHuntList } from "../../_components/bounty-hunt-list";
import { BountyNavTabs } from "../../_components/bounty-nav-tabs";
import { CreatorBountiesHeader } from "./_components/creator-bounties-header";

type CreatorHuntsPageParams = { params: Promise<{ creatorId: string }> };

export default async function CreatorHuntsPage({
  params,
}: CreatorHuntsPageParams) {
  const creatorId = (await params).creatorId;

  const bountyHuntsPromise = getBountiesByCreator(creatorId);

  return (
    <div className="flex flex-col gap-6">
      <CreatorBountiesHeader creatorId={creatorId} />
      <BountyNavTabs />
      <Suspense fallback={<BountyHuntsSkeleton />}>
        <BountyHuntList
          bountyHuntsPromise={bountyHuntsPromise}
          creatorId={creatorId}
        />
      </Suspense>
    </div>
  );
}
