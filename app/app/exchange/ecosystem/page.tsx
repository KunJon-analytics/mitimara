"use client";

import { Suspense } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { format, formatDistanceToNow, isPast } from "date-fns";

import {
  AuthGateCard,
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useProfileRewards from "@/hooks/queries/use-profile-rewards";
import {
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
} from "@/config/rules";
import useCurrentSession from "@/components/providers/session-provider";
import { ExchangeDataTable } from "./_components/exchange-data-table";
import { ExchangePointsModal } from "./_components/exchange-points-modal";

function PointExchangeContent() {
  const { session, isPending } = useCurrentSession();
  const { data, isLoading, error, refetch } = useProfileRewards();

  if (isPending) {
    return <PointExchangeSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view Points Exchange"
        description="Sign in with Pi Browser to convert eligible Ecosystem Points into an outbound Pi Payment."
        redirect="/app/exchange/ecosystem"
      />
    );
  }

  if (isLoading) {
    return <PointExchangeSkeleton />;
  }

  if (error || !data) {
    return (
      <ErrorStateCard
        title="Unable to load Points Exchange"
        description="We could not load your Ecosystem Points eligibility and Points Exchange history. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  const {
    points,
    nextClaimDate,
    hasPendingExchange,
    exchangeHistory,
    verifiedOrPlantedAuthTrees,
  } = data;

  const nextClaim = new Date(nextClaimDate);
  const isClaimable = isPast(nextClaim);
  const hasEnoughPoints = points >= MIN_EXCHANGE_POINTS;
  const shortfall = Math.max(0, MIN_EXCHANGE_POINTS - points);
  const progress = Math.min(
    100,
    Math.max(0, (points / MIN_EXCHANGE_POINTS) * 100),
  );

  const disabledReasons: string[] = [];
  if (!hasEnoughPoints) {
    disabledReasons.push(
      `You are ${shortfall} Ecosystem Points short of the ${MIN_EXCHANGE_POINTS} minimum.`,
    );
  }
  if (!isClaimable) {
    disabledReasons.push(
      `Your ${REWARD_COOLDOWN_DAYS}-day cooldown unlocks ${format(nextClaim, "PPP")}.`,
    );
  }
  if (!verifiedOrPlantedAuthTrees) {
    disabledReasons.push(
      "Plant or verify at least one authentic Tree since your last Points Exchange.",
    );
  }
  if (hasPendingExchange) {
    disabledReasons.push("A pending Points Exchange is still processing.");
  }

  const isExchangeDisabled = disabledReasons.length > 0;

  const checklist = [
    {
      ok: hasEnoughPoints,
      icon: hasEnoughPoints ? CheckCircle2 : AlertCircle,
      title: "Minimum balance",
      description: `At least ${MIN_EXCHANGE_POINTS} Ecosystem Points (keeping the ${STARTER_POINTS} starter reserve).`,
    },
    {
      ok: isClaimable,
      icon: isClaimable ? CheckCircle2 : Clock,
      title: `${REWARD_COOLDOWN_DAYS}-day cooldown`,
      description: isClaimable
        ? "Your cooldown is complete and you can exchange again."
        : `Unlocks ${format(nextClaim, "PPP")} (${formatDistanceToNow(nextClaim, { addSuffix: true })}).`,
    },
    {
      ok: verifiedOrPlantedAuthTrees,
      icon: verifiedOrPlantedAuthTrees ? CheckCircle2 : AlertCircle,
      title: "Recent verified activity",
      description:
        "Plant or verify at least one authentic Tree since your last Points Exchange.",
    },
    {
      ok: !hasPendingExchange,
      icon: !hasPendingExchange ? CheckCircle2 : AlertCircle,
      title: "No pending exchange",
      description: hasPendingExchange
        ? "A pending Points Exchange is still processing."
        : "No pending Points Exchange is processing.",
    },
  ] as const;

  return (
    <Tabs defaultValue="exchange" className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-sm border border-border bg-card p-1 sm:inline-grid sm:w-auto">
        <TabsTrigger
          value="exchange"
          className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
        >
          Exchange Points
        </TabsTrigger>
        <TabsTrigger
          value="history"
          className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
        >
          Exchange History
        </TabsTrigger>
      </TabsList>

      <TabsContent value="exchange" className="mt-0 space-y-4">
        <section
          aria-label="Balance and eligibility"
          className="space-y-5 rounded-sm border border-border bg-card p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
                Balance &amp; Eligibility
              </h2>
              <p className="text-sm text-muted-foreground">
                Convert eligible Ecosystem Points above your starter reserve
                into an outbound Pi Payment.
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-display text-3xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
                {points}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Ecosystem Points / {MIN_EXCHANGE_POINTS} minimum
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div
              role="progressbar"
              aria-label="Ecosystem Points toward minimum balance"
              aria-valuemin={0}
              aria-valuemax={MIN_EXCHANGE_POINTS}
              aria-valuenow={Math.min(points, MIN_EXCHANGE_POINTS)}
              className="h-2.5 w-full overflow-hidden rounded-sm border border-border bg-muted"
            >
              <div
                className={`h-full transition-[width] ${
                  hasEnoughPoints ? "bg-success" : "bg-primary"
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              <span>
                {hasEnoughPoints
                  ? `Minimum balance met with the ${STARTER_POINTS} starter reserve kept.`
                  : `${shortfall} Ecosystem Points short of ${MIN_EXCHANGE_POINTS}.`}
              </span>
              <span>{Math.round(progress)}%</span>
            </div>
          </div>

          <ul className="space-y-3">
            {checklist.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3">
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      item.ok ? "text-success" : "text-destructive"
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-foreground">
                      {item.title}
                    </p>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="space-y-2">
          <ExchangePointsModal disabled={isExchangeDisabled} />
          {isExchangeDisabled ? (
            <p className="mx-auto max-w-xl text-center text-xs leading-relaxed text-muted-foreground">
              Exchange unavailable: {disabledReasons.join(" ")}
            </p>
          ) : null}
        </div>
      </TabsContent>

      <TabsContent value="history" className="mt-0">
        <section className="space-y-4 rounded-sm border border-border bg-card p-5">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
              Exchange History
            </h2>
            <p className="text-sm text-muted-foreground">
              Your past Points Exchange activity.
            </p>
          </div>
          <ExchangeDataTable data={exchangeHistory} />
        </section>
      </TabsContent>
    </Tabs>
  );
}

export default function PointExchangePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Points Exchange"
        backHref="/app/rewards"
        backLabel="Rewards"
        description="Convert eligible Ecosystem Points above your starter reserve into an outbound Pi Payment."
      />
      <Suspense fallback={<PointExchangeSkeleton />}>
        <PointExchangeContent />
      </Suspense>
    </div>
  );
}

function PointExchangeSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Points Exchange"
      className="space-y-4"
    >
      <Skeleton className="h-11 w-full max-w-xs rounded-sm" />
      <div className="space-y-5 rounded-sm border border-border bg-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48 rounded-sm" />
            <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
          </div>
          <Skeleton className="h-9 w-32 rounded-sm" />
        </div>
        <Skeleton className="h-3 w-full rounded-sm" />
        <div className="space-y-3">
          <Skeleton className="h-10 w-full rounded-sm" />
          <Skeleton className="h-10 w-full rounded-sm" />
          <Skeleton className="h-10 w-full rounded-sm" />
          <Skeleton className="h-10 w-full rounded-sm" />
        </div>
      </div>
      <Skeleton className="h-11 w-full rounded-sm" />
    </div>
  );
}
