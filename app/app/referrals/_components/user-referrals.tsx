"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, Share2 } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import useProfile from "@/hooks/queries/use-profile";
import { env } from "@/env.mjs";

const emptySubscribe = () => () => {};

function UserReferralsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your Referrals"
      className="grid grid-cols-1 gap-4 md:grid-cols-2"
    >
      {Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4"
        >
          <Skeleton className="h-6 w-44 rounded-md" />
          <Skeleton className="h-9 w-32 rounded-md" />
          <Skeleton className="h-4 w-56 max-w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

export default function UserReferrals() {
  const { data, isLoading, error, refetch } = useProfile();
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const canShareViaPi =
    isHydrated &&
    typeof window !== "undefined" &&
    typeof window.Pi?.openShareDialog === "function";

  return (
    <AuthGate
      title="Sign in to view your referrals"
      description="Sign in with Pi Browser to get your invite link, track your referrals, and share MitiMara with friends."
      redirect="/app/referrals"
      loadingFallback={<UserReferralsSkeleton />}
    >
      {({ session }) => {
        const referralLink = `${env.NEXT_PUBLIC_PINET_URL}/app/invite?ref=${session.username}`;

        if (isLoading) {
          return <UserReferralsSkeleton />;
        }

        if (error || !data) {
          return (
            <ErrorStateCard
              title="Unable to load your referrals"
              description="We could not load your referral stats and invite link. Check your connection and try again."
              onRetry={() => {
                void refetch();
              }}
            />
          );
        }

        const verifiedCount = data.verifiedReferrals ?? 0;
        const invitedCount = data.noOfReferrals;
        const referralCountLabel = `${verifiedCount} Verified ${
          verifiedCount === 1 ? "Referral" : "Referrals"
        }`;

        const onCopy = async () => {
          if (!referralLink) {
            return;
          }

          try {
            await navigator.clipboard.writeText(referralLink);
            toast.success("Invite link copied");
          } catch {
            toast.error(
              "Unable to copy the invite link. Copy it manually instead.",
            );
          }
        };

        const onShare = async () => {
          if (
            !referralLink ||
            typeof window === "undefined" ||
            !window.Pi?.openShareDialog
          ) {
            return;
          }

          try {
            await window.Pi.openShareDialog(
              "Your MitiMara invite link",
              referralLink,
            );
          } catch {
            toast.error("Unable to open Pi sharing. Copy the link instead.");
          }
        };

        return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-col gap-1.5">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
            Your Referral Stats
          </CardTitle>
          <CardDescription>
            Friends who joined MitiMara with your invite link. You earn no
            shares just for a signup. You get +
            {epochShareWeights.referralActivate} referral shares when a
            friend&apos;s first open-world tree is confirmed, and +
            {epochShareWeights.referral90d} more when it passes the 90-day
            check. Shares settle into Pi every{" "}
            {epochEconomyConfig.epochDurationDays} days.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <p className="font-sans text-3xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
            {referralCountLabel}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
            {invitedCount} total invited signups
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Want the exact referral rules? Read{" "}
            <Link
              href="/docs/points-and-rewards"
              className="font-medium text-foreground underline underline-offset-2"
            >
              Points and rewards
            </Link>
            .
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-1.5">
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
            Your Referral Link
          </CardTitle>
          <CardDescription>
            Share your invite link with friends.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <input
            type="text"
            value={referralLink ?? ""}
            readOnly
            aria-label="Your referral link"
            className="min-h-11 w-full min-w-0 truncate rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 sm:flex-none"
              onClick={() => {
                void onCopy();
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
              Copy Link
            </Button>
            {canShareViaPi ? (
              <Button
                type="button"
                className="min-h-11 flex-1 sm:flex-none"
                onClick={() => {
                  void onShare();
                }}
              >
                <Share2 className="size-4" aria-hidden="true" />
                Share via Pi
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
        );
      }}
    </AuthGate>
  );
}
