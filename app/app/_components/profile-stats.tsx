"use client";

import Link from "next/link";
import {
  CheckSquare,
  Coins,
  ShieldCheck,
  Sparkles,
  Trees,
  Users,
} from "lucide-react";

import {
  MetricTile,
  PageHeader,
} from "@/components/app/operate-primitives";
import { SupporterBadge } from "@/components/app/supporter-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import type { ProfileData } from "@/lib/validations/profile";

const STATS_GRID_CLASS = "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5";

export function ProfileStatsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading workspace stats"
      className={STATS_GRID_CLASS}
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4"
        >
          <Skeleton className="h-3 w-20 rounded-md" />
          <Skeleton className="h-8 w-14 rounded-md" />
          <Skeleton className="h-3 w-24 rounded-md" />
        </div>
      ))}
    </div>
  );
}

type ProfileStatsProps = {
  profile: NonNullable<ProfileData>;
  username: string;
  isReturning?: boolean;
};

const ProfileStats = ({
  profile: stats,
  username,
  isReturning = true,
}: ProfileStatsProps) => {
  const supporterActive = isActiveSupporter(stats.supporterUntil);
  const freeRecs = stats.freeAiRecsRemaining ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={
          isReturning
            ? `Welcome back, @${username}`
            : `Welcome to MitiMara, @${username}`
        }
        description={
          isReturning
            ? "Your points, trees, referrals, and progress at a glance."
            : "Start with a tree, a nearby check, or a local tree drive."
        }
        actions={
          supporterActive ? (
            <>
              <SupporterBadge />
              <Link
                href={
                  freeRecs > 0 ? "/app/my-recommendations" : "/app/rewards"
                }
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                <span className="tabular-nums">
                  {freeRecs} free AI tree tip{freeRecs === 1 ? "" : "s"}
                </span>
              </Link>
            </>
          ) : undefined
        }
      />
      <div className={STATS_GRID_CLASS}>
        <MetricTile
          label="Operational Points"
          value={stats.points}
          sublabel="For planting and checking"
          href="/app/rewards"
          icon={<Coins />}
          accent="primary"
        />
        <MetricTile
          label="Policing Points"
          value={stats.policingPoints}
          sublabel="For filing Tree Reports"
          href="/app/my-trees"
          icon={<ShieldCheck />}
          accent="info"
        />
        <MetricTile
          label="Trees Planted"
          value={stats._count.plantedTrees}
          sublabel="Trees you have recorded"
          href="/app/my-trees"
          icon={<Trees />}
          accent="success"
        />
        <MetricTile
          label="Trees Verified"
          value={
            stats._count.treeVerifications + stats.milestoneVerificationsCount
          }
          sublabel="Trees you have checked"
          href="/app/verify-tree"
          icon={<CheckSquare />}
          accent="success"
        />
        <MetricTile
          label="Referrals"
          value={stats.noOfReferrals}
          sublabel="Friends who joined with your link"
          href="/app/referrals"
          icon={<Users />}
          accent="default"
        />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Want to know how points and rewards work? Read{" "}
        <Link
          href="/docs/points-and-rewards"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Points and rewards
        </Link>
        .
      </p>
    </div>
  );
};

export default ProfileStats;
