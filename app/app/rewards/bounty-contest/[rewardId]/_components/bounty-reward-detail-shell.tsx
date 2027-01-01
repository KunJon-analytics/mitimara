"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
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
import { AuthGate } from "@/components/app/auth-gate";
import {
  EmptyState,
  MetricTile,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import useBountyRewardDetail from "@/hooks/queries/use-bounty-reward-detail";
import RewardFooter from "./reward-footer";

function RewardDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Local Bounty payout"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-64 rounded-md" />
        <Skeleton className="h-4 w-full max-w-md rounded-md" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-md" />
        ))}
      </div>
      <Skeleton className="h-48 rounded-md" />
    </div>
  );
}

export function BountyRewardDetailShell({ rewardId }: { rewardId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [nowMs] = useState(() => Date.now());
  const { data, isLoading, error } = useBountyRewardDetail(rewardId);

  useEffect(() => {
    if (data?.bounty.mode === "SURVIVAL_ESCROW") {
      router.replace("/app/rewards");
    }
  }, [data, router]);

  return (
    <AuthGate
      title="Sign in to view this Local Bounty payout"
      description="Sign in with Pi Browser to see your reward details and claim your share."
      redirect={`/app/rewards/bounty-contest/${encodeURIComponent(rewardId)}`}
      loadingFallback={<RewardDetailSkeleton />}
    >
      {({ session }) => {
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
                    <ArrowLeft className="size-4" aria-hidden="true" />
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
          void queryClient.invalidateQueries({
            queryKey: ["bounty-reward-detail", rewardId, session.id],
          });
          void queryClient.invalidateQueries({
            queryKey: ["profile", session.id],
          });
        };

        return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={data.bounty.title}
        description="See what you did in this drive and claim your share of its Pi pool."
        backHref="/app/rewards/bounty-contest"
        backLabel="Local Bounty Payouts"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={bountyEnded ? "neutral" : "success"}>
              {bountyEnded ? "Ended" : "Live"}
            </StatusBadge>
            {data.isClaimed ? (
              <ProofCardShareButton
                kind="payout"
                payoutKind="bounty"
                label={data.bounty.title}
                amountPi={data.claimedAmount ?? data.estimatedAmountPi}
                referrerUsername={session.username}
              />
            ) : null}
          </div>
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
        <CardHeader className="flex flex-col gap-1.5">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
            Payout Summary
          </CardTitle>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <Calendar className="size-4" aria-hidden="true" />
            {format(startDate, "MMM d, yyyy")} to{" "}
            {format(endDate, "MMM d, yyyy")}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your share is based on confirmed planting and tree checks inside
            this drive.
          </p>
          {!data.bounty.funded ? (
            <p
              role="status"
              className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              This drive has not been funded yet. Payouts open only after its
              creator completes the Pi deposit.
            </p>
          ) : null}
          {data.pendingStageTrees > 0 ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              <Clock
                className="mt-0.5 size-3.5 shrink-0 text-warning"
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
            <ArrowRight className="size-4" aria-hidden="true" />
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
      }}
    </AuthGate>
  );
}
