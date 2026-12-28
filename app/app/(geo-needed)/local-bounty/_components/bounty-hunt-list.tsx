"use client";

import { use } from "react";
import Link from "next/link";
import { Plus, Target } from "lucide-react";

import { EmptyState } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { BountyHuntCard, type BountyHunt } from "./bounty-hunt-card";

type BountyHuntListParams = {
  bountyHuntsPromise: Promise<BountyHunt[]>;
  creatorId?: string;
};

export function BountyHuntList({
  bountyHuntsPromise,
  creatorId,
}: BountyHuntListParams) {
  const bountyHunts = use(bountyHuntsPromise);
  const { session, isPending: isSessionPending } = useCurrentSession();

  const visibleBounties = bountyHunts.filter((bounty) => {
    if (bounty.paymentId) return true;
    if (creatorId === undefined) return false;
    if (isSessionPending) return false;
    return session.isLoggedIn && session.id === creatorId;
  });

  if (visibleBounties.length === 0) {
    return (
      <EmptyState
        icon={<Target />}
        title="No Local Bounties Found"
        description="There are no Local Bounties to show right now. Create a Local Bounty to fund Pi rewards for Trees planted and verified in your area."
        action={
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/app/local-bounty/create">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Local Bounty
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {visibleBounties.map((bounty) => (
        <BountyHuntCard key={bounty.id} bounty={bounty} />
      ))}
    </div>
  );
}
