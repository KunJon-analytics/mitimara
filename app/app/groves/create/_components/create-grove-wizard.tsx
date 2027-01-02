"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Hexagon, LocateFixed, MapPin } from "lucide-react";
import { toast } from "sonner";

import { createGrove } from "@/actions/grove/create-grove";
import { AuthGate } from "@/components/app/auth-gate";
import { InfoPopover } from "@/components/app/info-surface";
import {
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import { DynamicBountyTerritorySelector } from "@/components/map/dynamic-maps";
import type { BountyTerritorySelection } from "@/components/map/bounty-territory-selector";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { groveConfig } from "@/config/rules";
import { canCreateGrove, normalizeGroveSlug, validateGroveSlug } from "@/lib/groves/slug";
import useProfile from "@/hooks/queries/use-profile";

function WizardLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Create Grove"
        backHref="/app/groves"
        backLabel="Sponsor Groves"
        description="Set up a persistent sponsor Grove with a mapped territory, planting target, and privacy-safe public ledger."
      />
      <div role="status" aria-label="Loading Grove form" className="flex flex-col gap-3">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </div>
  );
}

function CreateGroveForm({ accessToken }: { accessToken: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session } = useCurrentSession();
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    state: { latitude, longitude, loading, error: locationError },
    isRefining,
    requestCurrentLocation,
  } = useCurrentLocation({ demand: "balanced" });

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [description, setDescription] = useState("");
  const [plantingTarget, setPlantingTarget] = useState("100");
  const [isPublicExactPin, setIsPublicExactPin] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [selection, setSelection] = useState<BountyTerritorySelection | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const hasLocation = latitude !== null && longitude !== null;
  const center = useMemo(
    () => ({
      lat: latitude ?? selection?.centerLatitude ?? 0,
      lng: longitude ?? selection?.centerLongitude ?? 0,
    }),
    [latitude, longitude, selection?.centerLatitude, selection?.centerLongitude],
  );

  const effectiveSlugRaw = slugEdited ? slug : name;
  const normalizedSlug = normalizeGroveSlug(effectiveSlugRaw);
  const slugValidation = normalizedSlug
    ? validateGroveSlug(normalizedSlug)
    : null;

  function handleNameChange(value: string) {
    setName(value);
    if (!slugEdited) {
      setSlug(normalizeGroveSlug(value));
    }
  }

  function handleSelectionChange(next: BountyTerritorySelection) {
    setSelection(next);
  }

  function handleRefreshGps() {
    void requestCurrentLocation("precise")
      .then((coords) => {
        setSelection((previous) =>
          previous
            ? {
                ...previous,
                selectedH3Cells: [],
                boundaryGeoJson: null,
                centerLatitude: coords.latitude,
                centerLongitude: coords.longitude,
              }
            : null,
        );
      })
      .catch(() => {
        // Keep the existing selection when GPS refresh fails.
      });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (name.trim().length === 0) {
      setErrorMessage("Grove name is required.");
      return;
    }
    if (!slugValidation || !slugValidation.ok) {
      setErrorMessage(
        slugValidation?.ok === false
          ? slugValidation.message
          : "Choose a valid Grove URL slug.",
      );
      return;
    }
    const target = Number.parseInt(plantingTarget, 10);
    if (
      !Number.isFinite(target) ||
      target < groveConfig.minPlantingTarget ||
      target > groveConfig.maxPlantingTarget
    ) {
      setErrorMessage(
        `Planting target must be a whole number between ${groveConfig.minPlantingTarget} and ${groveConfig.maxPlantingTarget}.`,
      );
      return;
    }
    if (!selection || selection.selectedH3Cells.length === 0) {
      setErrorMessage("Select at least one H3 hex for the Grove territory.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await createGrove({
          accessToken,
          slug: normalizedSlug,
          name: name.trim(),
          orgName: orgName.trim().length > 0 ? orgName.trim() : null,
          description:
            description.trim().length > 0 ? description.trim() : null,
          h3Coverage: selection.selectedH3Cells,
          boundaryGeoJson: selection.boundaryGeoJson,
          centerLatitude: selection.centerLatitude,
          centerLongitude: selection.centerLongitude,
          plantingTarget: target,
          isPublicExactPin,
          isPublic,
        });
        if (result.success) {
          toast.success("Grove created");
          queryClient.invalidateQueries({ queryKey: ["my-groves"] });
          router.push(`/app/groves/${result.slug}`);
        } else {
          setErrorMessage(result.error);
          toast.error(result.error);
        }
      } catch {
        setErrorMessage("Network error. Please try again.");
        toast.error("Network error. Please try again.");
      }
    });
  }

  if (isProfileLoading) {
    return <WizardLoading />;
  }

  if (profileError || !profile) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Create Grove"
          backHref="/app/groves"
          backLabel="Sponsor Groves"
        />
        <ErrorStateCard
          title="Unable to load your Trust Score"
          description="We could not verify your account eligibility for Grove creation. Try again."
          onRetry={() => void refetchProfile()}
        />
      </div>
    );
  }

  const eligible = canCreateGrove({
    trustScore: profile.trustScore,
    role: session.isAdmin ? "ADMIN" : "USER",
  });

  if (!eligible) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Create Grove"
          backHref="/app/groves"
          backLabel="Sponsor Groves"
          description="Set up a persistent sponsor Grove with a mapped territory, planting target, and privacy-safe public ledger."
        />
        <Alert variant="warning">
          <AlertTitle>Grove creation needs Trust Score {groveConfig.minCreatorTrustScore}</AlertTitle>
          <AlertDescription>
            Your current Trust Score is{" "}
            <span className="font-semibold tabular-nums">
              {profile.trustScore}
            </span>
            . Grow your Trust Score by planting and verifying Trees, then come
            back to create a Grove.
          </AlertDescription>
        </Alert>
        <div>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/app/groves">Back to Sponsor Groves</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Create Grove"
        backHref="/app/groves"
        backLabel="Sponsor Groves"
        description="Set up a persistent sponsor Grove with a mapped territory, planting target, and privacy-safe public ledger."
      />

      <Card>
        <CardContent className="p-4 sm:p-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            {errorMessage ? (
              <Alert variant="destructive">
                <AlertTitle>Check your Grove details</AlertTitle>
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="grove-name">Grove name</Label>
                <Input
                  id="grove-name"
                  value={name}
                  onChange={(event) => handleNameChange(event.target.value)}
                  maxLength={120}
                  className="min-h-11"
                  placeholder="Kilimani Ridge"
                  disabled={isPending}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="grove-slug">Grove URL slug</Label>
                <Input
                  id="grove-slug"
                  value={slug}
                  onChange={(event) => {
                    setSlug(event.target.value);
                    setSlugEdited(true);
                  }}
                  maxLength={groveConfig.slugMaxLength}
                  className="min-h-11 font-mono text-xs"
                  placeholder="kilimani-ridge"
                  disabled={isPending}
                />
                <p className="text-xs text-muted-foreground">
                  Preview:{" "}
                  <span className="font-mono text-foreground">
                    /groves/{normalizedSlug || "your-grove"}
                  </span>
                </p>
                {slugValidation && !slugValidation.ok ? (
                  <p className="text-xs text-destructive" role="alert">
                    {slugValidation.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="grove-org">Organization name (optional)</Label>
              <Input
                id="grove-org"
                value={orgName}
                onChange={(event) => setOrgName(event.target.value)}
                maxLength={120}
                className="min-h-11"
                placeholder="Community group or sponsor"
                disabled={isPending}
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="grove-description">Description (optional)</Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {description.length}/2000
                </span>
              </div>
              <Textarea
                id="grove-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
                className="min-h-24"
                placeholder="What this Grove is restoring and where."
                disabled={isPending}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="grove-target">Planting target</Label>
                <Input
                  id="grove-target"
                  type="number"
                  min={groveConfig.minPlantingTarget}
                  max={groveConfig.maxPlantingTarget}
                  step={1}
                  value={plantingTarget}
                  onChange={(event) => setPlantingTarget(event.target.value)}
                  className="min-h-11 tabular-nums"
                  disabled={isPending}
                />
                <p className="text-xs text-muted-foreground">
                  Whole number between {groveConfig.minPlantingTarget} and{" "}
                  {groveConfig.maxPlantingTarget}.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-medium text-foreground">
                      Grove territory
                    </p>
                    <InfoPopover
                      label="About Grove territory"
                      title="Grove territory"
                      align="start"
                    >
                      <p>
                        Zoom and select the grid cells that define this Grove.
                      </p>
                    </InfoPopover>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 shrink-0 gap-1.5"
                  onClick={handleRefreshGps}
                  disabled={isRefining || isPending}
                >
                  <LocateFixed className="size-4" aria-hidden="true" />
                  Refresh GPS
                </Button>
              </div>

              {locationError ? (
                <Alert variant="destructive">
                  <AlertTitle>Location unavailable</AlertTitle>
                  <AlertDescription>
                    Enable location access to place the Grove territory.
                  </AlertDescription>
                </Alert>
              ) : loading && !hasLocation ? (
                <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                  Waiting for your GPS location to center the territory selector.
                </p>
              ) : hasLocation ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums text-foreground">
                      {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
                    </span>
                  </div>
                  <DynamicBountyTerritorySelector
                    center={center}
                    selectedCells={selection?.selectedH3Cells ?? []}
                    onSelectionChange={handleSelectionChange}
                  />
                  {selection &&
                  selection.selectedH3Cells.length > 0 ? (
                    <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <Hexagon className="size-3.5" aria-hidden="true" />
                      {selection.selectedH3Cells.length}{" "}
                      {selection.selectedH3Cells.length === 1
                        ? "grid cell selected"
                        : "grid cells selected"}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground" role="alert">
                      Select at least one grid cell to continue.
                    </p>
                  )}
                </>
              ) : (
                <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                  Location is required to select a Grove territory.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex min-h-11 items-start gap-2 rounded-lg border border-border bg-background p-3 text-sm">
                <label
                  htmlFor="grove-public-exact-pin"
                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-3"
                >
                  <input
                    id="grove-public-exact-pin"
                    type="checkbox"
                    checked={isPublicExactPin}
                    onChange={(event) =>
                      setIsPublicExactPin(event.target.checked)
                    }
                    disabled={isPending}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <span className="font-medium leading-snug text-foreground">
                    Show the Grove center as a public exact pin
                  </span>
                </label>
                <InfoPopover
                  label="About Grove pin privacy"
                  title="Grove pin privacy"
                  align="start"
                >
                  <p>
                    Planters&apos; private Trees always keep approximate
                    neighborhood privacy, even when the Grove center is public.
                  </p>
                </InfoPopover>
              </div>

              <div className="flex min-h-11 items-start gap-2 rounded-lg border border-border bg-background p-3 text-sm">
                <label
                  htmlFor="grove-public-listing"
                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-3"
                >
                  <input
                    id="grove-public-listing"
                    type="checkbox"
                    checked={isPublic}
                    onChange={(event) => setIsPublic(event.target.checked)}
                    disabled={isPending}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <span className="font-medium leading-snug text-foreground">
                    List this Grove publicly
                  </span>
                </label>
                <InfoPopover
                  label="About public Grove listings"
                  title="Public Grove listing"
                  align="start"
                >
                  <p>
                    Public Groves appear in the Sponsor Groves directory with a
                    public audit pack. Private Groves stay visible only to you
                    and Admins.
                  </p>
                </InfoPopover>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button asChild variant="outline" className="min-h-11">
                <Link href="/app/groves">Cancel</Link>
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="min-h-11"
              >
                {isPending ? (
                  <>
                    <LoadingAnimation />
                    <span className="sr-only">Creating Grove...</span>
                  </>
                ) : (
                  "Create Grove"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function CreateGroveWizard() {
  return (
    <AuthGate
      title="Sign in to create a Grove"
      description="Sign in with Pi Browser to sponsor a persistent Grove."
      redirect="/app/groves/create"
      loadingFallback={<WizardLoading />}
    >
      {({ accessToken }) => <CreateGroveForm accessToken={accessToken} />}
    </AuthGate>
  );
}
