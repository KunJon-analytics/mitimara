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
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Local Bounties"
        description="Plant or check trees inside a local tree drive to share its Pi pool."
        actions={
          <Button asChild className="min-h-11">
            <Link href="/app/local-bounty/create">
              <Plus className="size-4" aria-hidden="true" />
              Create Local Bounty
            </Link>
          </Button>
        }
      />
      <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
        Want the exact payout stages and fees? Read{" "}
        <Link
          href="/docs/local-bounties-and-escrow"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Local Bounties and escrow
        </Link>
        .
      </p>
      <BountyNavTabs />
      <Suspense fallback={<BountyHuntsSkeleton />}>
        <BountyHuntList bountyHuntsPromise={bountyHuntsPromise} />
      </Suspense>
    </div>
  );
}
