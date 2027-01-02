"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  LogIn,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { claimOperationalRefill } from "@/actions/rewards/claim-operational-refill";
import { AuthGate } from "@/components/app/auth-gate";
import { InfoDrawer } from "@/components/app/info-surface";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { epochEconomyConfig } from "@/config/rules";
import useEpochRewards from "@/hooks/queries/use-epoch-rewards";
import { AccountCard } from "./account-card";
import { AdoptionBonusClaims } from "./adoption-bonus-claims";
import { ClaimRequestError, postClaimRequest } from "./claim-request";
import { EpochPanel } from "./epoch-panel";
import { formatPiAmount } from "./rewards-format";
import { TrancheClaims } from "./tranche-claims";

type ClaimFeedback = {
  tone: "success" | "error";
  message: string;
  needsAuth?: boolean;
};

function RewardsDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading rewards"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-6 w-48 rounded-md" />
            <Skeleton className="h-4 w-72 max-w-full rounded-md" />
          </div>
          <Skeleton className="h-16 w-44 rounded-md" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-36 w-full rounded-md" />
          <Skeleton className="h-36 w-full rounded-md" />
          <Skeleton className="h-36 w-full rounded-md" />
        </div>
      </div>
      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-3">
        <Skeleton className="h-6 w-40 rounded-md" />
        <Skeleton className="h-16 w-full rounded-md" />
      </div>
    </div>
  );
}

function extractAmount(
  payload: Record<string, unknown>,
  ...keys: string[]
): number | null {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

export default function RewardsDashboard() {
  const { accessToken, session, login } = useCurrentSession();
  const { data, isLoading, error, refetch } = useEpochRewards();
  const queryClient = useQueryClient();

  const [claimingEpochId, setClaimingEpochId] = useState<string | null>(null);
  const [claimingTrancheId, setClaimingTrancheId] = useState<string | null>(
    null,
  );
  const [claimingRewardId, setClaimingRewardId] = useState<string | null>(
    null,
  );
  const [claimingRefill, setClaimingRefill] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<ClaimFeedback | null>(
    null,
  );

  async function invalidateRewardQueries() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["epoch-rewards", session.id],
      }),
      queryClient.invalidateQueries({ queryKey: ["profile", session.id] }),
      queryClient.invalidateQueries({
        queryKey: ["profile-rewards", session.id],
      }),
    ]);
  }

  async function handleClaimEpoch(claimId: string) {
    if (claimingEpochId !== null) return;
    if (!accessToken) {
      const message =
        "Your session expired. Sign in with Pi to claim this payout.";
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth: true });
      return;
    }
    setClaimingEpochId(claimId);
    setClaimFeedback(null);
    try {
      const result = await postClaimRequest(
        `/api/payments/epoch/${claimId}/claim`,
        accessToken,
      );
      const amount = extractAmount(result, "amountPi", "amount");
      const message =
        amount !== null
          ? `Reward payout claim submitted: π ${formatPiAmount(amount)}. Pi is being sent to your wallet.`
          : "Reward payout claim submitted. Pi is being sent to your wallet.";
      toast.success(message);
      setClaimFeedback({ tone: "success", message });
      await invalidateRewardQueries();
    } catch (claimError) {
      const message =
        claimError instanceof Error
          ? claimError.message
          : "Could not claim this reward payout. Please try again.";
      const needsAuth =
        claimError instanceof ClaimRequestError && claimError.status === 401;
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth });
    } finally {
      setClaimingEpochId(null);
    }
  }

  async function handleClaimTranche(trancheRewardId: string) {
    if (claimingTrancheId !== null) return;
    if (!accessToken) {
      const message =
        "Your session expired. Sign in with Pi to claim this payout.";
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth: true });
      return;
    }
    setClaimingTrancheId(trancheRewardId);
    setClaimFeedback(null);
    try {
      const result = await postClaimRequest(
        `/api/payments/bounty-tranche/${trancheRewardId}/claim`,
        accessToken,
      );
      const amount = extractAmount(result, "amount");
      const message =
        amount !== null
          ? `Staged payout claim submitted: π ${formatPiAmount(amount)}.`
          : "Staged payout claim submitted.";
      toast.success(message);
      setClaimFeedback({ tone: "success", message });
      await invalidateRewardQueries();
    } catch (claimError) {
      const message =
        claimError instanceof Error
          ? claimError.message
          : "Could not claim this staged payout. Please try again.";
      const needsAuth =
        claimError instanceof ClaimRequestError && claimError.status === 401;
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth });
    } finally {
      setClaimingTrancheId(null);
    }
  }

  async function handleClaimAdoptionBonus(rewardId: string) {
    if (claimingRewardId !== null) return;
    if (!accessToken) {
      const message =
        "Your session expired. Sign in with Pi to claim this bonus.";
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth: true });
      return;
    }
    setClaimingRewardId(rewardId);
    setClaimFeedback(null);
    try {
      const result = await postClaimRequest(
        `/api/payments/adoption-bonus/${rewardId}/claim`,
        accessToken,
      );
      const amount = extractAmount(result, "amount");
      const message =
        amount !== null
          ? `Adoption survival bonus claim submitted: π ${formatPiAmount(amount)}.`
          : "Adoption survival bonus claim submitted.";
      toast.success(message);
      setClaimFeedback({ tone: "success", message });
      await invalidateRewardQueries();
    } catch (claimError) {
      const message =
        claimError instanceof Error
          ? claimError.message
          : "Could not claim this adoption bonus. Please try again.";
      const needsAuth =
        claimError instanceof ClaimRequestError && claimError.status === 401;
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth });
    } finally {
      setClaimingRewardId(null);
    }
  }

  async function handleClaimRefill() {
    if (!accessToken) {
      const message =
        "Your session expired. Sign in with Pi to claim your top-up.";
      toast.error(message);
      setClaimFeedback({ tone: "error", message, needsAuth: true });
      return;
    }
    if (claimingRefill) return;
    setClaimingRefill(true);
    try {
      const result = await claimOperationalRefill(accessToken);
      if (result.success) {
        toast.success(`Top-up claimed. You now have ${result.points} points.`);
        await invalidateRewardQueries();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Could not claim the top-up. Please try again.");
    } finally {
      setClaimingRefill(false);
    }
  }

  return (
    <AuthGate
      title="Sign in to view your rewards"
      description="Sign in with Pi Browser to see this 28-day payout cycle, claim Pi rewards and Local Bounty payouts, and check your trust level and points."
      redirect="/app/rewards"
      loadingFallback={<RewardsDashboardSkeleton />}
    >
      {() => {
        if (isLoading) {
          return <RewardsDashboardSkeleton />;
        }

        if (error || !data) {
          return (
            <ErrorStateCard
              title="Unable to load your rewards"
              description="We could not load your payout cycle, claims, and trust status. Check your connection and try again."
              onRetry={() => {
                void refetch();
              }}
            />
          );
        }

        return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Reward cycle #{data.epoch?.epochNumber ?? "next"} pays out after{" "}
          {epochEconomyConfig.epochDurationDays} days.
        </p>
        <InfoDrawer
          title="How reward cycles work"
          description="The 28-day cycle rules, payout caps, claim window, and stranded payout recovery."
          triggerLabel="How reward cycles work"
          triggerAriaLabel="How reward cycles work"
          triggerVariant="outline"
          triggerSize="sm"
        >
          <h2>28-day cycles</h2>
          <p>
            Each reward cycle lasts {epochEconomyConfig.epochDurationDays}{" "}
            days. When it closes, up to{" "}
            {Math.round(epochEconomyConfig.potReleaseFraction * 100)}% of each
            active pool (minimum {epochEconomyConfig.minActivePotPi} Pi) is
            shared across planters, verifiers, reporters, and referrers.
          </p>
          <h2>Payout caps</h2>
          <ul>
            <li>
              Per-share ceilings: π{" "}
              {epochEconomyConfig.maxPiPerShare.WORK} per Work share, π{" "}
              {epochEconomyConfig.maxPiPerShare.POLICING} per Reports share,
              and π {epochEconomyConfig.maxPiPerShare.REFERRAL} per Referral
              share.
            </li>
            <li>
              Concentration cap: one person can earn at most{" "}
              {Math.round(epochEconomyConfig.workConcentrationCap * 100)}% of
              the Work pool once there are{" "}
              {epochEconomyConfig.workConcentrationMinEarners} or more earners.
            </li>
          </ul>
          <h2>Claim window</h2>
          <p>
            Payouts below the π {epochEconomyConfig.minClaimPi} minimum roll
            over as shares into the next cycle. Claimable Pi can be collected
            for {epochEconomyConfig.claimExpiryDays} days; unclaimed payouts
            return to their open pool.
          </p>
          <h2>Stranded payouts</h2>
          <p>
            If a claim does not start a Pi payment within{" "}
            {epochEconomyConfig.claimReconcileGraceMinutes} minutes, it
            recovers automatically: it retries while still inside the{" "}
            {epochEconomyConfig.claimExpiryDays}-day window, or returns to the
            pool once expired.
          </p>
          <p>
            <Link href="/docs/points-and-rewards">
              Read the Points and rewards rules
            </Link>
          </p>
        </InfoDrawer>
      </div>
      {claimFeedback ? (
        <div
          role={claimFeedback.tone === "success" ? "status" : "alert"}
          className={
            claimFeedback.tone === "success"
              ? "flex items-start gap-2.5 rounded-lg border border-success/40 bg-success/10 p-3 text-sm"
              : "flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
          }
        >
          {claimFeedback.tone === "success" ? (
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-success"
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
          )}
          <div className="flex flex-col min-w-0 flex-1 gap-2">
            <p className="break-words leading-relaxed text-foreground">
              {claimFeedback.message}
            </p>
            {claimFeedback.needsAuth ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="min-h-10 sm:min-h-11"
                  onClick={() => {
                    void login({ redirect: "/app/rewards" });
                  }}
                >
                  <LogIn className="size-4" aria-hidden="true" />
                  Sign in with Pi
                </Button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setClaimFeedback(null)}
            aria-label="Dismiss claim message"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <EpochPanel
        epoch={data.epoch}
        epochClaims={data.epochClaims}
        claimingClaimId={claimingEpochId}
        onClaimEpoch={(claimId) => {
          void handleClaimEpoch(claimId);
        }}
      />
      <TrancheClaims
        trancheRewards={data.trancheRewards}
        claimingTrancheId={claimingTrancheId}
        onClaimTranche={(trancheRewardId) => {
          void handleClaimTranche(trancheRewardId);
        }}
      />
      <AdoptionBonusClaims
        adoptionRewards={data.adoptionRewards ?? []}
        claimingRewardId={claimingRewardId}
        onClaimReward={(rewardId) => {
          void handleClaimAdoptionBonus(rewardId);
        }}
      />
      <AccountCard
        account={data.account}
        claimingRefill={claimingRefill}
        onClaimRefill={() => {
          void handleClaimRefill();
        }}
      />
    </div>
        );
      }}
    </AuthGate>
  );
}
