"use client";

import { Filter, Loader2, LocateFixed, MapPin, RotateCcw, X } from "lucide-react";

import {
  Credenza, CredenzaBody, CredenzaClose, CredenzaContent, CredenzaDescription,
  CredenzaFooter, CredenzaHeader, CredenzaTitle, CredenzaTrigger,
} from "@/components/ui/credenza";
import type { PublicTreeStatusFilter, SortBy } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";
import {
  RADIUS_OPTIONS,
  SORT_OPTIONS,
  getButtonClass,
  getChipClass,
  getErrorTextClass,
  getMutedTextClass,
  type ActiveFilterChip,
  type LocationControlsState,
  type StatusFilterOption,
  type TreesFiltersVariant,
} from "./trees-filters-shared";

type TreesFiltersSheetProps = {
  variant: TreesFiltersVariant;
  isOpen: boolean; onOpenChange: (open: boolean) => void;
  isLoading: boolean; isLocating: boolean; normalizedStatus: PublicTreeStatusFilter | null;
  statusOptions: StatusFilterOption[]; currentSort: SortBy; currentRadiusValue: number;
  hasLocation: boolean; radiusLoading: boolean; nearMeLoading: boolean;
  location: LocationControlsState; activeFilters: ActiveFilterChip[]; activeFiltersCount: number;
  onStatusChange: (value: PublicTreeStatusFilter | null) => void;
  onSortChange: (value: SortBy) => void; onRadiusChange: (value: number) => void;
  onNearMe: () => void; onClearLocation: () => void; onClearAllFilters: () => void;
};

export function TreesFiltersSheet(props: TreesFiltersSheetProps) {
  const {
    variant, isOpen, onOpenChange, isLoading, isLocating, normalizedStatus, statusOptions,
    currentSort, currentRadiusValue, hasLocation, radiusLoading, nearMeLoading, location,
    activeFilters, activeFiltersCount, onStatusChange, onSortChange, onRadiusChange, onNearMe,
    onClearLocation, onClearAllFilters,
  } = props;
  const mutedTextClass = getMutedTextClass(variant);
  const errorTextClass = getErrorTextClass(variant);

  return (
    <Credenza open={isOpen} onOpenChange={onOpenChange}>
      <CredenzaTrigger asChild>
        <button type="button" className={getButtonClass(false, variant)}>
          {isLoading || isLocating ? (
            <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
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

      <CredenzaContent className={cn("px-2", variant === "public" &&
        "depot-surface rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]")}>
        <CredenzaHeader>
          <CredenzaTitle>Filter &amp; Sort Trees</CredenzaTitle>
          <CredenzaDescription>Filter Trees by verification stage, sort order, location, and search radius.</CredenzaDescription>
        </CredenzaHeader>

        <CredenzaBody className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Status</legend>
            <div className="grid gap-2">
              {statusOptions.map((option) => (
                <button
                  key={option.label} type="button" aria-pressed={normalizedStatus === option.value}
                  disabled={isLoading} onClick={() => onStatusChange(option.value)}
                  className={getButtonClass(normalizedStatus === option.value, variant, "w-full justify-between")}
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

          <fieldset className="space-y-2">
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
                        variant === "public" ? "text-[#0e3a2e] dark:text-[#ffd200]" : "text-success",
                      )}
                      aria-hidden="true"
                    />
                    Location enabled
                  </div>
                  <button
                    type="button" aria-label="Clear location filter" onClick={onClearLocation}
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
                <p className={cn("text-xs leading-relaxed", mutedTextClass)}>
                  Trees are sorted by distance and the map centers on your location.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button" onClick={onNearMe} disabled={isLoading || isLocating}
                  className={getButtonClass(false, variant, "w-full justify-start")}
                >
                  {nearMeLoading ? (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="h-4 w-4" aria-hidden="true" />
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
            <div className="space-y-2">
              <p className="text-sm font-medium">Active Filters</p>
              <div className="flex flex-wrap gap-2">
                {activeFilters.map((chip) => (
                  <button
                    key={chip.key} type="button" onClick={chip.onRemove}
                    aria-label={`Remove ${chip.label} filter`} className={getChipClass(variant)}
                  >
                    <span>{chip.label}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <button
                type="button" onClick={onClearAllFilters} disabled={isLoading}
                className={getButtonClass(false, variant, "w-full")}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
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
