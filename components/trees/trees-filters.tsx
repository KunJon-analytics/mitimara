"use client";

import {
  Filter,
  Loader2,
  LocateFixed,
  MapPin,
  RotateCcw,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import { useOptInLocation } from "@/hooks/use-opt-in-location";
import {
  defaultRadius,
  type PublicTreeStatusFilter,
  type SortBy,
} from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

type TreesFiltersProps = {
  treeCount?: number;
  locationMode?: "provider" | "opt-in";
  shallow?: boolean;
};

type LocationControlsState = {
  locationLoading: boolean;
  hasLocationError: boolean;
  onUseNearMe: () => void;
};

const STATUS_OPTIONS: { value: PublicTreeStatusFilter | null; label: string }[] = [
  { value: null, label: "All statuses" },
  { value: "VERIFYING", label: "Needs Verification" },
  { value: "MATURED", label: "Verified Authentic" },
];

const QUICK_STATUS_OPTIONS: {
  value: PublicTreeStatusFilter | null;
  label: string;
}[] = [
  { value: null, label: "All" },
  { value: "VERIFYING", label: "Needs Verification" },
  { value: "MATURED", label: "Verified Authentic" },
];

const SORT_OPTIONS: {
  value: SortBy;
  label: string;
  badgeLabel: string;
  requiresLocation?: boolean;
}[] = [
  { value: "newest", label: "Newest", badgeLabel: "" },
  { value: "oldest", label: "Oldest", badgeLabel: "Oldest first" },
  {
    value: "distance",
    label: "Nearest first",
    badgeLabel: "Nearest first",
    requiresLocation: true,
  },
];

const RADIUS_OPTIONS = [
  { value: 2, label: "2 km" },
  { value: 10, label: "10 km" },
  { value: 50, label: "50 km" },
  { value: 500, label: "500 km" },
  {
    value: defaultRadius,
    label: `Global (${defaultRadius.toLocaleString("en-US")} km)`,
  },
] as const;

function optionButtonClass(selected: boolean) {
  return cn(
    "min-h-10 rounded-sm border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-foreground hover:bg-muted",
  );
}

function TreesFiltersView({
  treeCount,
  location,
  shallow,
}: {
  treeCount?: number;
  location: LocationControlsState;
  shallow?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const {
    searchParams: {
      latitude,
      longitude,
      status: currentStatus,
      sortBy: currentSort,
      radius: currentRadius,
    },
    updateSearchParams,
    isLoading,
  } = useMapSearchParams({ shallow });

  const hasLocation = latitude !== null && longitude !== null;
  const currentRadiusValue = currentRadius ?? defaultRadius;
  const normalizedStatus: PublicTreeStatusFilter | null =
    currentStatus === "VERIFYING" || currentStatus === "MATURED"
      ? currentStatus
      : null;

  const handleStatusChange = (value: PublicTreeStatusFilter | null) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      status: value,
    }));
  };

  const handleSortChange = (value: SortBy) => {
    if (value === "distance" && !hasLocation) return;
    updateSearchParams((prevParams) => ({
      ...prevParams,
      sortBy: value,
    }));
  };

  const handleRadiusChange = (value: number) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      radius: value,
    }));
  };

  const clearLocation = () => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      latitude: null,
      longitude: null,
      sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
    }));
  };

  const clearAllFilters = () => {
    updateSearchParams(null);
  };

  const activeFilterBadges: string[] = [];
  if (normalizedStatus === "VERIFYING") {
    activeFilterBadges.push("Needs Verification");
  } else if (normalizedStatus === "MATURED") {
    activeFilterBadges.push("Verified Authentic");
  }
  if (currentSort === "distance") {
    activeFilterBadges.push("Nearest first");
  } else if (currentSort === "oldest") {
    activeFilterBadges.push("Oldest first");
  }
  if (hasLocation) {
    activeFilterBadges.push("Near Me");
  }
  if (currentRadiusValue !== defaultRadius) {
    activeFilterBadges.push(
      `Radius: ${currentRadiusValue.toLocaleString("en-US")} km`,
    );
  }
  const activeFiltersCount = activeFilterBadges.length;
  const isLocating = location.locationLoading && !hasLocation;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-card p-3 text-card-foreground">
      {typeof treeCount === "number" ? (
        <p className="mr-auto font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] tabular-nums text-foreground">
          {treeCount} {treeCount === 1 ? "Tree" : "Trees"}
        </p>
      ) : null}

      <div
        role="group"
        aria-label="Quick status filter"
        className="flex flex-wrap items-center gap-1.5"
      >
        {QUICK_STATUS_OPTIONS.map((option) => {
          const selected = normalizedStatus === option.value;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={selected}
              disabled={isLoading}
              onClick={() => handleStatusChange(option.value)}
              className={cn(
                "min-h-9 rounded-sm border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant={hasLocation ? "default" : "outline"}
          size="sm"
          aria-pressed={hasLocation}
          onClick={location.onUseNearMe}
          disabled={isLoading || isLocating}
          className="min-h-9"
        >
          {isLocating ? (
            <Loader2
              className="h-4 w-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
          )}
          Near Me
        </Button>

        <Credenza open={isOpen} onOpenChange={setIsOpen}>
          <CredenzaTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9"
            >
              {isLoading ? (
                <Loader2
                  className="h-4 w-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Filter className="h-4 w-4" aria-hidden="true" />
              )}
              Filters
              {activeFiltersCount > 0 ? (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-primary px-1 font-mono text-xs font-bold tabular-nums text-primary-foreground">
                  {activeFiltersCount}
                </span>
              ) : null}
            </Button>
          </CredenzaTrigger>

          <CredenzaContent className="px-2">
            <CredenzaHeader>
              <CredenzaTitle>Filter &amp; Sort Trees</CredenzaTitle>
              <CredenzaDescription>
                Filter Trees by verification stage, sort order, location, and
                search radius.
              </CredenzaDescription>
            </CredenzaHeader>

            <CredenzaBody className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Status</legend>
                <div className="grid gap-2">
                  {STATUS_OPTIONS.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      aria-pressed={normalizedStatus === option.value}
                      disabled={isLoading}
                      onClick={() => handleStatusChange(option.value)}
                      className={optionButtonClass(
                        normalizedStatus === option.value,
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Sort By</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SORT_OPTIONS.map((option) => {
                    const disabled = Boolean(
                      option.requiresLocation && !hasLocation,
                    );
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={currentSort === option.value}
                        disabled={disabled || isLoading}
                        onClick={() => handleSortChange(option.value)}
                        className={optionButtonClass(
                          currentSort === option.value,
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
                {!hasLocation ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Turn on Near Me to sort by distance.
                  </p>
                ) : null}
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Search Radius</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {RADIUS_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={currentRadiusValue === option.value}
                      disabled={isLoading}
                      onClick={() => handleRadiusChange(option.value)}
                      className={optionButtonClass(
                        currentRadiusValue === option.value,
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Search Radius applies when your location is active.
                </p>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Location</legend>
                {hasLocation ? (
                  <div className="space-y-2 rounded-sm border border-success/40 bg-success/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <MapPin
                          className="h-4 w-4 text-success"
                          aria-hidden="true"
                        />
                        Location enabled
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Clear location filter"
                        onClick={clearLocation}
                        disabled={isLoading}
                        className="min-h-11 min-w-11"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Trees are sorted by distance and the map centers on your
                      location.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={location.onUseNearMe}
                      disabled={isLoading || isLocating}
                      className="min-h-11 w-full justify-start"
                    >
                      <LocateFixed className="h-4 w-4" aria-hidden="true" />
                      Use My Location
                    </Button>
                    {location.hasLocationError ? (
                      <p className="text-xs leading-relaxed text-destructive">
                        Location access is blocked. Enable permissions in your
                        browser, then try again.
                      </p>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Use device GPS to center the map and sort Trees by
                        distance.
                      </p>
                    )}
                  </div>
                )}
              </fieldset>

              {activeFilterBadges.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Active Filters</p>
                  <div className="flex flex-wrap gap-2">
                    {activeFilterBadges.map((label) => (
                      <span
                        key={label}
                        className="inline-flex items-center rounded-sm border border-border bg-muted px-2 py-1 text-xs font-medium text-muted-foreground"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearAllFilters}
                    disabled={isLoading}
                    className="min-h-10 w-full"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Clear all filters
                  </Button>
                </div>
              ) : null}
            </CredenzaBody>

            <CredenzaFooter>
              <CredenzaClose asChild>
                <Button type="button" variant="outline" className="flex-1">
                  Close
                </Button>
              </CredenzaClose>
            </CredenzaFooter>
          </CredenzaContent>
        </Credenza>
      </div>
    </div>
  );
}

function ProviderTreesFilters({
  treeCount,
  shallow,
}: {
  treeCount?: number;
  shallow?: boolean;
}) {
  const {
    searchParams: { latitude, longitude },
    updateSearchParams,
  } = useMapSearchParams({ shallow });

  const {
    state: {
      latitude: deviceLat,
      longitude: deviceLng,
      loading: locationLoading,
      error: locationError,
    },
    requestCurrentLocation,
  } = useCurrentLocation();

  const hasLocation = latitude !== null && longitude !== null;

  const onUseNearMe = () => {
    if (hasLocation) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        latitude: null,
        longitude: null,
        sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
      }));
      return;
    }

    if (deviceLat !== null && deviceLng !== null) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        latitude: deviceLat,
        longitude: deviceLng,
        sortBy: "distance",
      }));
      toast.success("Location applied — showing Trees near you");
      return;
    }

    void requestCurrentLocation("balanced")
      .then((coords) => {
        updateSearchParams((prevParams) => ({
          ...prevParams,
          latitude: coords.latitude,
          longitude: coords.longitude,
          sortBy: "distance",
        }));
        toast.success("Location applied — showing Trees near you");
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error
            ? error.message
            : typeof error === "object" &&
                error !== null &&
                "message" in error &&
                typeof error.message === "string"
              ? error.message
              : "Enable location permissions and try Near Me again.";
        toast.error("Location unavailable", {
          description: message,
        });
      });
  };

  return (
    <TreesFiltersView
      treeCount={treeCount}
      shallow={shallow}
      location={{
        locationLoading,
        hasLocationError: Boolean(locationError),
        onUseNearMe,
      }}
    />
  );
}

function OptInTreesFilters({
  treeCount,
  shallow,
}: {
  treeCount?: number;
  shallow?: boolean;
}) {
  const {
    searchParams: { latitude, longitude },
    updateSearchParams,
  } = useMapSearchParams({ shallow });

  const { status, latitude: deviceLat, longitude: deviceLng, error, requestLocation } =
    useOptInLocation();

  const hasLocation = latitude !== null && longitude !== null;

  const onUseNearMe = () => {
    if (hasLocation) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        latitude: null,
        longitude: null,
        sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
      }));
      return;
    }

    if (deviceLat !== null && deviceLng !== null) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        latitude: deviceLat,
        longitude: deviceLng,
        sortBy: "distance",
      }));
      toast.success("Location applied — showing Trees near you");
      return;
    }

    requestLocation(
      (lat, lng) => {
        updateSearchParams((prevParams) => ({
          ...prevParams,
          latitude: lat,
          longitude: lng,
          sortBy: "distance",
        }));
        toast.success("Location applied — showing Trees near you");
      },
      (message) => {
        toast.error("Location unavailable", {
          description: message,
        });
      },
    );
  };

  return (
    <TreesFiltersView
      treeCount={treeCount}
      shallow={shallow}
      location={{
        locationLoading: status === "locating",
        hasLocationError: Boolean(error),
        onUseNearMe,
      }}
    />
  );
}

export function TreesFilters({
  treeCount,
  locationMode = "provider",
  shallow,
}: TreesFiltersProps) {
  if (locationMode === "opt-in") {
    return <OptInTreesFilters treeCount={treeCount} shallow={shallow} />;
  }

  return <ProviderTreesFilters treeCount={treeCount} shallow={shallow} />;
}
