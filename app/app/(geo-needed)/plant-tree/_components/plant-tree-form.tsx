"use client";

import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  Calendar,
  Coins,
  Leaf,
  Sprout,
  Timer,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { createTree } from "@/actions/tree/create-tree";
import { AuthGate } from "@/components/app/auth-gate";
import { InfoPopover } from "@/components/app/info-surface";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import Subscribe from "@/components/payments/subscribe";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  epochEconomyConfig,
  epochShareWeights,
  operationalPointsConfig,
  subscriptionConfig,
  trustTierConfig,
} from "@/config/rules";
import { BountyModeBadge } from "@/app/app/(geo-needed)/local-bounty/_components/bounty-mode-badge";
import useEligibleBounties from "@/hooks/queries/use-eligible-bounties";
import useProfile from "@/hooks/queries/use-profile";
import { evaluateRecommendedSiteMismatch } from "@/lib/app/recommendation-handoff";
import {
  isPointWithinBountyBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import type { EligibleBountyOption } from "@/lib/queries/types";
import { computeEffectiveStake } from "@/lib/trees/rules/trust";
import { cn } from "@/lib/utils";
import ConfirmTreeModal from "./confirm-tree-modal";

type LocalHunt = {
  id: string;
  title: string;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  creatorId?: string;
  totalBounty?: number;
  bountyClaimed?: number;
  mode?: LocalBountyMode;
  endDate?: Date;
  location?: string | null;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  h3Resolution?: number | null;
  h3CoverageCount?: number;
  taxRateApplied?: number;
  grove?: {
    id: string;
    name: string;
    slug: string;
    isPublic: boolean;
  } | null;
};

type RecommendedSite = {
  latitude: number;
  longitude: number;
};

type PlantTreeFormProps = {
  localhunt?: LocalHunt;
  initialBountyId?: string;
  initialBountyUnavailable?: boolean;
  initialSpecies?: string;
  recommendedCoordinates?: RecommendedSite;
};

function FormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading planting form"
      className="flex flex-col rounded-xl border border-border bg-card p-5 gap-3"
    >
      <Skeleton className="h-5 w-48 rounded-md" />
      <Skeleton className="h-4 w-full max-w-md rounded-md" />
      <div className="grid gap-2 sm:grid-cols-3">
        <Skeleton className="h-14 rounded-md" />
        <Skeleton className="h-14 rounded-md" />
        <Skeleton className="h-14 rounded-md" />
      </div>
      <Skeleton className="h-11 w-full rounded-md sm:w-44" />
    </div>
  );
}

const PlantTreeForm = ({
  localhunt,
  initialBountyId,
  initialBountyUnavailable = false,
  initialSpecies,
  recommendedCoordinates,
}: PlantTreeFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSubmitting, startTransition] = useTransition();
  const [showBountyUnavailableNotice, setShowBountyUnavailableNotice] =
    useState(initialBountyUnavailable);
  const [recommendedSpecies, setRecommendedSpecies] = useState<
    string | undefined
  >(() => {
    const trimmed = initialSpecies?.trim();
    return trimmed ? trimmed.slice(0, 120) : undefined;
  });
  const [recommendedSite, setRecommendedSite] = useState<
    RecommendedSite | undefined
  >(() => recommendedCoordinates);
  const [isPublicExactPin, setIsPublicExactPin] = useState(false);

  const { session, accessToken } = useCurrentSession();
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    state: { latitude, longitude, error: locationError, loading: locationLoading },
  } = useCurrentLocation({ demand: "precise" });
  const {
    data: eligibleBounties,
    isLoading: eligibleBountiesLoading,
    isError: eligibleBountiesError,
    refetch: refetchEligibleBounties,
  } = useEligibleBounties({ lat: latitude, lng: longitude });
  const [bountyChoice, setBountyChoice] = useState<string>(
    () => localhunt?.id ?? initialBountyId ?? "unselected",
  );
  const [isBountyLocked, setIsBountyLocked] = useState(true);

  const noTreeLocation = latitude === null || longitude === null;
  const isCreator = Boolean(
    session.isLoggedIn &&
      localhunt?.creatorId &&
      localhunt.creatorId === session.id,
  );
  const withinBounty =
    localhunt && latitude !== null && longitude !== null
      ? isPointWithinBountyBoundary({
          lat: latitude,
          lng: longitude,
          centerLatitude: localhunt.centerLatitude,
          centerLongitude: localhunt.centerLongitude,
          radius: localhunt.radius,
          boundaryGeoJson: localhunt.boundaryGeoJson,
        })
      : null;
  const canPlantTreeForBounty = !localhunt || Boolean(withinBounty?.withinBoundary);

  const pickerOptions = useMemo<EligibleBountyOption[]>(() => {
    const options = [...(eligibleBounties ?? [])];
    if (
      localhunt &&
      withinBounty?.withinBoundary &&
      !options.some((option) => option.id === localhunt.id)
    ) {
      const totalBounty = localhunt.totalBounty ?? 0;
      const bountyClaimed = localhunt.bountyClaimed ?? 0;
      options.push({
        id: localhunt.id,
        title: localhunt.title,
        mode: localhunt.mode ?? "QUICK_PLANTING",
        totalBounty,
        bountyClaimed,
        remainingPoolPi: Math.max(0, totalBounty - bountyClaimed),
        endDate: localhunt.endDate ?? new Date(0),
        location: localhunt.location ?? null,
        hasPolygonBoundary: Boolean(localhunt.boundaryGeoJson),
      });
    }
    return options;
  }, [eligibleBounties, localhunt, withinBounty?.withinBoundary]);

  const targetBountyId = localhunt?.id ?? initialBountyId ?? null;
  const targetBountyOption = targetBountyId
    ? (pickerOptions.find((option) => option.id === targetBountyId) ?? null)
    : null;
  const hasTargetBounty = Boolean(
    targetBountyId && (localhunt || targetBountyOption),
  );
  const isLockedTargetActive = Boolean(
    isBountyLocked && targetBountyId && hasTargetBounty,
  );
  const targetBountyTitle =
    localhunt && localhunt.id === targetBountyId
      ? localhunt.title
      : (targetBountyOption?.title ?? null);
  const isChoiceInPickerOptions = pickerOptions.some(
    (option) => option.id === bountyChoice,
  );
  const effectiveBountyChoice =
    isLockedTargetActive && targetBountyId
      ? targetBountyId
      : bountyChoice === "open-world"
        ? "open-world"
        : isChoiceInPickerOptions
          ? bountyChoice
          : "unselected";
  const selectedBountyId =
    effectiveBountyChoice !== "unselected" &&
    effectiveBountyChoice !== "open-world"
      ? effectiveBountyChoice
      : undefined;
  const selectedBountyMode =
    selectedBountyId && localhunt && selectedBountyId === localhunt.id
      ? (localhunt.mode ?? "QUICK_PLANTING")
      : selectedBountyId
        ? pickerOptions.find((option) => option.id === selectedBountyId)?.mode
        : undefined;
  const requiresBountyChoice =
    pickerOptions.length > 0 && effectiveBountyChoice === "unselected";
  const blockedByLocalHuntBoundary = Boolean(
    localhunt &&
      !canPlantTreeForBounty &&
      selectedBountyId === localhunt.id,
  );
  const eligibleBountiesUnavailable = Boolean(
    !localhunt && eligibleBountiesError && !noTreeLocation,
  );
  const isCheckingEligibleBounties =
    !localhunt && eligibleBountiesLoading && noTreeLocation === false;
  const rewardBountyCopy =
    selectedBountyMode === "SURVIVAL_ESCROW"
      ? "Inside this Survival Escrow Local Bounty, rewards unlock in 30% / 35% / 35% survival stages."
      : selectedBountyMode === "QUICK_PLANTING"
        ? "Inside this Quick Planting Local Bounty, rewards unlock once planting verification completes."
        : null;

  function handlePlantOutsideBounty() {
    setIsBountyLocked(false);
    setBountyChoice("open-world");
  }

  function handleUseTargetBounty() {
    if (!targetBountyId) return;
    setIsBountyLocked(true);
    setBountyChoice(targetBountyId);
  }

  const siteMismatch =
    recommendedSite && latitude !== null && longitude !== null
      ? {
          ...evaluateRecommendedSiteMismatch({
            recommended: recommendedSite,
            current: { latitude, longitude },
          }),
          recommended: recommendedSite,
        }
      : null;

  async function handleConfirm() {
    if (isCreator) {
      toast.error("You cannot plant trees inside a Local Bounty you created.");
      return;
    }

    if (requiresBountyChoice) {
      toast.error("Choose a Local Bounty or open-world planting.");
      return;
    }

    if (eligibleBountiesUnavailable) {
      toast.error("Could not check nearby Local Bounties", {
        description:
          "Retry the check before planting so this Tree is counted correctly.",
      });
      return;
    }

    if (blockedByLocalHuntBoundary) {
      toast.error("Outside this Local Bounty area", {
        description:
          "Move inside this Local Bounty's boundary, or plant a standard tree from the Plant Tree page.",
      });
      return;
    }

    if (!session.isLoggedIn) {
      toast.error("Sign in to plant a tree.");
      return;
    }

    if (latitude === null || longitude === null) {
      toast.error("Waiting for your location.");
      return;
    }

    startTransition(async () => {
      try {
        const createTreeparams = {
          latitude,
          longitude,
          accessToken,
          localBountyId: selectedBountyId,
          isPublicExactPin,
          ...(recommendedSpecies ? { speciesName: recommendedSpecies } : {}),
        };
        const result = await createTree(createTreeparams);

        if (result.success) {
          toast.success("Tree added. Next, add your photo and tree code.");
          queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
          queryClient.invalidateQueries({ queryKey: ["my-trees", session.id] });
          router.push(`/app/tree/${result.treeId}`);
        } else {
          toast.error(result.error || "Could not add this tree");
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  return (
    <AuthGate
      title="Sign in to plant a tree"
      description="Sign in with Pi Browser to pin your tree, add a photo and tree code, and earn points."
      unauthenticatedFallback={null}
      loadingFallback={<FormSkeleton />}
    >
      {() => {
        if (isProfileLoading) {
          return <FormSkeleton />;
        }

        if (profileError) {
          return (
            <ErrorStateCard
              title="Unable to load your points"
              description="We could not load your points balance. Try again before planting your tree."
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
      className="flex flex-col rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5 gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <h2
          id="plant-tree-confirm-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground"
        >
          Confirm Tree Planting
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Set aside{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {effectiveStake} operational points
          </span>{" "}
          (your trust level sets the exact amount). When your photo is
          confirmed, you get those points back,{" "}
          <span className="font-semibold tabular-nums text-foreground">
            +{operationalPointsConfig.plantingRefill} points
          </span>
          , and{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {epochShareWeights.planting} planting shares
          </span>{" "}
          for the {epochEconomyConfig.epochDurationDays}-day payout cycle.
          You can earn more at the 90-day check
          (+{epochShareWeights.survival90d}) and the 1-year check (+
          {epochShareWeights.survival365d}).
          {rewardBountyCopy ? ` ${rewardBountyCopy}` : null}
        </p>
        {recommendedSpecies ? (
          <div className="inline-flex max-w-full items-center gap-1.5 self-start rounded-lg border border-primary/40 bg-primary/10 py-1 pl-2.5 pr-1 text-xs font-semibold text-foreground">
            <Leaf className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 truncate">
              Recommended species: {recommendedSpecies}
            </span>
            <button
              type="button"
              onClick={() => {
                setRecommendedSpecies(undefined);
                setRecommendedSite(undefined);
              }}
              aria-label={`Dismiss recommended species ${recommendedSpecies}`}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {showBountyUnavailableNotice ? (
        <Alert
          variant="warning"
          className="flex items-start justify-between gap-3 p-3"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <AlertTitle>Local Bounty unavailable</AlertTitle>
              <AlertDescription className="text-xs leading-relaxed text-muted-foreground">
                That Local Bounty is no longer active or eligible. You can
                still plant in the open world or pick an active bounty below.
              </AlertDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowBountyUnavailableNotice(false)}
            aria-label="Dismiss Local Bounty notice"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </Alert>
      ) : null}

      {siteMismatch?.isMismatch ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <p className="font-medium leading-snug text-foreground tabular-nums">
              Your live location is {siteMismatch.distanceKm.toFixed(1)} km
              from the recommended planting site.
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Recommended site:{" "}
              <span className="font-mono tabular-nums text-foreground">
                {siteMismatch.recommended.latitude.toFixed(4)},{" "}
                {siteMismatch.recommended.longitude.toFixed(4)}
              </span>
              . You can still record a tree here if this is the exact spot you
              mean to plant.
            </p>
          </div>
        </div>
      ) : null}

      {isCreator ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <p className="leading-relaxed text-foreground">
            You created this Local Bounty, so you cannot plant trees inside it.
            Plant an open-world tree from the Plant Tree page instead.
          </p>
        </div>
      ) : null}

      {!hasEnoughPoints ? (
        <div className="flex flex-col rounded-xl border border-warning/40 bg-warning/10 p-4 gap-3">
          <p className="text-sm leading-relaxed text-foreground">
            You need {shortfall} more points to plant a tree. You have {points}{" "}
            and need {effectiveStake}.
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            If you have fewer than{" "}
            {operationalPointsConfig.rescueRefillAmount} points, no trees
            waiting for a check, and are not Restricted, you can claim a free{" "}
            {`+${operationalPointsConfig.rescueRefillAmount}`} top-up once
            every {operationalPointsConfig.rescueRefillCooldownDays} days on
            the{" "}
            <Link
              href="/app/rewards"
              className="font-medium text-foreground underline underline-offset-2"
            >
              Rewards
            </Link>{" "}
            page. A one-time {subscriptionConfig.fee} Pi Supporter payment adds{" "}
            {`+${subscriptionConfig.userPointsPerPi}`} points,{" "}
            {operationalPointsConfig.supporterDurationDays} days of Supporter
            status, and {operationalPointsConfig.supporterFreeAiRecs} free AI
            tree tips. It does not renew automatically and does not change your
            reward shares.
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            See the{" "}
            <Link
              href="/docs/points-and-rewards"
              className="font-medium text-foreground underline underline-offset-2"
            >
              points and rewards rules
            </Link>
            .
          </p>
          <Subscribe
            className="min-h-11 w-full sm:w-auto"
            buttonText="Get Points with Supporter"
            modalDescription={`You need ${shortfall} more points to plant a tree. You have ${points} and need ${effectiveStake}. A one-time ${subscriptionConfig.fee} Pi Supporter payment adds +${subscriptionConfig.userPointsPerPi} points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI tree tips. It does not renew automatically and does not change your reward shares.`}
          />
        </div>
      ) : locationLoading || locationError || noTreeLocation ? (
        <div className="flex flex-col rounded-xl border border-border bg-muted/40 p-4 gap-3">
          <Skeleton className="h-4 w-full max-w-sm rounded-md" />
          <Skeleton className="h-10 w-full rounded-md sm:w-56" />
          <p className="text-xs text-muted-foreground">
            {locationError
              ? "Turn on location access above so we can pin your tree."
              : "Waiting for your location..."}
          </p>
        </div>
      ) : (
        <>
          {eligibleBountiesUnavailable ? (
            <Alert
              variant="warning"
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <AlertTitle>
                    Could not check nearby Local Bounties
                  </AlertTitle>
                  <AlertDescription className="text-xs leading-relaxed text-muted-foreground">
                    We could not verify whether this spot overlaps a Local
                    Bounty. Retry before planting so your Tree is counted
                    correctly.
                  </AlertDescription>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => {
                  void refetchEligibleBounties();
                }}
              >
                Retry
              </Button>
            </Alert>
          ) : null}

          {blockedByLocalHuntBoundary ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <p className="font-medium leading-snug text-foreground">
                  You are outside this Local Bounty area.
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Move inside this Local Bounty&apos;s boundary to plant for
                  this Local Bounty.
                </p>
              </div>
            </div>
          ) : null}

          {isCheckingEligibleBounties ? (
            <p
              role="status"
              className="text-xs leading-relaxed text-muted-foreground"
            >
              Checking for Local Bounties near your spot...
            </p>
          ) : null}

          {pickerOptions.length > 0 || localhunt ? (
            <fieldset className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
              <legend className="sr-only">Local Bounty</legend>
              {isLockedTargetActive ? (
                <div className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="text-xs font-medium text-muted-foreground">
                      Target Local Bounty
                    </span>
                    <span className="font-semibold leading-snug text-foreground">
                      {targetBountyTitle ?? "Selected Local Bounty"}
                    </span>
                    {selectedBountyMode ? (
                      <BountyModeBadge
                        mode={selectedBountyMode}
                        className="w-fit"
                      />
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 shrink-0"
                    onClick={handlePlantOutsideBounty}
                  >
                    Plant outside this bounty instead
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 px-1">
                    <span
                      aria-hidden="true"
                      className="text-sm font-semibold text-foreground"
                    >
                      Local Bounty
                    </span>
                    <InfoPopover
                      label="About Local Bounty planting choices"
                      title="Local Bounty planting"
                      align="start"
                    >
                      <p>
                        {pickerOptions.length > 1 ? (
                          <>
                            <span className="tabular-nums">
                              {pickerOptions.length}
                            </span>{" "}
                            Local Bounties cover this spot. Choose which one
                            this Tree counts toward.
                          </>
                        ) : (
                          "This spot is inside a Local Bounty. Choose whether this Tree counts toward it."
                        )}
                      </p>
                      <p>
                        Open-world planting counts toward global rewards
                        instead of a Local Bounty.
                      </p>
                    </InfoPopover>
                  </div>
                  <RadioGroup
                    aria-label="Choose a Local Bounty or open-world planting"
                    value={effectiveBountyChoice}
                    onValueChange={setBountyChoice}
                    className="gap-2"
                  >
                    {pickerOptions.map((option) => {
                      const optionId = `plant-tree-bounty-${option.id}`;
                      const isSurvival = option.mode === "SURVIVAL_ESCROW";
                      const endDateLabel =
                        option.endDate instanceof Date &&
                        option.endDate.getTime() > 0
                          ? format(option.endDate, "MMM d, yyyy")
                          : "—";
                      return (
                        <label
                          key={option.id}
                          htmlFor={optionId}
                          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 text-sm transition-colors has-[[data-state=checked]]:border-primary"
                        >
                          <RadioGroupItem
                            id={optionId}
                            value={option.id}
                            className="mt-0.5"
                          />
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="min-w-0 font-medium leading-snug text-foreground">
                                {option.title}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "gap-1.5 border-border bg-muted text-foreground",
                                  isSurvival &&
                                    "border-primary/30 bg-primary/10 text-primary",
                                )}
                              >
                                {isSurvival ? (
                                  <Timer
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Sprout
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                {isSurvival
                                  ? "Survival Escrow"
                                  : "Quick Planting"}
                              </Badge>
                            </span>
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Coins
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                π {option.remainingPoolPi.toFixed(2)} remaining
                              </span>
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                Ends {endDateLabel}
                              </span>
                            </span>
                          </span>
                        </label>
                      );
                    })}
                    <label
                      htmlFor="plant-tree-bounty-open-world"
                      className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 text-sm transition-colors has-[[data-state=checked]]:border-primary"
                    >
                      <RadioGroupItem
                        id="plant-tree-bounty-open-world"
                        value="open-world"
                        className="mt-0.5"
                      />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-medium leading-snug text-foreground">
                          Open-world planting (no Local Bounty)
                        </span>
                      </span>
                    </label>
                  </RadioGroup>
                  {hasTargetBounty && targetBountyId ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-11 self-start"
                      onClick={handleUseTargetBounty}
                    >
                      Plant for {targetBountyTitle ?? "this Local Bounty"}{" "}
                      instead
                    </Button>
                  ) : null}
                  {requiresBountyChoice ? (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
                    >
                      <AlertTriangle
                        className="mt-0.5 size-3.5 shrink-0 text-warning"
                        aria-hidden="true"
                      />
                      <span>
                        Choose a Local Bounty or open-world planting to
                        continue.
                      </span>
                    </p>
                  ) : null}
                </>
              )}
            </fieldset>
          ) : null}

          <p className="text-sm leading-relaxed text-muted-foreground">
            Is this the exact spot where you planted the tree? Confirm to save
            it, then add a photo of the tree and its tree code.
          </p>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3 text-sm">
            <input
              type="checkbox"
              checked={isPublicExactPin}
              onChange={(event) => setIsPublicExactPin(event.target.checked)}
              disabled={isSubmitting}
              className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium leading-snug text-foreground">
                Share exact pin publicly (public parks, schools, or community
                groves only)
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Private yards are automatically shielded to an approximate ~200
                m zone on public maps.
              </span>
            </span>
          </label>

          <ConfirmTreeModal
            handleConfirm={handleConfirm}
            isPending={isSubmitting}
            stake={effectiveStake}
            bountyMode={selectedBountyMode}
            disabled={
              isCreator ||
              requiresBountyChoice ||
              eligibleBountiesUnavailable ||
              blockedByLocalHuntBoundary ||
              isCheckingEligibleBounties
            }
            className="min-h-11 w-full sm:w-auto"
          />
        </>
      )}
    </section>
        );
      }}
    </AuthGate>
  );
};

export default PlantTreeForm;
