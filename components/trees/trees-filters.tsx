"use client";

import {
  CheckCircle2,
  Columns2,
  Filter,
  LayoutList,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import useCurrentLocation from "@/components/providers/location-provider";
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
import { treeLogicConfig } from "@/config/rules";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import { useOptInLocation } from "@/hooks/use-opt-in-location";
import {
  defaultRadius,
  type PublicTreeStatusFilter,
  type SortBy,
} from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

export type TreesFiltersVariant = "public" | "operate";
export type TreesViewMode = "split" | "map" | "list";

type TreeStatusCounts = {
  all: number;
  verifying: number;
  verified: number;
};

type TreesFiltersProps = {
  treeCount?: number;
  locationMode?: "provider" | "opt-in";
  shallow?: boolean;
  variant?: TreesFiltersVariant;
  counts?: TreeStatusCounts;
  viewMode?: TreesViewMode;
  onViewModeChange?: (mode: TreesViewMode) => void;
};

type Coords = {
  latitude: number;
  longitude: number;
};

type LocationControlsState = {
  locationLoading: boolean;
  hasLocationError: boolean;
  cachedCoords: Coords | null;
  requestLocation: (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => void;
};

type PendingAction = "nearMe" | "verify" | "radius" | null;

const VERIFY_RADIUS = treeLogicConfig.maxVerifierDistance;

const SORT_OPTIONS: {
  value: SortBy;
  label: string;
  requiresLocation?: boolean;
}[] = [
  { value: "newest", label: "Newest" },
  { value: "distance", label: "Nearest", requiresLocation: true },
  { value: "oldest", label: "Oldest" },
];

const RADIUS_OPTIONS = [
  { value: 2, label: "2 km" },
  { value: 10, label: "10 km" },
  { value: 50, label: "50 km" },
  { value: 500, label: "500 km" },
  { value: defaultRadius, label: "Global" },
] as const;

const VIEW_MODE_OPTIONS: {
  value: TreesViewMode;
  label: string;
  icon: typeof MapIcon;
}[] = [
  { value: "split", label: "Split", icon: Columns2 },
  { value: "map", label: "Map", icon: MapIcon },
  { value: "list", label: "List", icon: LayoutList },
];

function getToolbarContainerClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] p-3 text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]"
    : "rounded-sm border border-border bg-card p-3 text-card-foreground";
}

function getMutedTextClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "text-[#3a564c] dark:text-[#c2d4cb]"
    : "text-muted-foreground";
}

function getButtonClass(
  selected: boolean,
  variant: TreesFiltersVariant,
  extra?: string,
) {
  const base =
    "inline-flex min-h-11 items-center justify-center gap-1.5 border px-3 py-2 text-xs font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

  if (variant === "public") {
    return cn(
      base,
      "rounded-none focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-[#f2efe6] dark:focus-visible:ring-[#ffd200] dark:focus-visible:ring-offset-[#0d2f25]",
      selected
        ? "border-[#0e3a2e] bg-[#0e3a2e] text-[#ffd200] dark:border-[#ffd200] dark:bg-[#ffd200] dark:text-[#0b2d23]"
        : "border-[#0e3a2e]/35 bg-transparent text-[#0e2b22] hover:border-[#0e3a2e] hover:bg-[#e7e2d4] dark:border-[#ffd200]/35 dark:text-[#f2efe6] dark:hover:border-[#ffd200] dark:hover:bg-[#144a3b]",
      extra,
    );
  }

  return cn(
    base,
    "rounded-sm focus-visible:ring-ring focus-visible:ring-offset-background",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-foreground hover:bg-muted",
    extra,
  );
}

function getCompactButtonClass(
  selected: boolean,
  variant: TreesFiltersVariant,
  extra?: string,
) {
  return getButtonClass(selected, variant, cn("min-h-10 px-2.5 py-1.5 text-[11px]", extra));
}

function getChipClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "inline-flex min-h-9 items-center gap-1.5 rounded-none border border-[#0e3a2e]/35 bg-transparent px-2.5 py-1 text-xs font-semibold text-[#0e2b22] transition-colors hover:border-[#0e3a2e] hover:bg-[#e7e2d4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 dark:border-[#ffd200]/35 dark:text-[#f2efe6] dark:hover:border-[#ffd200] dark:hover:bg-[#144a3b] dark:focus-visible:ring-[#ffd200]"
    : "inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
}

function getInputClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "h-11 w-full rounded-none border border-[#0e3a2e]/40 bg-transparent py-2 pl-9 pr-11 text-sm text-[#0e2b22] placeholder:text-[#3a564c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] dark:border-[#ffd200]/40 dark:text-[#f2efe6] dark:placeholder:text-[#c2d4cb] dark:focus-visible:ring-[#ffd200] dark:focus-visible:ring-offset-[#0d2f25] [&::-webkit-search-cancel-button]:appearance-none"
    : "h-11 w-full rounded-sm border border-input bg-background py-2 pl-9 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-search-cancel-button]:appearance-none";
}

function getErrorTextClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "font-semibold text-[#0e2b22] dark:text-[#f2efe6]"
    : "text-destructive";
}

function TreesFiltersView({
  treeCount,
  location,
  shallow,
  variant,
  counts,
  viewMode,
  onViewModeChange,
}: {
  treeCount?: number;
  location: LocationControlsState;
  shallow?: boolean;
  variant: TreesFiltersVariant;
  counts?: TreeStatusCounts;
  viewMode?: TreesViewMode;
  onViewModeChange?: (mode: TreesViewMode) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const {
    searchParams: {
      latitude,
      longitude,
      status: currentStatus,
      sortBy: currentSort,
      radius: currentRadius,
      query,
    },
    updateSearchParams,
    isLoading,
  } = useMapSearchParams({ shallow });

  const [searchInput, setSearchInput] = useState(query);
  const lastPushedQueryRef = useRef(query);

  const hasLocation = latitude !== null && longitude !== null;
  const currentRadiusValue = currentRadius ?? defaultRadius;
  const normalizedStatus: PublicTreeStatusFilter | null =
    currentStatus === "VERIFYING" || currentStatus === "MATURED"
      ? currentStatus
      : null;

  const mutedTextClass = getMutedTextClass(variant);
  const errorTextClass = getErrorTextClass(variant);

  const statusLabels =
    variant === "public"
      ? {
          all: "All",
          verifying: "Needs a Check",
          verified: "Confirmed Real",
        }
      : {
          all: "All",
          verifying: "Needs Verification",
          verified: "Verified Authentic",
        };

  const statusOptions: {
    value: PublicTreeStatusFilter | null;
    label: string;
    count?: number;
  }[] = [
    { value: null, label: statusLabels.all, count: counts?.all },
    {
      value: "VERIFYING",
      label: statusLabels.verifying,
      count: counts?.verifying,
    },
    {
      value: "MATURED",
      label: statusLabels.verified,
      count: counts?.verified,
    },
  ];

  const isLocating = pendingAction !== null || location.locationLoading;

  useEffect(() => {
    if (query !== lastPushedQueryRef.current) {
      lastPushedQueryRef.current = query;
      setSearchInput(query);
    }
  }, [query]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === query) {
      return;
    }

    const timer = setTimeout(() => {
      lastPushedQueryRef.current = trimmed;
      updateSearchParams((prevParams) => ({
        ...prevParams,
        query: trimmed ? trimmed : null,
      }));
    }, 180);

    return () => clearTimeout(timer);
  }, [searchInput, query, updateSearchParams]);

  const requestCoords = (
    action: Exclude<PendingAction, null>,
    onSuccess: (coords: Coords) => void,
  ) => {
    if (hasLocation && latitude !== null && longitude !== null) {
      onSuccess({ latitude, longitude });
      return;
    }

    if (location.cachedCoords) {
      onSuccess(location.cachedCoords);
      return;
    }

    setPendingAction(action);
    location.requestLocation(
      (coords) => {
        setPendingAction(null);
        onSuccess(coords);
      },
      (message) => {
        setPendingAction(null);
        toast.error("Location unavailable", { description: message });
      },
    );
  };

  const handleStatusChange = (value: PublicTreeStatusFilter | null) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      status: value,
    }));
  };

  const handleSortChange = (value: SortBy) => {
    if (value === "distance" && !hasLocation) {
      return;
    }
    updateSearchParams((prevParams) => ({
      ...prevParams,
      sortBy: value,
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

  const handleNearMe = () => {
    if (hasLocation) {
      clearLocation();
      return;
    }

    requestCoords("nearMe", (coords) => {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        latitude: coords.latitude,
        longitude: coords.longitude,
        sortBy: "distance",
      }));
      toast.success("Location applied — showing Trees near you");
    });
  };

  const verifyShortcutActive =
    hasLocation &&
    normalizedStatus === "VERIFYING" &&
    currentRadiusValue === VERIFY_RADIUS &&
    currentSort === "distance";

  const handleVerifyNearby = () => {
    if (verifyShortcutActive) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: null,
        radius: defaultRadius,
      }));
      return;
    }

    requestCoords("verify", (coords) => {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: "VERIFYING",
        radius: VERIFY_RADIUS,
        sortBy: "distance",
        latitude: coords.latitude,
        longitude: coords.longitude,
      }));
      toast.success(
        `Showing Trees needing a check within ${VERIFY_RADIUS} km`,
      );
    });
  };

  const handleRadiusChange = (value: number) => {
    if (value !== defaultRadius && !hasLocation) {
      requestCoords("radius", (coords) => {
        updateSearchParams((prevParams) => ({
          ...prevParams,
          radius: value,
          latitude: coords.latitude,
          longitude: coords.longitude,
          sortBy: "distance",
        }));
      });
      return;
    }

    updateSearchParams((prevParams) => ({
      ...prevParams,
      radius: value,
    }));
  };

  const clearSearch = () => {
    setSearchInput("");
    updateSearchParams((prevParams) => ({
      ...prevParams,
      query: null,
    }));
  };

  const clearAllFilters = () => {
    setSearchInput("");
    updateSearchParams(null);
  };

  const activeFilters: {
    key: string;
    label: string;
    onRemove: () => void;
  }[] = [];

  if (normalizedStatus === "VERIFYING") {
    activeFilters.push({
      key: "status",
      label: statusLabels.verifying,
      onRemove: () => handleStatusChange(null),
    });
  } else if (normalizedStatus === "MATURED") {
    activeFilters.push({
      key: "status",
      label: statusLabels.verified,
      onRemove: () => handleStatusChange(null),
    });
  }
  if (hasLocation) {
    activeFilters.push({
      key: "nearMe",
      label: "Near Me",
      onRemove: clearLocation,
    });
  }
  if (currentRadiusValue !== defaultRadius) {
    activeFilters.push({
      key: "radius",
      label: `Within ${currentRadiusValue.toLocaleString("en-US")} km`,
      onRemove: () => handleRadiusChange(defaultRadius),
    });
  }
  if (currentSort !== "newest") {
    activeFilters.push({
      key: "sort",
      label: currentSort === "distance" ? "Nearest" : "Oldest",
      onRemove: () => handleSortChange("newest"),
    });
  }
  if (query.trim()) {
    activeFilters.push({
      key: "query",
      label: `"${query.trim()}"`,
      onRemove: clearSearch,
    });
  }

  const activeFiltersCount = activeFilters.length;
  const nearMeLoading =
    pendingAction === "nearMe" ||
    (location.locationLoading && pendingAction === null);
  const verifyLoading = pendingAction === "verify";
  const radiusLoading = pendingAction === "radius";

  return (
    <div
      className={cn(
        "flex flex-col gap-3 text-sm",
        getToolbarContainerClass(variant),
      )}
    >
      <div className="flex flex-wrap items-start gap-2">
        <div
          role="group"
          aria-label="Filter Trees by status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {statusOptions.map((option) => {
            const selected = normalizedStatus === option.value;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={selected}
                disabled={isLoading}
                onClick={() => handleStatusChange(option.value)}
                className={getButtonClass(selected, variant)}
              >
                <span>{option.label}</span>
                {typeof option.count === "number" ? (
                  <span className="text-[11px] font-bold tabular-nums">
                    ({option.count.toLocaleString("en-US")})
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[200px] flex-1">
          <Search
            className={cn(
              "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2",
              mutedTextClass,
            )}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search species, @planter, or #ID"
            aria-label="Search species, planter, or tree ID"
            enterKeyHint="search"
            className={getInputClass(variant)}
          />
          {searchInput ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className={cn(
                "absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                mutedTextClass,
                variant === "public"
                  ? "hover:text-[#0e2b22] focus-visible:ring-[#0e3a2e] dark:hover:text-[#f2efe6] dark:focus-visible:ring-[#ffd200]"
                  : "hover:text-foreground focus-visible:ring-ring",
              )}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={hasLocation}
            onClick={handleNearMe}
            disabled={isLoading || isLocating}
            className={getButtonClass(hasLocation, variant)}
          >
            {nearMeLoading ? (
              <Loader2
                className="h-4 w-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Near Me</span>
          </button>

          <button
            type="button"
            aria-pressed={verifyShortcutActive}
            onClick={handleVerifyNearby}
            disabled={isLoading || isLocating}
            title={`Needs a Check within ${VERIFY_RADIUS} km, nearest first`}
            className={getButtonClass(verifyShortcutActive, variant)}
          >
            {verifyLoading ? (
              <Loader2
                className="h-4 w-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Verify ≤ {VERIFY_RADIUS} km</span>
          </button>

          <Credenza open={isOpen} onOpenChange={setIsOpen}>
            <CredenzaTrigger asChild>
              <button
                type="button"
                className={getButtonClass(false, variant)}
              >
                {isLoading || isLocating ? (
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Filter className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Filters</span>
                {activeFiltersCount > 0 ? (
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center border px-1 text-[10px] font-bold tabular-nums",
                      variant === "public"
                        ? "rounded-none border-current"
                        : "rounded-sm border-transparent bg-primary text-primary-foreground",
                    )}
                  >
                    {activeFiltersCount}
                  </span>
                ) : null}
              </button>
            </CredenzaTrigger>

            <CredenzaContent
              className={cn(
                "px-2",
                variant === "public" &&
                  "depot-surface rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]",
              )}
            >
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
                    {statusOptions.map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        aria-pressed={normalizedStatus === option.value}
                        disabled={isLoading}
                        onClick={() => handleStatusChange(option.value)}
                        className={getButtonClass(
                          normalizedStatus === option.value,
                          variant,
                          "w-full justify-between",
                        )}
                      >
                        <span>{option.label}</span>
                        {typeof option.count === "number" ? (
                          <span className="text-[11px] font-bold tabular-nums">
                            {option.count.toLocaleString("en-US")}
                          </span>
                        ) : null}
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
                          className={getButtonClass(
                            currentSort === option.value,
                            variant,
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  {!hasLocation ? (
                    <p
                      className={cn(
                        "text-xs leading-relaxed",
                        mutedTextClass,
                      )}
                    >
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
                        disabled={isLoading || radiusLoading}
                        onClick={() => handleRadiusChange(option.value)}
                        className={getButtonClass(
                          currentRadiusValue === option.value,
                          variant,
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
                    Choosing a distance uses your location once.
                  </p>
                </fieldset>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Location</legend>
                  {hasLocation ? (
                    <div
                      className={cn(
                        "space-y-2 border p-3",
                        variant === "public"
                          ? "rounded-none border-[#0e3a2e]/35 bg-[#e7e2d4]/60 dark:border-[#ffd200]/35 dark:bg-[#0e3a2e]/40"
                          : "rounded-sm border-success/40 bg-success/10",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <MapPin
                            className={cn(
                              "h-4 w-4",
                              variant === "public"
                                ? "text-[#0e3a2e] dark:text-[#ffd200]"
                                : "text-success",
                            )}
                            aria-hidden="true"
                          />
                          Location enabled
                        </div>
                        <button
                          type="button"
                          aria-label="Clear location filter"
                          onClick={clearLocation}
                          disabled={isLoading}
                          className={cn(
                            "inline-flex min-h-11 min-w-11 items-center justify-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
                            variant === "public"
                              ? "rounded-none border-[#0e3a2e]/35 text-[#0e2b22] hover:bg-[#e7e2d4] focus-visible:ring-[#0e3a2e] dark:border-[#ffd200]/35 dark:text-[#f2efe6] dark:hover:bg-[#144a3b] dark:focus-visible:ring-[#ffd200]"
                              : "rounded-sm border-border hover:bg-muted focus-visible:ring-ring",
                          )}
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <p
                        className={cn(
                          "text-xs leading-relaxed",
                          mutedTextClass,
                        )}
                      >
                        Trees are sorted by distance and the map centers on your
                        location.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleNearMe}
                        disabled={isLoading || isLocating}
                        className={getButtonClass(false, variant, "w-full justify-start")}
                      >
                        {nearMeLoading ? (
                          <Loader2
                            className="h-4 w-4 motion-safe:animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <LocateFixed className="h-4 w-4" aria-hidden="true" />
                        )}
                        Use My Location
                      </button>
                      {location.hasLocationError ? (
                        <p
                          className={cn(
                            "text-xs leading-relaxed",
                            errorTextClass,
                          )}
                        >
                          Location access is blocked. Enable permissions in your
                          browser, then try again.
                        </p>
                      ) : (
                        <p
                          className={cn(
                            "text-xs leading-relaxed",
                            mutedTextClass,
                          )}
                        >
                          Location is only requested when you tap Near Me or
                          choose a distance. MitiMara does not track you in the
                          background.
                        </p>
                      )}
                    </div>
                  )}
                </fieldset>

                {activeFiltersCount > 0 ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Active Filters</p>
                    <div className="flex flex-wrap gap-2">
                      {activeFilters.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={chip.onRemove}
                          aria-label={`Remove ${chip.label} filter`}
                          className={getChipClass(variant)}
                        >
                          <span>{chip.label}</span>
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      disabled={isLoading}
                      className={getButtonClass(false, variant, "w-full")}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Clear all filters
                    </button>
                  </div>
                ) : null}
              </CredenzaBody>

              <CredenzaFooter>
                <CredenzaClose asChild>
                  <button
                    type="button"
                    className={getButtonClass(false, variant, "flex-1")}
                  >
                    Close
                  </button>
                </CredenzaClose>
              </CredenzaFooter>
            </CredenzaContent>
          </Credenza>
        </div>
      </div>

      <div
        className={cn(
          "hidden flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 md:flex",
          variant === "public"
            ? "border-[#0e3a2e]/15 dark:border-[#ffd200]/20"
            : "border-border",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "text-[11px] font-bold uppercase tracking-[0.08em]",
              mutedTextClass,
            )}
          >
            Sort
          </span>
          <div
            role="group"
            aria-label="Sort Trees"
            className="flex flex-wrap items-center gap-1"
          >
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
                  className={getCompactButtonClass(
                    currentSort === option.value,
                    variant,
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {hasLocation ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-[11px] font-bold uppercase tracking-[0.08em]",
                mutedTextClass,
              )}
            >
              Radius
            </span>
            <div
              role="group"
              aria-label="Search radius"
              className="flex flex-wrap items-center gap-1"
            >
              {RADIUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={currentRadiusValue === option.value}
                  disabled={isLoading || radiusLoading}
                  onClick={() => handleRadiusChange(option.value)}
                  className={getCompactButtonClass(
                    currentRadiusValue === option.value,
                    variant,
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {typeof treeCount === "number" ? (
            <p className="font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] tabular-nums">
              {treeCount} {treeCount === 1 ? "Tree" : "Trees"}
            </p>
          ) : null}
          {typeof treeCount === "number" &&
          hasLocation &&
          currentRadiusValue !== defaultRadius ? (
            <span
              className={cn(
                "text-xs font-medium tabular-nums",
                mutedTextClass,
              )}
            >
              within {currentRadiusValue.toLocaleString("en-US")} km
            </span>
          ) : null}

          {activeFilters.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove ${chip.label} filter`}
              className={getChipClass(variant)}
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}

          {activeFiltersCount > 0 ? (
            <button
              type="button"
              onClick={clearAllFilters}
              disabled={isLoading}
              className={cn(
                "min-h-9 px-1 text-xs font-medium underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
                mutedTextClass,
                variant === "public"
                  ? "hover:text-[#0e2b22] focus-visible:ring-[#0e3a2e] dark:hover:text-[#f2efe6] dark:focus-visible:ring-[#ffd200]"
                  : "hover:text-foreground focus-visible:ring-ring",
              )}
            >
              Reset all
            </button>
          ) : null}
        </div>

        {viewMode && onViewModeChange ? (
          <div className="ml-auto flex shrink-0 items-center">
            <div
              role="group"
              aria-label="View mode"
              className="flex items-center gap-1 lg:hidden"
            >
              <button
                type="button"
                aria-pressed={viewMode !== "list"}
                onClick={() =>
                  onViewModeChange(viewMode === "split" ? "split" : "map")
                }
                className={getCompactButtonClass(
                  viewMode !== "list",
                  variant,
                )}
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Map</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => onViewModeChange("list")}
                className={getCompactButtonClass(
                  viewMode === "list",
                  variant,
                )}
              >
                <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                <span>List</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="View mode"
              className="hidden items-center gap-1 lg:flex"
            >
              {VIEW_MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = viewMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onViewModeChange(option.value)}
                    className={getCompactButtonClass(selected, variant)}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ProviderTreesFilters({
  treeCount,
  shallow,
  variant,
  counts,
  viewMode,
  onViewModeChange,
}: Omit<TreesFiltersProps, "locationMode">) {
  const {
    state: {
      latitude: deviceLat,
      longitude: deviceLng,
      loading: locationLoading,
      error: locationError,
    },
    requestCurrentLocation,
  } = useCurrentLocation();

  const requestLocation = (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => {
    if (deviceLat !== null && deviceLng !== null) {
      onSuccess({ latitude: deviceLat, longitude: deviceLng });
      return;
    }

    void requestCurrentLocation("balanced")
      .then((coords) => {
        onSuccess({ latitude: coords.latitude, longitude: coords.longitude });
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
              : "Enable location permissions and try again.";
        onError(message);
      });
  };

  return (
    <TreesFiltersView
      treeCount={treeCount}
      shallow={shallow}
      variant={variant ?? "operate"}
      counts={counts}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      location={{
        locationLoading,
        hasLocationError: Boolean(locationError),
        cachedCoords:
          deviceLat !== null && deviceLng !== null
            ? { latitude: deviceLat, longitude: deviceLng }
            : null,
        requestLocation,
      }}
    />
  );
}

function OptInTreesFilters({
  treeCount,
  shallow,
  variant,
  counts,
  viewMode,
  onViewModeChange,
}: Omit<TreesFiltersProps, "locationMode">) {
  const {
    status,
    latitude: deviceLat,
    longitude: deviceLng,
    error,
    requestLocation: requestOptInLocation,
  } = useOptInLocation();

  const requestLocation = (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => {
    if (deviceLat !== null && deviceLng !== null) {
      onSuccess({ latitude: deviceLat, longitude: deviceLng });
      return;
    }

    requestOptInLocation(
      (lat, lng) => {
        onSuccess({ latitude: lat, longitude: lng });
      },
      (message) => {
        onError(message);
      },
    );
  };

  return (
    <TreesFiltersView
      treeCount={treeCount}
      shallow={shallow}
      variant={variant ?? "operate"}
      counts={counts}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      location={{
        locationLoading: status === "locating",
        hasLocationError: Boolean(error),
        cachedCoords:
          deviceLat !== null && deviceLng !== null
            ? { latitude: deviceLat, longitude: deviceLng }
            : null,
        requestLocation,
      }}
    />
  );
}

export function TreesFilters({
  treeCount,
  locationMode = "provider",
  shallow,
  variant = "operate",
  counts,
  viewMode,
  onViewModeChange,
}: TreesFiltersProps) {
  if (locationMode === "opt-in") {
    return (
      <OptInTreesFilters
        treeCount={treeCount}
        shallow={shallow}
        variant={variant}
        counts={counts}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
      />
    );
  }

  return (
    <ProviderTreesFilters
      treeCount={treeCount}
      shallow={shallow}
      variant={variant}
      counts={counts}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
    />
  );
}
