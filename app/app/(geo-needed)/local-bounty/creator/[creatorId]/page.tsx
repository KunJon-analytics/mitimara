import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { getBountiesByCreator } from "@/lib/queries";
import { BountyHuntsSkeleton } from "../../_components/bounty-hunts-skeleton";
import { BountyHuntList } from "../../_components/bounty-hunt-list";
import { BountyNavTabs } from "../../_components/bounty-nav-tabs";

type CreatorHuntsPageParams = { params: Promise<{ creatorId: string }> };

export default async function CreatorHuntsPage({
  params,
}: CreatorHuntsPageParams) {
  const creatorId = (await params).creatorId;

  const bountyHuntsPromise = getBountiesByCreator(creatorId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Local Bounties"
        description="Local Bounties you created. Drafts stay private until the Pi deposit activates them."
        actions={
          <Button asChild className="min-h-11">
            <Link href="/app/local-bounty/create">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Local Bounty
            </Link>
          </Button>
        }
      />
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
