import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { format, isPast } from "date-fns";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Coins,
  TreePine,
} from "lucide-react";

import {
  MetricTile,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getUserRewards } from "@/lib/local-bounty/utils";
import { getParticipantRewardDetail } from "@/lib/queries";
import RewardFooter from "./_components/reward-footer";

type RewardDetailPageProps = { params: Promise<{ rewardId: string }> };

export default async function RewardDetailPage({
  params,
}: RewardDetailPageProps) {
  const rewardId = (await params).rewardId;

  const reward = await getParticipantRewardDetail(rewardId);

  if (!reward) {
    notFound();
  }

  const mode = reward.localBounty.mode ?? "QUICK_PLANTING";
  if (mode === "SURVIVAL_ESCROW") {
    redirect("/app/rewards");
  }

  const bountyFunded = (reward.localBounty.paymentId ?? null) !== null;
  const bountyEnded = isPast(reward.localBounty.endDate);

  const userRewards = getUserRewards({
    bountyClaimed: reward.localBounty.bountyClaimed,
    bountyRewards: reward.localBounty.participantRewards,
    endDate: reward.localBounty.endDate,
    totalBounty: reward.localBounty.totalBounty,
    userTreesPlanted: reward.treesPlanted,
    userTreesVerified: reward.treesVerified,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={reward.localBounty.title}
        description="Review your participation and claim your Bounty Claim for this Local Bounty."
        backHref="/app/rewards/bounty-contest"
        backLabel="Bounty Claims"
        actions={
          <StatusBadge tone={bountyEnded ? "neutral" : "success"}>
            {bountyEnded ? "Ended" : "Live"}
          </StatusBadge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricTile
          label={reward.isClaimed ? "Claim Status" : "Available Pi"}
          value={reward.isClaimed ? "Claimed" : `π ${userRewards.toFixed(2)}`}
          sublabel={
            reward.isClaimed
              ? "This Bounty Claim has already been paid out."
              : "Your share of the unclaimed Local Bounty pool."
          }
          icon={<Coins />}
          accent={reward.isClaimed ? "success" : "warning"}
        />
        <MetricTile
          label="Trees Planted"
          value={reward.treesPlanted}
          sublabel="Trees you planted inside this Local Bounty."
          icon={<TreePine />}
          accent="success"
        />
        <MetricTile
          label="Tree Verifications"
          value={reward.treesVerified}
          sublabel="Tree Verifications you submitted inside this Local Bounty."
          icon={<CheckCircle2 />}
          accent="info"
        />
      </div>

      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
            Bounty Claim Summary
          </CardTitle>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            {format(new Date(reward.localBounty.startDate), "MMM d, yyyy")} —{" "}
            {format(new Date(reward.localBounty.endDate), "MMM d, yyyy")}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Your Bounty Claim is calculated from your share of verified planting
            and Tree Verification work inside this Local Bounty.
          </p>
          {!bountyFunded ? (
            <p
              role="status"
              className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              This Local Bounty has not been funded yet. Claims become available
              only after its creator completes the Pi deposit.
            </p>
          ) : null}
          <Link
            href={`/app/local-bounty/${reward.localBounty.id}`}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            View Local Bounty
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </CardContent>
        <RewardFooter
          rewardId={rewardId}
          bountyEnded={bountyEnded}
          bountyFunded={bountyFunded}
          rewardClaimed={reward.isClaimed}
          userId={reward.userId}
        />
      </Card>
    </div>
  );
}
