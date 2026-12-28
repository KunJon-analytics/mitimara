"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Leaf, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createTree } from "@/actions/tree/create-tree";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import Subscribe from "@/components/payments/subscribe";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Skeleton } from "@/components/ui/skeleton";
import {
  epochShareWeights,
  operationalPointsConfig,
  subscriptionConfig,
  trustTierConfig,
} from "@/config/rules";
import useProfile from "@/hooks/queries/use-profile";
import { isWithinEvent } from "@/lib/local-bounty/utils";
import { computeEffectiveStake } from "@/lib/trees/rules/trust";
import ConfirmTreeModal from "./confirm-tree-modal";

type LocalHunt = {
  id: string;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
};

type PlantTreeFormProps = {
  localhunt?: LocalHunt;
  initialSpecies?: string;
};

function FormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading planting form"
      className="space-y-3 rounded-sm border border-border bg-card p-5"
    >
      <Skeleton className="h-5 w-48 rounded-sm" />
      <Skeleton className="h-4 w-full max-w-md rounded-sm" />
      <div className="grid gap-2 sm:grid-cols-3">
        <Skeleton className="h-14 rounded-sm" />
        <Skeleton className="h-14 rounded-sm" />
        <Skeleton className="h-14 rounded-sm" />
      </div>
      <Skeleton className="h-11 w-full rounded-sm sm:w-44" />
    </div>
  );
}

const PlantTreeForm = ({ localhunt, initialSpecies }: PlantTreeFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSubmitting, startTransition] = useTransition();
  const [recommendedSpecies, setRecommendedSpecies] = useState<
    string | undefined
  >(() => {
    const trimmed = initialSpecies?.trim();
    return trimmed ? trimmed.slice(0, 120) : undefined;
  });

  const {
    session,
    isPending: isSessionPending,
    accessToken,
  } = useCurrentSession();
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    state: { latitude, longitude, error: locationError, loading: locationLoading },
  } = useCurrentLocation();

  const noTreeLocation = latitude === null || longitude === null;
  const withinBounty =
    localhunt && latitude !== null && longitude !== null
      ? isWithinEvent({
          eventLat: localhunt.centerLatitude,
          eventLng: localhunt.centerLongitude,
          eventRadius: localhunt.radius,
          userLat: latitude,
          userLng: longitude,
        })
      : null;
  const canPlantTreeForBounty = !localhunt || Boolean(withinBounty?.withinEvent);

  async function handleConfirm() {
    if (localhunt && !canPlantTreeForBounty) {
      toast.error("Outside Local Bounty radius", {
        description: `Move within ${localhunt.radius} km of the Local Bounty center, or plant a standard Tree from the Plant Tree page.`,
      });
      return;
    }

    if (!session.isLoggedIn) {
      toast.error("Sign in to plant a Tree.");
      return;
    }

    if (latitude === null || longitude === null) {
      toast.error("Waiting for your GPS location.");
      return;
    }

    startTransition(async () => {
      try {
        const createTreeparams = {
          latitude,
          longitude,
          accessToken,
          localBountyId: localhunt?.id,
          ...(recommendedSpecies ? { speciesName: recommendedSpecies } : {}),
        };
        const result = await createTree(createTreeparams);

        if (result.success) {
          toast.success("Tree created. Add Tree Evidence next.");
          queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
          queryClient.invalidateQueries({ queryKey: ["my-trees", session.id] });
          router.push(`/app/tree/${result.treeId}`);
        } else {
          toast.error(result.error || "Unable to create Tree");
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  if (isSessionPending) {
    return <FormSkeleton />;
  }

  if (!session.isLoggedIn) {
    return null;
  }

  if (isProfileLoading) {
    return <FormSkeleton />;
  }

  if (profileError) {
    return (
      <ErrorStateCard
        title="Unable to load your Ecosystem Points"
        description="We could not load your Ecosystem Points balance. Try again before planting a Tree."
        onRetry={() => {
          void refetchProfile();
        }}
      />
    );
  }

  const points = profile?.points ?? 0;
  const effectiveStake = computeEffectiveStake(
    trustTierConfig.baseStakes.PLANTING,
    profile?.trustTier ?? "SEEDLING",
  );
  const hasEnoughPoints = points >= effectiveStake;
  const shortfall = Math.max(0, effectiveStake - points);

  return (
    <section
      aria-labelledby="plant-tree-confirm-heading"
      className="space-y-4 rounded-sm border border-border bg-card p-4 text-card-foreground sm:p-5"
    >
      <div className="space-y-1.5">
        {recommendedSpecies ? (
          <div className="inline-flex max-w-full items-center gap-1.5 rounded-sm border border-primary/40 bg-primary/10 py-1 pl-2.5 pr-1 text-xs font-semibold text-foreground">
            <Leaf className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 truncate">
              Recommended species: {recommendedSpecies}
            </span>
            <button
              type="button"
              onClick={() => setRecommendedSpecies(undefined)}
              aria-label={`Dismiss recommended species ${recommendedSpecies}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <h2
          id="plant-tree-confirm-heading"
          className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
        >
          Confirm Tree Planting
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Stake{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {effectiveStake} operational Ecosystem Points
          </span>
          . An authentic PLANTING refunds your stake, adds{" "}
          <span className="font-semibold tabular-nums text-foreground">
            +{operationalPointsConfig.plantingRefill} operational points
          </span>
          , and earns{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {epochShareWeights.planting} WORK Epoch Shares
          </span>{" "}
          {`(+${epochShareWeights.survival90d} at 90-day survival, +${epochShareWeights.survival365d} at 1-year survival)`}{" "}
          on open-world Trees, or Survival Escrow tranches inside a Local
          Bounty.
        </p>
      </div>

      {!hasEnoughPoints ? (
        <div className="space-y-3 rounded-sm border border-warning/40 bg-warning/10 p-4">
          <p className="text-sm leading-relaxed text-foreground">
            You need {shortfall} more operational Ecosystem Points to plant a
            Tree. You have {points} and need {effectiveStake}.
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            If you hold fewer than{" "}
            {operationalPointsConfig.rescueRefillAmount} points, have no
            pending Trees, and are not RESTRICTED, you can claim a{" "}
            {`+${operationalPointsConfig.rescueRefillAmount}`} rescue refill
            once every {operationalPointsConfig.rescueRefillCooldownDays} days
            on the{" "}
            <Link
              href="/app/rewards"
              className="font-medium text-foreground underline underline-offset-2"
            >
              Rewards
            </Link>{" "}
            page. A {subscriptionConfig.fee} Pi Supporter subscription adds{" "}
            {`+${subscriptionConfig.userPointsPerPi}`} operational points,{" "}
            {operationalPointsConfig.supporterDurationDays} days of Supporter
            status, and {operationalPointsConfig.supporterFreeAiRecs} free AI
            Tree Recommendations with 0 Epoch Shares.
          </p>
          <Subscribe
            className="min-h-11 w-full sm:w-auto"
            buttonText="Subscribe for Ecosystem Points"
            modalDescription={`You need ${shortfall} more operational Ecosystem Points to plant a Tree. You have ${points} and need ${effectiveStake}. Subscribe with ${subscriptionConfig.fee} Pi for +${subscriptionConfig.userPointsPerPi} operational points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations (0 Epoch Shares).`}
          />
        </div>
      ) : locationLoading || locationError || noTreeLocation ? (
        <div className="space-y-3 rounded-sm border border-border bg-muted/40 p-4">
          <Skeleton className="h-4 w-full max-w-sm rounded-sm" />
          <Skeleton className="h-10 w-full rounded-sm sm:w-56" />
          <p className="text-xs text-muted-foreground">
            {locationError
              ? "Enable location access above to confirm your Tree location."
              : "Waiting for your GPS location..."}
          </p>
        </div>
      ) : (
        <>
          {localhunt && !canPlantTreeForBounty ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-medium leading-snug text-foreground">
                  You are outside this Local Bounty&apos;s radius.
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Move within {localhunt.radius} km of the Local Bounty center to
                  plant for this Local Bounty.
                </p>
              </div>
            </div>
          ) : null}

          <p className="text-sm leading-relaxed text-muted-foreground">
            Is this the exact location where you planted the Tree? Confirm to
            create your Tree record, then add Tree Evidence and its Tree Code.
          </p>

          <ConfirmTreeModal
            handleConfirm={handleConfirm}
            isPending={isSubmitting}
            stake={effectiveStake}
            disabled={Boolean(localhunt && !canPlantTreeForBounty)}
            className="min-h-11 w-full sm:w-auto"
          />
        </>
      )}
    </section>
  );
};

export default PlantTreeForm;
