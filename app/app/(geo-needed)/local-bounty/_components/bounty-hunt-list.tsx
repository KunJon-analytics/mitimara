"use client";

import { use } from "react";
import Link from "next/link";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Plus, Target } from "lucide-react";

import { EmptyState } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { BountyHuntCard, type BountyHunt } from "./bounty-hunt-card";
import { BountyHuntsSkeleton } from "./bounty-hunts-skeleton";

type BountyHuntListParams = {
  bountyHuntsPromise: Promise<BountyHunt[]>;
  creatorId?: string;
};

export function BountyHuntList({
  bountyHuntsPromise,
  creatorId,
}: BountyHuntListParams) {
  const bountyHunts = use(bountyHuntsPromise);
  const {
    session,
    isPending: isSessionPending,
    accessToken,
  } = useCurrentSession();

  const isOwnerView = Boolean(
    creatorId &&
      !isSessionPending &&
      session.isLoggedIn &&
      session.id === creatorId &&
      accessToken,
  );

  const { data: draftBounties = [], isPending: isDraftsPending } = useQuery({
    queryKey: ["my-bounty-drafts", session.id],
    queryFn: isOwnerView
      ? async () => {
          const response = await fetch("/api/me/bounty-drafts", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Failed to load draft Local Bounties");
          }
          return (await response.json()) as BountyHunt[];
        }
      : skipToken,
  });

  const fundedBounties = bountyHunts.filter((bounty) =>
    Boolean(bounty.paymentId),
  );
  const fundedIds = new Set(fundedBounties.map((bounty) => bounty.id));
  const visibleDrafts = isOwnerView
    ? draftBounties.filter((bounty) => !fundedIds.has(bounty.id))
    : [];
  const visibleBounties = [...visibleDrafts, ...fundedBounties];

  const isAwaitingCreatorDrafts =
    creatorId !== undefined &&
    visibleBounties.length === 0 &&
    (isSessionPending || (isOwnerView && isDraftsPending));

  if (isAwaitingCreatorDrafts) {
    return <BountyHuntsSkeleton />;
  }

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
