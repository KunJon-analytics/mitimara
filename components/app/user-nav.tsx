"use client";

import { useState } from "react";
import Link from "next/link";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useCurrentSession from "@/components/providers/session-provider";
import useProfile from "@/hooks/queries/use-profile";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import { SupporterBadge } from "./supporter-badge";
import UserAvatar from "./user-avatar";
import UserNavLoading from "./user-nav-loading";
import UserNavLogout from "./user-nav-logout";
import { LoginButton } from "../marketing/layout/login-button";
import Subscribe from "../payments/subscribe";
import Donate from "../payments/donate";

export function UserNav() {
  const { session, status, isPending } = useCurrentSession();
  const { data: profile } = useProfile();
  const [donateOpen, setDonateOpen] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);

  if (isPending) {
    return <UserNavLoading />;
  }

  if (!session.isLoggedIn || status === "error") {
    return (
      <LoginButton
        size="sm"
        buttonText="Sign in"
        className="min-h-10 rounded-lg bg-pi px-3 text-xs font-bold text-pi-foreground hover:bg-pi/90"
      />
    );
  }

  const supporterActive = isActiveSupporter(profile?.supporterUntil);
  const freeRecs = profile?.freeAiRecsRemaining ?? 0;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Open account menu"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-border bg-transparent p-1 text-foreground transition-colors hover:border-pi/40 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=open]:border-pi/40"
        >
          <UserAvatar userId={session.id} size={30} />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60" align="end" forceMount>
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-semibold leading-none">
                  {session.username}
                </p>
                {supporterActive ? <SupporterBadge compact /> : null}
              </div>
              {profile ? (
                <p className="text-xs leading-snug text-muted-foreground tabular-nums">
                  {profile.points} Ecosystem Points · {profile.policingPoints}{" "}
                  Policing Points
                  {supporterActive ? (
                    <>
                      {" "}
                      · {freeRecs} free AI rec
                      {freeRecs === 1 ? "" : "s"}
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href="/app/my-trees">My Trees</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/app/local-bounty/creator/${session.id}`}>
                My Local Bounties
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/groves">Sponsor Groves</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/my-recommendations">Tree Recommendations</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/rewards">Rewards</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/referrals">Referrals</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/settings/appearance">Appearance</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/">Public Site</Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => setSubscribeOpen(true)}>
              Supporter &amp; Points
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDonateOpen(true)}>
              Donate Pi
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <UserNavLogout />
        </DropdownMenuContent>
      </DropdownMenu>
      <Subscribe
        open={subscribeOpen}
        onOpenChange={setSubscribeOpen}
        hideTrigger
      />
      <Donate open={donateOpen} onOpenChange={setDonateOpen} hideTrigger />
    </>
  );
}
