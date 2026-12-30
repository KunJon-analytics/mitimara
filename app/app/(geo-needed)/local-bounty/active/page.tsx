import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { getActiveBountyContests } from "@/lib/queries";
import { BountyHuntsSkeleton } from "../_components/bounty-hunts-skeleton";
import { BountyHuntList } from "../_components/bounty-hunt-list";
import { BountyNavTabs } from "../_components/bounty-nav-tabs";

export default function ActiveBountyHuntsPage() {
  const bountyHuntsPromise = getActiveBountyContests();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Live Local Bounties"
        description="Local tree drives that are open right now for planting and checking trees."
        actions={
          <Button asChild className="min-h-11">
            <Link href="/app/local-bounty/create">
              <Plus className="size-4" aria-hidden="true" />
              Create Local Bounty
            </Link>
          </Button>
        }
      />
      <BountyNavTabs />
      <Suspense fallback={<BountyHuntsSkeleton />}>
        <BountyHuntList bountyHuntsPromise={bountyHuntsPromise} />
      </Suspense>
    </div>
  );
}
