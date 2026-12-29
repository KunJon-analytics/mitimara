"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  TreePine,
} from "lucide-react";

import { formatPiAmount } from "@/app/app/rewards/_components/rewards-format";
import {
  AuthGateCard,
  EmptyState,
  MetricTile,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import RewardFooter from "./reward-footer";

type BountyRewardDetail = {
  id: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  estimatedAmountPi: number;
  pendingStageTrees: number;
  bounty: {
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
    funded: boolean;
  };
};

function RewardDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Local Bounty payout"
      className="space-y-6"
    >
      <div className="space-y-3">
        <Skeleton className="h-8 w-64 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-md rounded-sm" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-sm" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-sm" />
    </div>
  );
}

export function BountyRewardDetailShell({ rewardId }: { rewardId: string }) {
  const { session, accessToken, isPending: isSessionPending } =
    useCurrentSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [nowMs] = useState(() => Date.now());

  const queryKey = ["bounty-reward-detail", rewardId, session.id] as const;

  const { data, isLoading, error } = useQuery({
    queryKey,
    enabled: Boolean(accessToken && session.isLoggedIn),
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `/api/rewards/bounty-contest/${encodeURIComponent(rewardId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        throw new Error(
          response.status === 404
            ? "Reward not found"
            : "Unable to load reward",
        );
      }
      return (await response.json()) as BountyRewardDetail;
    },
  });

  useEffect(() => {
    if (data?.bounty.mode === "SURVIVAL_ESCROW") {
      router.replace("/app/rewards");
    }
  }, [data, router]);

  if (isSessionPending) {
    return <RewardDetailSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view this Local Bounty payout"
        description="Sign in with Pi Browser to see your reward details and claim your share."
        redirect={`/app/rewards/bounty-contest/${encodeURIComponent(rewardId)}`}
      />
    );
  }

  if (isLoading) {
    return <RewardDetailSkeleton />;
  }

  if (data?.bounty.mode === "SURVIVAL_ESCROW") {
    return <RewardDetailSkeleton />;
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<AlertCircle />}
        title="Reward not found"
        description="This Local Bounty payout was not found or is not available to your account."
        action={
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/app/rewards/bounty-contest">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Local Bounty Payouts
            </Link>
          </Button>
        }
      />
    );
  }

  const endDate = new Date(data.bounty.endDate);
  const startDate = new Date(data.bounty.startDate);
  const bountyEnded = endDate.getTime() <= nowMs;

  const handleClaimed = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({
      queryKey: ["profile", session.id],
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.bounty.title}
        description="See what you did in this drive and claim your share of its Pi pool."
        backHref="/app/rewards/bounty-contest"
        backLabel="Local Bounty Payouts"
        actions={
          <StatusBadge tone={bountyEnded ? "neutral" : "success"}>
            {bountyEnded ? "Ended" : "Live"}
          </StatusBadge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricTile
          label={data.isClaimed ? "Claim Status" : "Available Pi"}
          value={
            data.isClaimed
              ? "Claimed"
              : `π ${formatPiAmount(data.estimatedAmountPi)}`
          }
          sublabel={
            data.isClaimed
              ? "This payout was already sent."
              : "Your share of what is left in the pool."
          }
          icon={<Coins />}
          accent={data.isClaimed ? "success" : "warning"}
        />
        <MetricTile
          label="Trees Planted"
          value={data.treesPlanted}
          sublabel="Trees you planted in this drive."
          icon={<TreePine />}
          accent="success"
        />
        <MetricTile
          label="Trees Checked"
          value={data.treesVerified}
          sublabel="Tree checks you added in this drive."
          icon={<CheckCircle2 />}
          accent="info"
        />
      </div>

      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
            Payout Summary
          </CardTitle>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            {format(startDate, "MMM d, yyyy")} to{" "}
            {format(endDate, "MMM d, yyyy")}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your share is based on confirmed planting and tree checks inside
            this drive.
          </p>
          {!data.bounty.funded ? (
            <p
              role="status"
              className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              This drive has not been funded yet. Payouts open only after its
              creator completes the Pi deposit.
            </p>
          ) : null}
          {data.pendingStageTrees > 0 ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              <Clock
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                {data.pendingStageTrees === 1
                  ? "1 tree in this drive is"
                  : `${data.pendingStageTrees} trees in this drive are`}{" "}
                still waiting for verification. Payouts open once all trees in
                this stage finish verification.
              </span>
            </p>
          ) : null}
          <Link
            href={`/app/local-bounty/${data.bounty.id}`}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            View Local Bounty
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </CardContent>
        <RewardFooter
          rewardId={rewardId}
          bountyEnded={bountyEnded}
          bountyFunded={data.bounty.funded}
          rewardClaimed={data.isClaimed}
          userId={data.userId}
          hasPendingVerifications={data.pendingStageTrees > 0}
          onClaimed={handleClaimed}
        />
      </Card>
    </div>
  );
}
