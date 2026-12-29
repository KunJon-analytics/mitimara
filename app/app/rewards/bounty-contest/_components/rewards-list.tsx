"use client";

import Link from "next/link";
import { Coins } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import {
  EmptyState,
  ErrorStateCard,
} from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import useProfile from "@/hooks/queries/use-profile";
import { RewardItem } from "./reward-item";
import { RewardsListSkeleton } from "./reward-list-skeleton";

export function RewardsList() {
  const { data, isLoading, error, refetch } = useProfile();

  return (
    <AuthGate
      title="Sign in to view Local Bounty Payouts"
      description="Sign in with Pi Browser to see and claim rewards from Local Bounties you participated in."
      redirect="/app/rewards/bounty-contest"
      loadingFallback={<RewardsListSkeleton />}
    >
      {() => {
        if (isLoading) {
          return <RewardsListSkeleton />;
        }

        if (error) {
          return (
            <ErrorStateCard
              title="Unable to load your Local Bounty Payouts"
              description="We could not load your unclaimed rewards. Check your connection and try again."
              onRetry={() => {
                void refetch();
              }}
            />
          );
        }

        if (!data || data.bountyRewards.length === 0) {
          return (
            <EmptyState
              icon={<Coins />}
              title="No Local Bounty Payouts Yet"
              description="Local Bounty payouts appear here after a Local Bounty you participated in ends. Plant or verify Trees inside a live Local Bounty to earn a share of its Pi pool."
              action={
                <Button asChild className="min-h-11">
                  <Link href="/app/local-bounty">Browse Local Bounties</Link>
                </Button>
              }
            />
          );
        }

        return (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.bountyRewards.map((reward) => (
              <RewardItem
                key={reward.id}
                id={reward.id}
                bountyTitle={reward.localBounty.title}
                treesPlanted={reward.treesPlanted}
                treesVerified={reward.treesVerified}
                endDate={reward.localBounty.endDate}
                mode={reward.localBounty.mode}
              />
            ))}
          </div>
        );
      }}
    </AuthGate>
  );
}
