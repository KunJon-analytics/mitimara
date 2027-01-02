"use client";

import { Leaf, Play, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { adRewardConfig, operationalPointsConfig } from "@/config/rules";
import {
  usePiRewardedAd,
  type AdRewardType,
} from "@/hooks/use-pi-rewarded-ad";
import { cn } from "@/lib/utils";

export function RewardedAdCard() {
  if (process.env.NEXT_PUBLIC_PI_ADS_ENABLED !== "true") {
    return null;
  }
  return <RewardedAdCardInner />;
}

function RewardedAdCardInner() {
  const {
    isFeatureEnabled,
    supportState,
    isWatching,
    lastOutcome,
    watchRewardedAd,
  } = usePiRewardedAd();

  if (!isFeatureEnabled || supportState === "disabled") {
    return null;
  }

  const pointsPerAd = adRewardConfig.pointsPerRewardedAd;
  const freeAiRecsPerAd = adRewardConfig.freeAiRecsPerRewardedAd;
  const maxPerDay = adRewardConfig.maxRewardedAdsPerUtcDay;
  const softCap = operationalPointsConfig.activitySoftCap;

  return (
    <Card className="rounded-xl border border-border bg-card text-card-foreground">
      <CardHeader className="gap-2 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="font-sans text-xl font-semibold leading-tight tracking-[-0.015em] text-foreground">
              Earn credits with a rewarded ad
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed text-muted-foreground">
              Watch a short Pi Ad Network video and choose +
              <span className="tabular-nums">{pointsPerAd}</span> Operational
              Points or +<span className="tabular-nums">{freeAiRecsPerAd}</span>{" "}
              Free AI Tree Rec. Credits are added only after Pi confirms the ad
              on the server.
            </CardDescription>
          </div>
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary"
            aria-hidden="true"
          >
            <Play className="size-5" />
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-5 pt-0">
        {supportState === "checking" ? (
          <p
            role="status"
            className="text-xs leading-relaxed text-muted-foreground"
          >
            Checking rewarded ad availability...
          </p>
        ) : supportState === "outside_pi_browser" ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Open MitiMara in Pi Browser to watch rewarded ads and earn credits.
          </p>
        ) : supportState === "unsupported" ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Rewarded ads aren&apos;t supported in this Pi Browser version.
            Update Pi Browser in your app store, then reopen MitiMara.
          </p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 justify-start whitespace-normal text-left"
                disabled={isWatching}
                onClick={() =>
                  void watchRewardedAd(
                    "OPERATIONAL_POINTS" satisfies AdRewardType,
                  )
                }
              >
                <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">
                    +<span className="tabular-nums">{pointsPerAd}</span>{" "}
                    Operational Points
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Pauses at the{" "}
                    <span className="tabular-nums">{softCap}</span>-point soft
                    cap
                  </span>
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 justify-start whitespace-normal text-left"
                disabled={isWatching}
                onClick={() =>
                  void watchRewardedAd("FREE_AI_REC" satisfies AdRewardType)
                }
              >
                <Leaf className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">
                    +<span className="tabular-nums">{freeAiRecsPerAd}</span>{" "}
                    Free AI Tree Rec
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    For one AI tree recommendation
                  </span>
                </span>
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
              <span className="font-medium text-foreground">0 Epoch Shares</span>{" "}
              · Max{" "}
              <span className="font-medium text-foreground">{maxPerDay}</span>{" "}
              per day · Verified by Pi Ad Network
            </p>
          </>
        )}
        {isWatching ? (
          <p
            role="status"
            className="text-xs leading-relaxed text-muted-foreground"
          >
            Waiting for Pi Ad Network to confirm your ad...
          </p>
        ) : null}
        {lastOutcome ? (
          <p
            role={lastOutcome.ok ? "status" : "alert"}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs leading-relaxed",
              lastOutcome.ok
                ? "border-success/35 bg-success/10 text-foreground"
                : "border-warning/40 bg-warning/10 text-foreground",
            )}
          >
            {lastOutcome.message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function RewardedFreeAiRecBoost({ className }: { className?: string }) {
  if (process.env.NEXT_PUBLIC_PI_ADS_ENABLED !== "true") {
    return null;
  }
  return <RewardedFreeAiRecBoostInner className={className} />;
}

function RewardedFreeAiRecBoostInner({ className }: { className?: string }) {
  const { isFeatureEnabled, supportState, isWatching, lastOutcome, watchRewardedAd } =
    usePiRewardedAd();

  if (
    !isFeatureEnabled ||
    supportState === "disabled" ||
    supportState === "outside_pi_browser"
  ) {
    return null;
  }

  const freeAiRecsPerAd = adRewardConfig.freeAiRecsPerRewardedAd;

  if (supportState === "checking") {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Checking rewarded ad availability...
      </p>
    );
  }

  if (supportState === "unsupported") {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Update Pi Browser to earn +
        <span className="tabular-nums">{freeAiRecsPerAd}</span> Free AI Tree Rec
        with a rewarded ad.
      </p>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 w-full whitespace-normal text-left sm:w-fit"
        disabled={isWatching}
        onClick={() => void watchRewardedAd("FREE_AI_REC" satisfies AdRewardType)}
      >
        <Play className="size-4 shrink-0" aria-hidden="true" />
        <span>
          {isWatching
            ? "Waiting for Pi Ad Network..."
            : `Watch a rewarded ad for +${freeAiRecsPerAd} Free AI Tree Rec`}
        </span>
      </Button>
      {lastOutcome ? (
        <p
          role={lastOutcome.ok ? "status" : "alert"}
          className={cn(
            "rounded-lg border px-3 py-2 text-xs leading-relaxed",
            lastOutcome.ok
              ? "border-success/35 bg-success/10 text-foreground"
              : "border-warning/40 bg-warning/10 text-foreground",
          )}
        >
          {lastOutcome.message}
        </p>
      ) : null}
    </div>
  );
}
