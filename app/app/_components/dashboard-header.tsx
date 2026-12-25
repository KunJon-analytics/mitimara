"use client";

import { Suspense } from "react";
import Link from "next/link";
import { Coins } from "lucide-react";

import { BrandName } from "@/components/marketing/layout/brand-name";
import { ModeToggle } from "@/components/common/mode-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { UserNav } from "@/components/app/user-nav";
import UserNavLoading from "@/components/app/user-nav-loading";
import useCurrentSession from "@/components/providers/session-provider";
import useProfile from "@/hooks/queries/use-profile";

function EcosystemPointsPill() {
  const { session, isPending } = useCurrentSession();
  const { data: profile } = useProfile();

  if (isPending || !session.isLoggedIn) {
    return null;
  }

  const points = profile?.points;
  const label =
    typeof points === "number"
      ? `Ecosystem Points balance: ${points}. Open Rewards`
      : "Loading Ecosystem Points balance";

  return (
    <Link
      href="/app/rewards"
      aria-label={label}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-[var(--depot-yellow)]/45 px-2.5 text-sm font-semibold tabular-nums text-[var(--depot-yellow)] transition-colors hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
    >
      <Coins className="h-4 w-4 shrink-0" aria-hidden="true" />
      {typeof points === "number" ? (
        <span>{points}</span>
      ) : (
        <Skeleton
          className="h-4 w-8 rounded-sm bg-[var(--depot-on-green)]/20"
          aria-hidden="true"
        />
      )}
    </Link>
  );
}

const DashboardHeader = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--depot-yellow)]/30 bg-[var(--depot-green-deep)] text-[var(--depot-on-green)]">
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-2 px-3 sm:px-5 lg:px-6">
        <BrandName variant="depot" homeLink="/app" />
        <div className="flex items-center gap-1.5 sm:gap-2">
          <EcosystemPointsPill />
          <ModeToggle className="rounded-sm border-[var(--depot-yellow)]/45 bg-transparent text-[var(--depot-on-green)] hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)]" />
          <Suspense fallback={<UserNavLoading />}>
            <UserNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
};

export default DashboardHeader;
