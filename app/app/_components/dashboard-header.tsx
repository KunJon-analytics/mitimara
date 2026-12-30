"use client";

import Link from "next/link";
import { Coins } from "lucide-react";

import { BrandName } from "@/components/marketing/layout/brand-name";
import { ModeToggle } from "@/components/common/mode-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { UserNav } from "@/components/app/user-nav";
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
      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-pi/40 bg-pi-soft px-3 text-sm font-medium tabular-nums text-pi transition-colors hover:bg-pi hover:text-pi-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Coins className="size-4 shrink-0" aria-hidden="true" />
      {typeof points === "number" ? (
        <span>{points}</span>
      ) : (
        <Skeleton
          className="h-4 w-8 rounded-full bg-pi/20"
          aria-hidden="true"
        />
      )}
    </Link>
  );
}

const DashboardHeader = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background text-foreground">
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-2 px-3 sm:px-5 lg:px-6">
        <BrandName homeLink="/app" />
        <div className="flex items-center gap-1.5 sm:gap-2">
          <EcosystemPointsPill />
          <ModeToggle />
          <UserNav />
        </div>
      </div>
    </header>
  );
};

export default DashboardHeader;
