"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import {
  defaultRadius,
  resolveStageFilter,
  resolveTimeRange,
  type SortBy,
} from "@/lib/trees/map-search-params";
import {
  STAGE_FILTER_LABELS,
  STAGE_FILTER_OPTIONS,
  TIME_RANGE_LABELS,
  VERIFY_RADIUS, getMutedTextClass, type ActiveFilterChip, type Coords,
  type LocationControlsState,
  type StageFilterOption,
  type TreeStatusCounts, type TreesFiltersVariant,
} from "./trees-filters-shared";

type PendingAction = "nearMe" | "verify" | "radius" | null;
type SearchDebounce = {
  lastPushed: string;
  timer: ReturnType<typeof setTimeout> | null;
  clearing: boolean;
};

const searchDebounceStates = new WeakMap<object, SearchDebounce>();

function createSearchDebounce(initialQuery: string) {
  const handle = {};
  searchDebounceStates.set(handle, {
    lastPushed: initialQuery,
    timer: null,
    clearing: false,
  });
  return handle;
}

function getSearchDebounce(handle: object): SearchDebounce {
  const state = searchDebounceStates.get(handle);
  if (!state) throw new Error("Missing search debounce state");
  return state;
}

type UseTreesFiltersStateArgs = {
  location: LocationControlsState;
  shallow?: boolean;
  variant: TreesFiltersVariant;
  counts?: TreeStatusCounts;
};

export function useTreesFiltersState({
  location, shallow, variant, counts,
}: UseTreesFiltersStateArgs) {
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const {
    searchParams: {
      latitude,
      longitude,
      status: currentStatus,
      stage: currentStageParam,
      bounties: currentBounties,
      range: currentRangeParam,
      sortBy: currentSort,
      radius: currentRadius,
      query,
    },
    updateSearchParams,
    isLoading,
  } = useMapSearchParams({ shallow });
  const [searchInput, setSearchInput] = useState(query);
  const [debounceHandle] = useState(() => createSearchDebounce(query));

  const hasLocation = latitude !== null && longitude !== null;
  const currentRadiusValue = currentRadius ?? defaultRadius;
  const currentStage: LivingGridStageFilter = resolveStageFilter(
    currentStageParam,
    currentStatus,
  );
  const activeBountiesOnly = Boolean(currentBounties);
  const currentTimeRange: LivingGridTimeRange = resolveTimeRange(
    currentRangeParam,
  );
  const mutedTextClass = getMutedTextClass(variant);
  const stageOptions: StageFilterOption[] = STAGE_FILTER_OPTIONS.map(
    (option) => ({
      ...option,
      count:
        option.value === "all"
          ? counts?.all
          : option.value === "needs_check"
            ? counts?.verifying
            : option.value === "confirmed_planting"
              ? counts?.verified
              : undefined,
    }),
  );
  const isLocating = pendingAction !== null || location.locationLoading;

  useEffect(() => {
    const debounce = getSearchDebounce(debounceHandle);
    if (debounce.clearing) {
      if (query === "") {
        debounce.clearing = false;
        debounce.lastPushed = "";
      }
      return;
    }
    if (query !== debounce.lastPushed) {
      debounce.lastPushed = query;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSearchInput(query);
    }
  }, [query, debounceHandle]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    const debounce = getSearchDebounce(debounceHandle);
    if (debounce.clearing) {
      if (trimmed === "") return;
      debounce.clearing = false;
    }
    if (trimmed === query) return;
    const timer = setTimeout(() => {
      const current = getSearchDebounce(debounceHandle);
      current.timer = null;
      current.lastPushed = trimmed;
      updateSearchParams((prevParams) => ({
        ...prevParams,
        query: trimmed ? trimmed : null,
      }));
    }, 180);
    debounce.timer = timer;
    return () => {
      clearTimeout(timer);
      if (debounce.timer === timer) debounce.timer = null;
    };
  }, [debounceHandle, searchInput, query, updateSearchParams]);

  const cancelPendingSearch = () => {
    const debounce = getSearchDebounce(debounceHandle);
    if (debounce.timer !== null) {
      clearTimeout(debounce.timer);
      debounce.timer = null;
    }
    debounce.clearing = query !== "";
    if (query === "") {
      debounce.lastPushed = "";
    }
  };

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
      (coords) => { setPendingAction(null); onSuccess(coords); },
      (message) => {
        setPendingAction(null);
        toast.error("Location unavailable", { description: message });
      },
    );
  };

  const handleStageChange = (value: LivingGridStageFilter) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      stage: value === "all" ? null : value,
      status: null,
    }));
  };
  const handleBountiesToggle = (next: boolean) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      bounties: next ? true : null,
    }));
  };
  const handleRangeChange = (value: LivingGridTimeRange) => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      range: value === "all" ? null : value,
    }));
  };
  const handleSortChange = (value: SortBy) => {
    if (value === "distance" && !hasLocation) return;
    updateSearchParams((prevParams) => ({ ...prevParams, sortBy: value }));
  };
  const clearLocation = () => {
    updateSearchParams((prevParams) => ({
      ...prevParams, latitude: null, longitude: null,
      sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
    }));
  };
  const handleNearMe = () => {
    if (hasLocation) { clearLocation(); return; }
    requestCoords("nearMe", (coords) => {
      updateSearchParams((prevParams) => ({
        ...prevParams, latitude: coords.latitude, longitude: coords.longitude, sortBy: "distance",
      }));
      toast.success("Location applied — showing Trees near you");
    });
  };

  const verifyShortcutActive =
    hasLocation && currentStage === "needs_check" &&
    currentRadiusValue === VERIFY_RADIUS && currentSort === "distance";

  const handleVerifyNearby = () => {
    if (verifyShortcutActive) {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: null,
        stage: null,
        radius: defaultRadius,
      }));
      return;
    }
    requestCoords("verify", (coords) => {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: null,
        stage: "needs_check",
        radius: VERIFY_RADIUS,
        sortBy: "distance",
        latitude: coords.latitude,
        longitude: coords.longitude,
      }));
      toast.success(`Showing Trees needing a check within ${VERIFY_RADIUS} km`);
    });
  };

  const handleRadiusChange = (value: number) => {
    if (value !== defaultRadius && !hasLocation) {
      requestCoords("radius", (coords) => {
        updateSearchParams((prevParams) => ({
          ...prevParams, radius: value, latitude: coords.latitude,
          longitude: coords.longitude, sortBy: "distance",
        }));
      });
      return;
    }
    updateSearchParams((prevParams) => ({ ...prevParams, radius: value }));
  };

  const clearSearch = () => {
    setSearchInput("");
    cancelPendingSearch();
    updateSearchParams((prevParams) => ({ ...prevParams, query: null }));
  };
  const clearAllFilters = () => {
    setSearchInput("");
    cancelPendingSearch();
    updateSearchParams(null);
  };

  const activeFilters: ActiveFilterChip[] = [];
  if (currentStage !== "all") {
    activeFilters.push({
      key: "stage",
      label: STAGE_FILTER_LABELS[currentStage],
      onRemove: () => handleStageChange("all"),
    });
  }
  if (activeBountiesOnly) {
    activeFilters.push({
      key: "bounties",
      label: "Active Local Bounties",
      onRemove: () => handleBountiesToggle(false),
    });
  }
  if (currentTimeRange !== "all") {
    activeFilters.push({
      key: "range",
      label: `Last ${TIME_RANGE_LABELS[currentTimeRange]}`,
      onRemove: () => handleRangeChange("all"),
    });
  }
  if (hasLocation) activeFilters.push({ key: "nearMe", label: "Near Me", onRemove: clearLocation });
  if (currentRadiusValue !== defaultRadius) {
    activeFilters.push({
      key: "radius", label: `Within ${currentRadiusValue.toLocaleString("en-US")} km`,
      onRemove: () => handleRadiusChange(defaultRadius),
    });
  }
  if (currentSort !== "newest") {
    activeFilters.push({
      key: "sort", label: currentSort === "distance" ? "Nearest" : "Oldest",
      onRemove: () => handleSortChange("newest"),
    });
  }
  if (query.trim()) {
    activeFilters.push({
      key: "query", label: `"${query.trim()}"`, onRemove: () => clearSearch(),
    });
  }

  return {
    searchInput, setSearchInput, isLoading, hasLocation, currentSort, currentRadiusValue,
    currentStage, stageOptions, activeBountiesOnly, currentTimeRange,
    mutedTextClass, isLocating, activeFilters,
    activeFiltersCount: activeFilters.length,
    nearMeLoading: pendingAction === "nearMe" || (location.locationLoading && pendingAction === null),
    verifyShortcutActive,
    verifyLoading: pendingAction === "verify",
    radiusLoading: pendingAction === "radius",
    clearSearch, clearAllFilters, handleStageChange, handleBountiesToggle,
    handleRangeChange, handleSortChange, handleRadiusChange,
    clearLocation, handleNearMe, handleVerifyNearby,
  };
}
