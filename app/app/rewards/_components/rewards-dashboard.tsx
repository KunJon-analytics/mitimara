"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { claimOperationalRefill } from "@/actions/rewards/claim-operational-refill";
import {
  AuthGateCard,
  ErrorStateCard,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Skeleton } from "@/components/ui/skeleton";
import useEpochRewards from "@/hooks/queries/use-epoch-rewards";
import { AccountCard } from "./account-card";
import { postClaimRequest } from "./claim-request";
import { EpochPanel } from "./epoch-panel";
import { formatPiAmount } from "./rewards-format";
import { TrancheClaims } from "./tranche-claims";

function RewardsDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Reward Epochs"
      className="space-y-4"
    >
      <div className="space-y-4 rounded-sm border border-border bg-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48 rounded-sm" />
            <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
          </div>
          <Skeleton className="h-16 w-44 rounded-sm" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-36 w-full rounded-sm" />
          <Skeleton className="h-36 w-full rounded-sm" />
          <Skeleton className="h-36 w-full rounded-sm" />
        </div>
      </div>
      <div className="space-y-3 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-40 rounded-sm" />
        <Skeleton className="h-16 w-full rounded-sm" />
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
  const {
    accessToken,
    session,
    isPending: isSessionPending,
  } = useCurrentSession();
  const { data, isLoading, error, refetch } = useEpochRewards();
  const queryClient = useQueryClient();

  const [claimingEpochId, setClaimingEpochId] = useState<string | null>(null);
  const [claimingTrancheId, setClaimingTrancheId] = useState<string | null>(
    null,
  );
  const [claimingRefill, setClaimingRefill] = useState(false);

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
    if (!accessToken || claimingEpochId !== null) return;
    setClaimingEpochId(claimId);
    try {
      const result = await postClaimRequest(
        `/api/payments/epoch/${claimId}/claim`,
        accessToken,
      );
      const amount = extractAmount(result, "amountPi", "amount");
      toast.success(
        amount !== null
          ? `Epoch payout claimed: π ${formatPiAmount(amount)}.`
          : "Epoch payout claimed.",
      );
      await invalidateRewardQueries();
    } catch (claimError) {
      toast.error(
        claimError instanceof Error
          ? claimError.message
          : "Unable to claim this Epoch payout. Please try again.",
      );
    } finally {
      setClaimingEpochId(null);
    }
  }

  async function handleClaimTranche(trancheRewardId: string) {
    if (!accessToken || claimingTrancheId !== null) return;
    setClaimingTrancheId(trancheRewardId);
    try {
      const result = await postClaimRequest(
        `/api/payments/bounty-tranche/${trancheRewardId}/claim`,
        accessToken,
      );
      const amount = extractAmount(result, "amount");
      toast.success(
        amount !== null
          ? `Tranche claim submitted: π ${formatPiAmount(amount)}.`
          : "Tranche claim submitted.",
      );
      await invalidateRewardQueries();
    } catch (claimError) {
      toast.error(
        claimError instanceof Error
          ? claimError.message
          : "Unable to claim this tranche. Please try again.",
      );
    } finally {
      setClaimingTrancheId(null);
    }
  }

  async function handleClaimRefill() {
    if (!accessToken || claimingRefill) return;
    setClaimingRefill(true);
    try {
      const result = await claimOperationalRefill(accessToken);
      if (result.success) {
        toast.success(
          `Rescue refill claimed. Operational points balance: ${result.points}.`,
        );
        await invalidateRewardQueries();
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Unable to claim the rescue refill. Please try again.");
    } finally {
      setClaimingRefill(false);
    }
  }

  if (isSessionPending) {
    return <RewardsDashboardSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view Reward Epochs"
        description="Sign in with Pi Browser to see the active 28-day Reward Epoch, claim payouts and Survival Escrow tranches, and check your Trust Tier and operational points."
        redirect="/app/rewards"
      />
    );
  }

  if (isLoading) {
    return <RewardsDashboardSkeleton />;
  }

  if (error || !data) {
    return (
      <ErrorStateCard
        title="Unable to load Reward Epochs"
        description="We could not load your Reward Epoch summary, claims, and account standing. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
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
      <AccountCard
        account={data.account}
        claimingRefill={claimingRefill}
        onClaimRefill={() => {
          void handleClaimRefill();
        }}
      />
    </div>
  );
}
