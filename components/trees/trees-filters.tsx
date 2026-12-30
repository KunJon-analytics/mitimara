"use client";

import { CheckCircle2, LocateFixed, Loader2, Search, X } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";
import {
  useOptInTreesFiltersLocation,
  useProviderTreesFiltersLocation,
} from "./trees-filters-adapters";
import { TreesFiltersBar } from "./trees-filters-bar";
import {
  VERIFY_RADIUS,
  getButtonClass,
  getInputClass,
  getToolbarContainerClass,
  type LocationControlsState,
  type TreesFiltersProps,
  type TreesFiltersVariant,
  type TreeStatusCounts,
  type TreesViewMode,
} from "./trees-filters-shared";
import { TreesFiltersSheet } from "./trees-filters-sheet";
import { useTreesFiltersState } from "./trees-filters-state";

export type { TreesFiltersVariant, TreesViewMode } from "./trees-filters-shared";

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
  const filters = useTreesFiltersState({ location, shallow, variant, counts });
  const {
    searchInput,
    setSearchInput,
    isLoading,
    hasLocation,
    currentSort,
    currentRadiusValue,
    normalizedStatus,
    mutedTextClass,
    statusOptions,
    isLocating,
    activeFilters,
    activeFiltersCount,
    nearMeLoading,
    verifyShortcutActive,
    verifyLoading,
    radiusLoading,
    clearSearch,
    clearAllFilters,
    handleStatusChange,
    handleSortChange,
    handleRadiusChange,
    clearLocation,
    handleNearMe,
    handleVerifyNearby,
  } = filters;

  return (
    <div className={cn("flex flex-col gap-3 text-sm", getToolbarContainerClass(variant))}>
      <div className="flex flex-wrap items-start gap-2">
        <div role="group" aria-label="Filter Trees by status" className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {statusOptions.map((option) => {
            const selected = normalizedStatus === option.value;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={selected}
                disabled={isLoading}
                onClick={() => handleStatusChange(option.value)}
                className={getButtonClass(
                  selected,
                  variant,
                  "px-2 text-center leading-tight sm:px-3",
                )}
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

        <div className="relative w-full sm:min-w-[200px] sm:flex-1">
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

        <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2">
          <button
            type="button"
            aria-pressed={hasLocation}
            onClick={handleNearMe}
            disabled={isLoading || isLocating}
            className={getButtonClass(hasLocation, variant, "px-2 sm:px-3")}
          >
            {nearMeLoading ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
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
            className={getButtonClass(verifyShortcutActive, variant, "px-2 sm:px-3")}
          >
            {verifyLoading ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Verify ≤ {VERIFY_RADIUS} km</span>
          </button>

          <TreesFiltersSheet
            variant={variant}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            isLoading={isLoading}
            isLocating={isLocating}
            normalizedStatus={normalizedStatus}
            statusOptions={statusOptions}
            currentSort={currentSort}
            currentRadiusValue={currentRadiusValue}
            hasLocation={hasLocation}
            radiusLoading={radiusLoading}
            nearMeLoading={nearMeLoading}
            location={location}
            activeFilters={activeFilters}
            activeFiltersCount={activeFiltersCount}
            onStatusChange={handleStatusChange}
            onSortChange={handleSortChange}
            onRadiusChange={handleRadiusChange}
            onNearMe={handleNearMe}
            onClearLocation={clearLocation}
            onClearAllFilters={clearAllFilters}
          />
        </div>
      </div>

      <TreesFiltersBar
        variant={variant}
        treeCount={treeCount}
        hasLocation={hasLocation}
        currentSort={currentSort}
        currentRadiusValue={currentRadiusValue}
        isLoading={isLoading}
        radiusLoading={radiusLoading}
        activeFilters={activeFilters}
        activeFiltersCount={activeFiltersCount}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        onSortChange={handleSortChange}
        onRadiusChange={handleRadiusChange}
        onClearAllFilters={clearAllFilters}
      />
    </div>
  );
}

function ProviderTreesFilters(props: Omit<TreesFiltersProps, "locationMode">) {
  const location = useProviderTreesFiltersLocation();
  return (
    <TreesFiltersView
      {...props}
      variant={props.variant ?? "operate"}
      location={location}
    />
  );
}

function OptInTreesFilters(props: Omit<TreesFiltersProps, "locationMode">) {
  const location = useOptInTreesFiltersLocation();
  return (
    <TreesFiltersView
      {...props}
      variant={props.variant ?? "operate"}
      location={location}
    />
  );
}

export function TreesFilters({ locationMode = "provider", ...props }: TreesFiltersProps) {
  if (locationMode === "opt-in") {
    return <OptInTreesFilters {...props} />;
  }
  return <ProviderTreesFilters {...props} />;
}
