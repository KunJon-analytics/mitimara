"use client";

import {
  CheckSquare,
  Coins,
  LogIn,
  ShieldCheck,
  Trees,
  Users,
} from "lucide-react";

import {
  ErrorStateCard,
  MetricTile,
  PageHeader,
} from "@/components/app/operate-primitives";
import LoginModal from "@/components/auth/login-modal";
import useCurrentSession from "@/components/providers/session-provider";
import useProfile from "@/hooks/queries/use-profile";
import { Skeleton } from "@/components/ui/skeleton";

const STATS_GRID_CLASS = "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5";

function StatsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading workspace stats"
      className={STATS_GRID_CLASS}
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          className="flex h-full flex-col gap-3 rounded-sm border border-border bg-card p-4"
        >
          <Skeleton className="h-3 w-20 rounded-sm" />
          <Skeleton className="h-8 w-14 rounded-sm" />
          <Skeleton className="h-3 w-24 rounded-sm" />
        </div>
      ))}
    </div>
  );
}

const ProfileStats = () => {
  const { session, isPending } = useCurrentSession();
  const { data: stats, isLoading, refetch, error } = useProfile();

  if (isPending) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="MitiMara Workspace"
          description="Loading your workspace..."
        />
        <StatsSkeleton />
      </div>
    );
  }

  if (!session.isLoggedIn) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="MitiMara Workspace"
          description="Plant Trees, verify Trees, and earn Ecosystem Points from Pi Browser."
        />
        <section className="flex flex-col gap-4 rounded-sm border border-border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-primary [&_svg]:size-5"
              aria-hidden="true"
            >
              <LogIn />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
                Sign in with Pi to track your progress
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                View your Ecosystem Points, Policing Points, Trees, and
                Referrals in one place.
              </p>
            </div>
          </div>
          <LoginModal
            buttonText="Sign in with Pi Browser"
            className="w-full shrink-0 sm:w-auto"
          />
        </section>
      </div>
    );
  }

  const header = (
    <PageHeader
      title={`Welcome back, @${session.username}`}
      description="Your Ecosystem Points, Policing Points, Trees, and Referrals at a glance."
    />
  );

  if (isLoading) {
    return (
      <div className="space-y-5">
        {header}
        <StatsSkeleton />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorStateCard
          title="Unable to load your stats"
          description="We could not load your Ecosystem Points and Tree totals. Check your connection and try again."
          retryLabel="Reload stats"
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <div className={STATS_GRID_CLASS}>
        <MetricTile
          label="Ecosystem Points"
          value={stats.points}
          sublabel="Available balance"
          href="/app/exchange/ecosystem"
          icon={<Coins />}
          accent="primary"
        />
        <MetricTile
          label="Policing Points"
          value={stats.policingPoints}
          sublabel="For Tree Reports"
          href="/app/my-trees"
          icon={<ShieldCheck />}
          accent="info"
        />
        <MetricTile
          label="Trees Planted"
          value={stats._count.plantedTrees}
          sublabel="Your recorded Trees"
          href="/app/my-trees"
          icon={<Trees />}
          accent="success"
        />
        <MetricTile
          label="Trees Verified"
          value={stats._count.treeVerifications}
          sublabel="Tree Verifications submitted"
          href="/app/verify-tree"
          icon={<CheckSquare />}
          accent="success"
        />
        <MetricTile
          label="Referrals"
          value={stats.noOfReferrals}
          sublabel="Joined with your link"
          href="/app/referrals"
          icon={<Users />}
          accent="default"
        />
      </div>
    </div>
  );
};

export default ProfileStats;
