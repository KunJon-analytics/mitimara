"use client";

import Link from "next/link";
import { Archive, ArrowRight, Coins } from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import useProfile from "@/hooks/queries/use-profile";

const links = [
  {
    icon: Archive,
    title: "Points Exchange Archive",
    description:
      "Review your historical Points Exchange records. Legacy Points Exchanges have ended and payouts now run through 28-day Reward Epochs.",
    href: "/app/exchange/ecosystem",
    cta: "Open Points Exchange Archive",
  },
  {
    icon: Coins,
    title: "Legacy Bounty Claims",
    description:
      "View and claim your share of ended QUICK_PLANTING Local Bounty Pi reward pools.",
    href: "/app/rewards/bounty-contest",
    cta: "View Legacy Bounty Claims",
  },
] as const;

export default function RewardLinks() {
  const { session, isPending: isSessionPending } = useCurrentSession();
  const { data, isLoading } = useProfile();

  const isBusy =
    isSessionPending || (session.isLoggedIn && isLoading && !data);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {links.map((link, index) => {
        const Icon = link.icon;
        const metric =
          index === 0
            ? session.isLoggedIn
              ? "Read-only archive"
              : undefined
            : session.isLoggedIn && data
              ? `${data.bountyRewards.length} ${
                  data.bountyRewards.length === 1
                    ? "unclaimed Bounty Claim"
                    : "unclaimed Bounty Claims"
                }`
              : undefined;

        return (
          <Card key={link.href} className="flex h-full flex-col">
            <CardHeader className="space-y-3 p-5 pb-3">
              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-primary"
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                    {link.title}
                  </CardTitle>
                  <CardDescription>{link.description}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 px-5 pb-4 pt-0">
              {isBusy ? (
                <div
                  role="status"
                  aria-label={`Loading ${link.title}`}
                  className="space-y-2"
                >
                  <Skeleton className="h-7 w-36 rounded-sm" />
                  <Skeleton className="h-3 w-44 rounded-sm" />
                </div>
              ) : session.isLoggedIn && metric ? (
                <p className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground tabular-nums">
                  {metric}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Sign in with Pi Browser to view your history and claims.
                </p>
              )}
            </CardContent>
            <CardFooter className="mt-auto border-t border-border px-5 py-3.5">
              <Link
                href={link.href}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {link.cta}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}
