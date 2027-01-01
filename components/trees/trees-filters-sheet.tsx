"use client";

import { Filter, Loader2, LocateFixed, MapPin, RotateCcw, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Credenza, CredenzaBody, CredenzaClose, CredenzaContent, CredenzaDescription,
  CredenzaFooter, CredenzaHeader, CredenzaTitle, CredenzaTrigger,
} from "@/components/ui/credenza";
import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { SortBy } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";
import {
  RADIUS_OPTIONS,
  SORT_OPTIONS,
  TIME_RANGE_OPTIONS,
  getButtonClass,
  getChipClass,
  getErrorTextClass,
  getMutedTextClass,
  type ActiveFilterChip,
  type LocationControlsState,
  type StageFilterOption,
  type TreesFiltersVariant,
} from "./trees-filters-shared";

type TreesFiltersSheetProps = {
  variant: TreesFiltersVariant;
  isOpen: boolean; onOpenChange: (open: boolean) => void;
  isLoading: boolean; isLocating: boolean;
  currentStage: LivingGridStageFilter;
  stageOptions: StageFilterOption[];
  activeBountiesOnly: boolean;
  currentTimeRange: LivingGridTimeRange;
  currentSort: SortBy; currentRadiusValue: number;
  hasLocation: boolean; radiusLoading: boolean; nearMeLoading: boolean;
  location: LocationControlsState; activeFilters: ActiveFilterChip[]; activeFiltersCount: number;
  onStageChange: (value: LivingGridStageFilter) => void;
  onBountiesToggle: (next: boolean) => void;
  onTimeRangeChange: (value: LivingGridTimeRange) => void;
  onSortChange: (value: SortBy) => void; onRadiusChange: (value: number) => void;
  onNearMe: () => void; onClearLocation: () => void; onClearAllFilters: () => void;
};

export function TreesFiltersSheet(props: TreesFiltersSheetProps) {
  const {
    variant, isOpen, onOpenChange, isLoading, isLocating,
    currentStage, stageOptions, activeBountiesOnly, currentTimeRange,
    currentSort, currentRadiusValue, hasLocation, radiusLoading, nearMeLoading,
    location, activeFilters, activeFiltersCount, onStageChange,
    onBountiesToggle, onTimeRangeChange, onSortChange, onRadiusChange,
    onNearMe, onClearLocation, onClearAllFilters,
  } = props;
  const mutedTextClass = getMutedTextClass(variant);
  const errorTextClass = getErrorTextClass(variant);

  return (
    <Credenza open={isOpen} onOpenChange={onOpenChange}>
      <CredenzaTrigger asChild>
        <button type="button" className={getButtonClass(false, variant)}>
          {isLoading || isLocating ? (
            <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Filter className="size-4" aria-hidden="true" />
          )}
          <span>Filters</span>
          {activeFiltersCount > 0 ? (
            <Badge
              variant="default"
              className="min-w-5 justify-center px-1.5 py-0 text-xs tabular-nums"
            >
              {activeFiltersCount}
            </Badge>
          ) : null}
        </button>
      </CredenzaTrigger>

      <CredenzaContent className="px-2">
        <CredenzaHeader>
          <CredenzaTitle>Filter &amp; Sort Trees</CredenzaTitle>
          <CredenzaDescription>
            Filter Trees by stage, active Local Bounties, time range, sort
            order, location, and search radius.
          </CredenzaDescription>
        </CredenzaHeader>

        <CredenzaBody className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Stage</legend>
            <div className="grid gap-2">
              {stageOptions.map((option) => (
                <button
                  key={option.value} type="button" aria-pressed={currentStage === option.value}
                  disabled={isLoading} onClick={() => onStageChange(option.value)}
                  className={getButtonClass(currentStage === option.value, variant, "w-full justify-between")}
                >
                  <span>{option.label}</span>
                  {typeof option.count === "number" ? (
                    <span className="text-xs font-medium tabular-nums">
                      {option.count.toLocaleString("en-US")}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Local Bounties</legend>
            <button
              type="button"
              aria-pressed={activeBountiesOnly}
              disabled={isLoading}
              onClick={() => onBountiesToggle(!activeBountiesOnly)}
              className={getButtonClass(
                activeBountiesOnly,
                variant,
                "w-full justify-start",
              )}
            >
              Active Local Bounties
            </button>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Time Range</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIME_RANGE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={currentTimeRange === option.value}
                  disabled={isLoading}
                  onClick={() => onTimeRangeChange(option.value)}
                  className={getButtonClass(
                    currentTimeRange === option.value,
                    variant,
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Sort By</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {SORT_OPTIONS.map((option) => {
                const disabled = Boolean(option.requiresLocation && !hasLocation);
                return (
                  <button
                    key={option.value} type="button" aria-pressed={currentSort === option.value}
                    disabled={disabled || isLoading} onClick={() => onSortChange(option.value)}
                    className={getButtonClass(currentSort === option.value, variant)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {!hasLocation ? (
              <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
                Turn on Near Me to sort by distance.
              </p>
            ) : null}
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Search Radius</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {RADIUS_OPTIONS.map((option) => (
                <button
                  key={option.value} type="button" aria-pressed={currentRadiusValue === option.value}
                  disabled={isLoading || radiusLoading} onClick={() => onRadiusChange(option.value)}
                  className={getButtonClass(currentRadiusValue === option.value, variant)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
              Choosing a distance uses your location once.
            </p>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Location</legend>
            {hasLocation ? (
              <div className="flex flex-col gap-2 rounded-lg border border-success/35 bg-success/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <MapPin className="size-4 text-success" aria-hidden="true" />
                    Location enabled
                  </div>
                  <button
                    type="button" aria-label="Clear location filter" onClick={onClearLocation}
                    disabled={isLoading}
                    className="inline-flex size-11 items-center justify-center rounded-md border border-border transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
                  Trees are sorted by distance and the map centers on your location.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button" onClick={onNearMe} disabled={isLoading || isLocating}
                  className={getButtonClass(false, variant, "w-full justify-start")}
                >
                  {nearMeLoading ? (
                    <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="size-4" aria-hidden="true" />
                  )}
                  Use My Location
                </button>
                {location.hasLocationError ? (
                  <p className={cn("text-xs leading-relaxed", errorTextClass)}>
                    Location access is blocked. Enable permissions in your browser, then try again.
                  </p>
                ) : (
                  <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
                    Location is only requested when you tap Near Me or choose a distance. MitiMara does not track you in the background.
                  </p>
                )}
              </div>
            )}
          </fieldset>

          {activeFiltersCount > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Active Filters</p>
              <div className="flex flex-wrap gap-2">
                {activeFilters.map((chip) => (
                  <button
                    key={chip.key} type="button" onClick={chip.onRemove}
                    aria-label={`Remove ${chip.label} filter`} className={getChipClass(variant)}
                  >
                    <span>{chip.label}</span>
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <button
                type="button" onClick={onClearAllFilters} disabled={isLoading}
                className={getButtonClass(false, variant, "w-full")}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Clear all filters
              </button>
            </div>
          ) : null}
        </CredenzaBody>

        <CredenzaFooter><CredenzaClose asChild>
          <button type="button" className={getButtonClass(false, variant, "flex-1")}>Close</button>
        </CredenzaClose></CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}
