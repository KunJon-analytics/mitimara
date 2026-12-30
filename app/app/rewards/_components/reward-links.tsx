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
      "Look back at your old Points Exchange records. That program has ended, and Pi payouts now run through 28-day reward cycles.",
    href: "/app/exchange/ecosystem",
    cta: "Open Points Exchange Archive",
  },
  {
    icon: Coins,
    title: "Local Bounty Payouts",
    description:
      "View and claim your share of Pi from local tree drives you joined.",
    href: "/app/rewards/bounty-contest",
    cta: "Open Local Bounty Payouts",
  },
] as const;

export default function RewardLinks() {
  const { session, isPending: isSessionPending } = useCurrentSession();
  const { data, isLoading } = useProfile();

  const isBusy =
    isSessionPending || (session.isLoggedIn && isLoading && !data);

  return (
    <div className="flex flex-col gap-2">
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
                      ? "unclaimed payout"
                      : "unclaimed payouts"
                  }`
                : undefined;

          return (
            <Card key={link.href} className="flex h-full flex-col">
              <CardHeader className="flex flex-col p-5 pb-3 gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary"
                    aria-hidden="true"
                  >
                    <Icon className="size-5" />
                  </div>
                  <div className="flex flex-col min-w-0 gap-1">
                    <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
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
                    className="flex flex-col gap-2"
                  >
                    <Skeleton className="h-7 w-36 rounded-md" />
                    <Skeleton className="h-3 w-44 rounded-md" />
                  </div>
                ) : session.isLoggedIn && metric ? (
                  <p className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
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
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </CardFooter>
            </Card>
          );
        })}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Full rules live in{" "}
        <Link
          href="/docs/points-and-rewards"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Points and rewards
        </Link>{" "}
        and{" "}
        <Link
          href="/docs/local-bounties-and-escrow"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Local Bounties and escrow
        </Link>
        .
      </p>
    </div>
  );
}
