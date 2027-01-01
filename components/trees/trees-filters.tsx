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
    currentStage,
    stageOptions,
    activeBountiesOnly,
    currentTimeRange,
    mutedTextClass,
    isLocating,
    activeFilters,
    activeFiltersCount,
    nearMeLoading,
    verifyShortcutActive,
    verifyLoading,
    radiusLoading,
    clearSearch,
    clearAllFilters,
    handleStageChange,
    handleBountiesToggle,
    handleRangeChange,
    handleSortChange,
    handleRadiusChange,
    clearLocation,
    handleNearMe,
    handleVerifyNearby,
  } = filters;

  return (
    <div className={cn("flex flex-col gap-3 text-sm", getToolbarContainerClass(variant))}>
      <div className="flex flex-wrap items-start gap-2">
        <div
          role="group"
          aria-label="Filter Trees by stage"
          className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center"
        >
          {stageOptions.map((option) => {
            const selected = currentStage === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                disabled={isLoading}
                onClick={() => handleStageChange(option.value)}
                className={getButtonClass(
                  selected,
                  variant,
                  "px-2 text-center leading-tight sm:px-3",
                )}
              >
                <span>{option.label}</span>
                {typeof option.count === "number" ? (
                  <span className="text-xs font-medium tabular-nums">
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
              "pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2",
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
                "absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                mutedTextClass,
                "hover:text-foreground",
              )}
            >
              <X className="size-4" aria-hidden="true" />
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
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-4" aria-hidden="true" />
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
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            )}
            <span>Verify ≤ {VERIFY_RADIUS} km</span>
          </button>

          <TreesFiltersSheet
            variant={variant}
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            isLoading={isLoading}
            isLocating={isLocating}
            currentStage={currentStage}
            stageOptions={stageOptions}
            activeBountiesOnly={activeBountiesOnly}
            currentTimeRange={currentTimeRange}
            currentSort={currentSort}
            currentRadiusValue={currentRadiusValue}
            hasLocation={hasLocation}
            radiusLoading={radiusLoading}
            nearMeLoading={nearMeLoading}
            location={location}
            activeFilters={activeFilters}
            activeFiltersCount={activeFiltersCount}
            onStageChange={handleStageChange}
            onBountiesToggle={handleBountiesToggle}
            onTimeRangeChange={handleRangeChange}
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
        currentTimeRange={currentTimeRange}
        activeBountiesOnly={activeBountiesOnly}
        isLoading={isLoading}
        radiusLoading={radiusLoading}
        activeFilters={activeFilters}
        activeFiltersCount={activeFiltersCount}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        onSortChange={handleSortChange}
        onRadiusChange={handleRadiusChange}
        onTimeRangeChange={handleRangeChange}
        onBountiesToggle={handleBountiesToggle}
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
