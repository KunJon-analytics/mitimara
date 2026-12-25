import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { getOpenBountyContests } from "@/lib/queries";
import { BountyHuntList } from "./_components/bounty-hunt-list";
import { BountyHuntsSkeleton } from "./_components/bounty-hunts-skeleton";
import { BountyNavTabs } from "./_components/bounty-nav-tabs";

export default function BountyHuntsPage() {
  const bountyHuntsPromise = getOpenBountyContests();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Local Bounties"
        description="Plant and verify Trees inside a Local Bounty radius to share its Pi reward pool."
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
        <BountyHuntList bountyHuntsPromise={bountyHuntsPromise} />
      </Suspense>
    </div>
  );
}
