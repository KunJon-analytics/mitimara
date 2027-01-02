"use client";

import { cellToLatLng, latLngToCell } from "h3-js";
import type { GeoJSONSource } from "maplibre-gl";
import { useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Layer,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import {
  getMapAnimationDuration,
  useMapTheme,
} from "@/components/map/use-map-theme";
import { getPointsBounds, getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import {
  createSynthesizedUncoveredCell,
  getLivingGridResolutionForZoom,
  isRes8H3Index,
  livingGridCellsToGeoJson,
  synthesizeViewportRes8Cells,
  type LivingGridCellItem,
  type LivingGridCellState,
  type LivingGridStageFilter,
  type LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { H3StatsResolution } from "@/lib/geo/stats";
import type { TreeData } from "@/lib/queries/types";
import type { LivingGridBoundingBox } from "@/lib/queries/geo/living-grid";
import {
  defaultRadius,
  parseAsRes8H3Shallow,
  resolveStageFilter,
  resolveTimeRange,
} from "@/lib/trees/map-search-params";
import { treesToGeoJson, type PopupInfo } from "@/lib/trees/map-utils";
import { LivingGridCellSheet } from "./living-grid-cell-sheet";
import {
  LIVING_GRID_FILL_LAYER_ID,
  LIVING_GRID_LINE_LAYER_ID,
  LIVING_GRID_SOURCE_ID,
  createLivingGridFillLayer,
  createLivingGridHoverOutlineLayer,
  createLivingGridLineLayer,
  createLivingGridSelectedOutlineLayer,
  createLivingGridSponsoredOutlineLayer,
} from "./living-grid-layers";
import { TreePopup, type TreeDetailHrefBase } from "./tree-popup";
import {
  CLUSTER_COUNT_LAYER,
  CLUSTERS_LAYER,
  UNCLUSTERED_LAYER,
  createSelectedHaloLayer,
} from "./trees-map-layers";
import {
  TreesMapAdoptZoomHint,
  TreesMapControlStrip,
  TreesMapEmptyOverlay,
  TreesMapGridErrorChip,
  TreesMapStatusNote,
} from "./trees-map-overlays";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
  treeDetailHrefBase?: TreeDetailHrefBase;
  emptyPlantHref?: string;
  shallow?: boolean;
  isVisible?: boolean;
  selectedTreeId?: string | null;
  onSelectTreeId?: (treeId: string | null) => void;
  initialGridCells?: LivingGridCellItem[];
  livingGridEnabled?: boolean;
  stageFilter?: LivingGridStageFilter;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange;
  initialZoom?: number;
};

const LIVING_GRID_FETCH_LIMIT = "200";
const VIEWPORT_DEBOUNCE_MS = 180;
const ADOPT_HEX_RESOLUTION = 8;
const ADOPT_HEX_MIN_ZOOM = 9;
const ADOPT_HEX_ZOOM_TARGET = 10.5;
const ADOPT_HEX_MAX_CELLS = 250;

function normalizeLongitude(lng: number): number {
  const normalized = ((((lng + 180) % 360) + 360) % 360) - 180;
  return normalized === -180 && lng > 0 ? 180 : normalized;
}

function sameBoundingBox(
  a: LivingGridBoundingBox | null,
  b: LivingGridBoundingBox | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]
  );
}

type ViewportMap = {
  getZoom(): number;
  getBounds(): {
    getWest(): number;
    getSouth(): number;
    getEast(): number;
    getNorth(): number;
  };
};

function getViewportBoundingBox(
  map: ViewportMap,
): LivingGridBoundingBox | null {
  const bounds = map.getBounds();
  const rawWest = bounds.getWest();
  const rawSouth = bounds.getSouth();
  const rawEast = bounds.getEast();
  const rawNorth = bounds.getNorth();
  if (
    ![rawWest, rawSouth, rawEast, rawNorth].every((value) =>
      Number.isFinite(value),
    )
  ) {
    return null;
  }
  if (rawEast - rawWest >= 359.999) {
    return null;
  }
  const south = Math.max(-90, Math.min(90, rawSouth));
  const north = Math.max(-90, Math.min(90, rawNorth));
  const west = normalizeLongitude(rawWest);
  const east = normalizeLongitude(rawEast);
  return [
    Number(west.toFixed(5)),
    Number(south.toFixed(5)),
    Number(east.toFixed(5)),
    Number(north.toFixed(5)),
  ];
}

function isStatsResolution(value: unknown): value is H3StatsResolution {
  return value === 6 || value === 7 || value === 8 || value === 9;
}

type SelectedGridCell = {
  h3Index: string;
  resolution: H3StatsResolution;
  zoneCode?: string;
  state?: LivingGridCellState;
};

export function TreesMap({
  trees,
  treeDetailHrefBase = "/app/tree",
  emptyPlantHref = "/app/plant-tree",
  shallow,
  isVisible = true,
  selectedTreeId,
  onSelectTreeId,
  initialGridCells,
  livingGridEnabled = true,
  stageFilter,
  activeBountiesOnly,
  timeRange,
  initialZoom,
}: TreesMapProps) {
  const mapRef = useRef<MapRef>(null);
  const lastSyncedSelectionRef = useRef<string | null | undefined>(undefined);
  const skipNextExternalFlyRef = useRef<string | null>(null);
  const lastAppliedHexRef = useRef<string | null | undefined>(undefined);
  const isSheetPaymentBusyRef = useRef(false);
  const handleSheetPaymentBusyChange = useCallback((busy: boolean) => {
    isSheetPaymentBusyRef.current = busy;
  }, []);
  const hoveredH3Ref = useRef<string | null>(null);
  const cursorActiveRef = useRef(false);

  const [isHoveringFeature, setIsHoveringFeature] = useState(false);
  const [hoveredH3Index, setHoveredH3Index] = useState<string | null>(null);
  const [localSelection, setLocalSelection] = useState<{
    filterKey: string;
    treeId: string;
  } | null>(null);
  const [selectedCell, setSelectedCell] = useState<SelectedGridCell | null>(
    null,
  );
  const [isCellSheetOpen, setIsCellSheetOpen] = useState(false);
  const [gridCells, setGridCells] = useState<LivingGridCellItem[]>(
    () => initialGridCells ?? [],
  );
  const [isLoadingGrid, setIsLoadingGrid] = useState(false);
  const [gridTruncated, setGridTruncated] = useState(false);
  const [gridError, setGridError] = useState(false);
  const [gridReloadNonce, setGridReloadNonce] = useState(0);
  const [isMapLoaded, setIsMapLoaded] = useState(false);

  const {
    searchParams: {
      latitude,
      longitude,
      status,
      stage,
      bounties,
      range,
      sortBy,
      radius,
      query,
      mode,
    },
    updateSearchParams,
  } = useMapSearchParams({ shallow });
  const [urlHex, setUrlHex] = useQueryState("hex", parseAsRes8H3Shallow);
  const isAdoptHexMode = mode === "adopt-hex";

  const filterKey = `${latitude ?? ""},${longitude ?? ""},${status ?? ""},${stage ?? ""},${bounties ? "1" : ""},${range ?? ""},${sortBy ?? ""},${radius ?? ""},${query ?? ""}`;

  const userLocation = useMemo(
    () =>
      latitude !== null && longitude !== null
        ? { latitude, longitude }
        : undefined,
    [latitude, longitude],
  );

  const [initialView] = useState(() => {
    const base = getTreesInitialView({ trees, userLocation });
    if (typeof initialZoom === "number" && Number.isFinite(initialZoom)) {
      return {
        ...base,
        zoom: Math.min(18, Math.max(1, initialZoom)),
      };
    }
    return base;
  });

  const geojson = useMemo(() => treesToGeoJson(trees), [trees]);
  const treesById = useMemo(
    () => new Map(trees.map((tree) => [tree.id, tree])),
    [trees],
  );

  const { mapTheme } = useMapTheme();
  const effectiveStage = stageFilter ?? resolveStageFilter(stage, status);
  const effectiveBountiesOnly =
    activeBountiesOnly ?? Boolean(bounties);
  const effectiveTimeRange = timeRange ?? resolveTimeRange(range);

  const [viewport, setViewport] = useState<{
    resolution: H3StatsResolution;
    zoom: number;
    bbox: LivingGridBoundingBox | null;
  }>(() => ({
    resolution: getLivingGridResolutionForZoom(initialView.zoom),
    zoom: initialView.zoom,
    bbox: null,
  }));

  const activeGridResolution: H3StatsResolution = isAdoptHexMode
    ? ADOPT_HEX_RESOLUTION
    : viewport.resolution;
  const gridStageFilter: LivingGridStageFilter = isAdoptHexMode
    ? "all"
    : effectiveStage;
  const gridTimeRange: LivingGridTimeRange = isAdoptHexMode
    ? "all"
    : effectiveTimeRange;
  const gridBountiesOnly = isAdoptHexMode ? false : effectiveBountiesOnly;

  const syncViewport = useCallback((map: ViewportMap) => {
    const zoom = map.getZoom();
    const resolution = getLivingGridResolutionForZoom(zoom);
    const bbox = getViewportBoundingBox(map);
    setViewport((previous) => {
      if (
        previous.resolution === resolution &&
        previous.zoom === zoom &&
        sameBoundingBox(previous.bbox, bbox)
      ) {
        return previous;
      }
      return { resolution, zoom, bbox };
    });
  }, []);

  useEffect(() => {
    if (!livingGridEnabled || !viewport.bbox) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsLoadingGrid(false);
      return;
    }
    const bbox = viewport.bbox;
    const controller = new AbortController();
    setIsLoadingGrid(true);
    const timer = setTimeout(() => {
      setGridError(false);
      const params = new URLSearchParams({
        resolution: String(activeGridResolution),
        bbox: bbox.join(","),
        stage: gridStageFilter,
        timeRange: gridTimeRange,
        limit: LIVING_GRID_FETCH_LIMIT,
      });
      if (gridBountiesOnly) {
        params.set("activeBounties", "1");
      }
      fetch(`/api/trees/grid?${params.toString()}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Living Grid request failed: ${response.status}`);
          }
          return (await response.json()) as {
            cells?: LivingGridCellItem[];
            truncated?: boolean;
          };
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          if (Array.isArray(data.cells)) {
            setGridCells(data.cells);
          }
          setGridTruncated(data.truncated === true);
          setGridError(false);
          setIsLoadingGrid(false);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          setGridTruncated(false);
          setGridError(true);
          setIsLoadingGrid(false);
        });
    }, VIEWPORT_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeGridResolution,
    gridBountiesOnly,
    gridStageFilter,
    gridTimeRange,
    gridReloadNonce,
    livingGridEnabled,
    viewport.bbox,
  ]);

  const synthesizedAdoptGrid = useMemo(() => {
    if (!livingGridEnabled || !isAdoptHexMode) return null;
    if (!viewport.bbox || viewport.zoom < ADOPT_HEX_MIN_ZOOM) return null;
    const res8Cells = gridCells.filter(
      (cell) => cell.resolution === ADOPT_HEX_RESOLUTION,
    );
    return synthesizeViewportRes8Cells(
      viewport.bbox,
      res8Cells,
      ADOPT_HEX_MAX_CELLS,
    );
  }, [
    gridCells,
    isAdoptHexMode,
    livingGridEnabled,
    viewport.bbox,
    viewport.zoom,
  ]);

  const visibleGridCells = useMemo(() => {
    if (!livingGridEnabled) return [];
    if (isAdoptHexMode) return synthesizedAdoptGrid?.cells ?? [];
    // Keep the previous resolution's cells visible only while the new
    // viewport fetch is in flight, then filter strictly to the active
    // resolution once it settles (even if that yields an empty grid).
    if (isLoadingGrid) return gridCells;
    return gridCells.filter(
      (cell) => cell.resolution === activeGridResolution,
    );
  }, [
    activeGridResolution,
    gridCells,
    isAdoptHexMode,
    isLoadingGrid,
    livingGridEnabled,
    synthesizedAdoptGrid,
  ]);

  const renderedGridCells = useMemo(() => {
    if (
      !livingGridEnabled ||
      !isAdoptHexMode ||
      !selectedCell ||
      selectedCell.resolution !== ADOPT_HEX_RESOLUTION ||
      !isRes8H3Index(selectedCell.h3Index) ||
      visibleGridCells.some(
        (cell) => cell.h3Index === selectedCell.h3Index,
      )
    ) {
      return visibleGridCells;
    }
    const matchingCell = gridCells.find(
      (cell) =>
        cell.h3Index === selectedCell.h3Index &&
        cell.resolution === ADOPT_HEX_RESOLUTION,
    );
    if (matchingCell) {
      return [...visibleGridCells, matchingCell];
    }
    const synthetic = createSynthesizedUncoveredCell(selectedCell.h3Index);
    return [
      ...visibleGridCells,
      {
        ...synthetic,
        zoneCode: selectedCell.zoneCode ?? synthetic.zoneCode,
        state: selectedCell.state ?? synthetic.state,
      },
    ];
  }, [
    gridCells,
    isAdoptHexMode,
    livingGridEnabled,
    selectedCell,
    visibleGridCells,
  ]);

  const getKnownCellMetadata = useCallback(
    (h3Index: string): { zoneCode?: string; state?: LivingGridCellState } => {
      const match =
        visibleGridCells.find((cell) => cell.h3Index === h3Index) ??
        gridCells.find((cell) => cell.h3Index === h3Index);
      if (!match) return {};
      return { zoneCode: match.zoneCode, state: match.state };
    },
    [gridCells, visibleGridCells],
  );

  const gridGeojson = useMemo(
    () =>
      livingGridEnabled
        ? livingGridCellsToGeoJson(renderedGridCells)
        : { type: "FeatureCollection" as const, features: [] },
    [livingGridEnabled, renderedGridCells],
  );
  const gridFillLayer = useMemo(
    () => createLivingGridFillLayer(mapTheme),
    [mapTheme],
  );
  const gridLineLayer = useMemo(
    () => createLivingGridLineLayer(mapTheme),
    [mapTheme],
  );
  const gridSponsoredOutlineLayer = useMemo(
    () => createLivingGridSponsoredOutlineLayer(mapTheme),
    [mapTheme],
  );
  const gridHoverOutlineLayer = useMemo(
    () => createLivingGridHoverOutlineLayer(mapTheme, hoveredH3Index),
    [hoveredH3Index, mapTheme],
  );
  const gridSelectedOutlineLayer = useMemo(
    () =>
      createLivingGridSelectedOutlineLayer(
        mapTheme,
        selectedCell?.h3Index ?? null,
      ),
    [mapTheme, selectedCell?.h3Index],
  );

  const activePopup = useMemo<PopupInfo | null>(() => {
    const treeId = selectedTreeId !== undefined ? selectedTreeId
      : localSelection && localSelection.filterKey === filterKey ? localSelection.treeId : null;
    if (!treeId) return null;
    const tree = treesById.get(treeId);
    return tree
      ? {
          tree,
          latitude: tree.latitude,
          longitude: tree.longitude,
          isPublicExactPin: tree.isPublicExactPin,
          zoneCode: tree.zoneCode,
        }
      : null;
  }, [filterKey, localSelection, selectedTreeId, treesById]);

  useEffect(() => {
    if (selectedTreeId === undefined) return;
    if (lastSyncedSelectionRef.current === selectedTreeId) return;
    if (selectedTreeId === null) {
      lastSyncedSelectionRef.current = null;
      return;
    }
    const tree = treesById.get(selectedTreeId);
    if (!tree) return;
    lastSyncedSelectionRef.current = selectedTreeId;
    if (skipNextExternalFlyRef.current === selectedTreeId) {
      skipNextExternalFlyRef.current = null;
      return;
    }
    const map = mapRef.current;
    if (map) {
      map.flyTo({
        center: [tree.longitude, tree.latitude],
        zoom: Math.max(map.getZoom(), 14),
        duration: getMapAnimationDuration(600),
      });
    }
  }, [selectedTreeId, treesById]);

  useEffect(() => {
    if (!isVisible) return;
    let frame = 0;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    frame = window.requestAnimationFrame(() => {
      const map = mapRef.current;
      if (!map) return;
      map.resize();
      syncViewport(map);
      settleTimer = setTimeout(() => {
        const settledMap = mapRef.current;
        if (!settledMap) return;
        settledMap.resize();
        syncViewport(settledMap);
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (settleTimer !== null) clearTimeout(settleTimer);
    };
  }, [isVisible, syncViewport]);

  const updateHexParam = useCallback(
    (nextHex: string | null) => {
      lastAppliedHexRef.current = nextHex;
      void setUrlHex(nextHex);
    },
    [setUrlHex],
  );

  const handleClosePopup = useCallback(() => {
    setLocalSelection(null);
    onSelectTreeId?.(null);
  }, [onSelectTreeId]);

  useEffect(() => {
    if (!livingGridEnabled) return;
    const normalizedHex = urlHex ?? null;
    if (normalizedHex) {
      if (!isMapLoaded) return;
      if (lastAppliedHexRef.current === normalizedHex) return;
      lastAppliedHexRef.current = normalizedHex;
      let center: [number, number] | null = null;
      try {
        const [lat, lng] = cellToLatLng(normalizedHex);
        center = [lng, lat];
      } catch {
        center = null;
      }
      setLocalSelection(null);
      onSelectTreeId?.(null);
      setSelectedCell({
        h3Index: normalizedHex,
        resolution: ADOPT_HEX_RESOLUTION,
        ...getKnownCellMetadata(normalizedHex),
      });
      setIsCellSheetOpen(true);
      if (center) {
        mapRef.current?.flyTo({
          center,
          zoom: ADOPT_HEX_ZOOM_TARGET,
          duration: getMapAnimationDuration(600),
        });
      }
      return;
    }
    if (lastAppliedHexRef.current === null) return;
    const hadPreviousHex = typeof lastAppliedHexRef.current === "string";
    if (hadPreviousHex && isSheetPaymentBusyRef.current) return;
    lastAppliedHexRef.current = null;
    if (hadPreviousHex) {
      setIsCellSheetOpen(false);
      setSelectedCell((previous) =>
        previous && previous.resolution === ADOPT_HEX_RESOLUTION
          ? null
          : previous,
      );
    }
  }, [
    getKnownCellMetadata,
    isMapLoaded,
    livingGridEnabled,
    onSelectTreeId,
    urlHex,
  ]);

  useEffect(() => {
    if (!selectedCell) return;
    if (selectedCell.state !== undefined && selectedCell.zoneCode !== undefined) {
      return;
    }
    const metadata = getKnownCellMetadata(selectedCell.h3Index);
    const nextState = selectedCell.state ?? metadata.state;
    const nextZoneCode = selectedCell.zoneCode ?? metadata.zoneCode;
    if (nextState === selectedCell.state && nextZoneCode === selectedCell.zoneCode) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedCell((previous) => {
      if (!previous || previous.h3Index !== selectedCell.h3Index) {
        return previous;
      }
      return {
        ...previous,
        state: previous.state ?? metadata.state,
        zoneCode: previous.zoneCode ?? metadata.zoneCode,
      };
    });
  }, [getKnownCellMetadata, selectedCell]);

  const handleCellSheetOpenChange = useCallback(
    (open: boolean) => {
      setIsCellSheetOpen(open);
      if (!open) {
        setSelectedCell(null);
        updateHexParam(null);
      }
    },
    [updateHexParam],
  );

  const handleResetFilters = useCallback(() => {
    setLocalSelection(null);
    onSelectTreeId?.(null);
    updateSearchParams(null);
  }, [onSelectTreeId, updateSearchParams]);

  const handleMapClick = useCallback(
    (event: MapLayerMouseEvent) => {
      const map = mapRef.current;
      const features = event.features ?? [];

      if (livingGridEnabled && isAdoptHexMode) {
        const mapZoom = map?.getZoom() ?? viewport.zoom;
        if (mapZoom >= ADOPT_HEX_MIN_ZOOM) {
          try {
            const h3Index = latLngToCell(
              event.lngLat.lat,
              event.lngLat.lng,
              ADOPT_HEX_RESOLUTION,
            );
            handleClosePopup();
            setSelectedCell({
              h3Index,
              resolution: ADOPT_HEX_RESOLUTION,
              ...getKnownCellMetadata(h3Index),
            });
            setIsCellSheetOpen(true);
            updateHexParam(h3Index);
            return;
          } catch {
            // Fall through to closing the popup on invalid coordinates.
          }
        }
        handleClosePopup();
        return;
      }

      const treeFeature =
        features.find(
          (feature) => feature.layer?.id === "trees-unclustered",
        ) ??
        features.find((feature) => feature.layer?.id === "trees-clusters");
      if (treeFeature?.layer?.id === "trees-clusters" && map) {
        const clusterId = Number(treeFeature.properties?.cluster_id);
        if (!Number.isFinite(clusterId)) return;
        const coordinates: [number, number] =
          treeFeature.geometry?.type === "Point"
            ? [
                treeFeature.geometry.coordinates[0] ?? event.lngLat.lng,
                treeFeature.geometry.coordinates[1] ?? event.lngLat.lat,
              ]
            : [event.lngLat.lng, event.lngLat.lat];
        const source = map.getSource("trees-source") as
          | GeoJSONSource
          | undefined;
        if (!source) return;
        void Promise.resolve(source.getClusterExpansionZoom(clusterId))
          .then((expansionZoom) => {
            map.easeTo({
              center: coordinates,
              zoom: Math.min(expansionZoom, 16),
              duration: getMapAnimationDuration(450),
            });
          })
          .catch(() => {});
        return;
      }
      if (treeFeature?.layer?.id === "trees-unclustered") {
        const treeId = treeFeature.properties?.id;
        const tree =
          typeof treeId === "string" ? treesById.get(treeId) : undefined;
        if (tree) {
          setLocalSelection({ filterKey, treeId: tree.id });
          skipNextExternalFlyRef.current = tree.id;
          onSelectTreeId?.(tree.id);
          return;
        }
      }

      if (livingGridEnabled) {
        const hexFeature = features.find(
          (feature) =>
            feature.layer?.id === LIVING_GRID_FILL_LAYER_ID ||
            feature.layer?.id === LIVING_GRID_LINE_LAYER_ID,
        );
        const h3Index = hexFeature?.properties?.h3Index;
        if (typeof h3Index === "string" && h3Index.length > 0) {
          const featureResolution = Number(
            hexFeature?.properties?.resolution,
          );
          const resolution = isStatsResolution(featureResolution)
            ? featureResolution
            : viewport.resolution;
          handleClosePopup();
          setSelectedCell({
            h3Index,
            resolution,
            ...getKnownCellMetadata(h3Index),
          });
          setIsCellSheetOpen(true);
          updateHexParam(
            resolution === ADOPT_HEX_RESOLUTION ? h3Index : null,
          );
          return;
        }
      }
      handleClosePopup();
    },
    [
      filterKey,
      getKnownCellMetadata,
      handleClosePopup,
      isAdoptHexMode,
      livingGridEnabled,
      onSelectTreeId,
      treesById,
      updateHexParam,
      viewport.resolution,
      viewport.zoom,
    ],
  );

  const updateHoveredH3 = useCallback((nextH3: string | null) => {
    if (hoveredH3Ref.current === nextH3) return;
    hoveredH3Ref.current = nextH3;
    setHoveredH3Index(nextH3);
  }, []);

  const updateCursorActive = useCallback((active: boolean) => {
    if (cursorActiveRef.current === active) return;
    cursorActiveRef.current = active;
    setIsHoveringFeature(active);
  }, []);

  const handleMouseMove = useCallback(
    (event: MapLayerMouseEvent) => {
      const features = event.features ?? [];
      if (!livingGridEnabled) {
        updateHoveredH3(null);
        updateCursorActive(features.length > 0);
        return;
      }
      let nextH3: string | null = null;
      if (isAdoptHexMode) {
        const mapZoom = mapRef.current?.getZoom() ?? viewport.zoom;
        if (mapZoom >= ADOPT_HEX_MIN_ZOOM) {
          try {
            nextH3 = latLngToCell(
              event.lngLat.lat,
              event.lngLat.lng,
              ADOPT_HEX_RESOLUTION,
            );
          } catch {
            nextH3 = null;
          }
        }
      } else {
        const hexFeature = features.find(
          (feature) =>
            feature.layer?.id === LIVING_GRID_FILL_LAYER_ID ||
            feature.layer?.id === LIVING_GRID_LINE_LAYER_ID,
        );
        const propH3 = hexFeature?.properties?.h3Index;
        if (typeof propH3 === "string" && propH3.length > 0) {
          nextH3 = propH3;
        }
      }
      updateHoveredH3(nextH3);
      const hasTreeFeature = features.some(
        (feature) =>
          feature.layer?.id === "trees-clusters" ||
          feature.layer?.id === "trees-unclustered",
      );
      updateCursorActive(hasTreeFeature || Boolean(nextH3));
    },
    [
      isAdoptHexMode,
      livingGridEnabled,
      updateCursorActive,
      updateHoveredH3,
      viewport.zoom,
    ],
  );

  const handleMouseLeave = useCallback(() => {
    updateHoveredH3(null);
    updateCursorActive(false);
  }, [updateCursorActive, updateHoveredH3]);

  const handleFitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (trees.length >= 2) {
      const bounds = getPointsBounds(trees);
      if (bounds) {
        map.fitBounds(bounds, {
          padding: 48,
          maxZoom: 14,
          duration: getMapAnimationDuration(600),
        });
        return;
      }
    }
    const firstTree = trees[0];
    if (firstTree) {
      map.flyTo({
        center: [firstTree.longitude, firstTree.latitude],
        zoom: Math.max(map.getZoom(), 14),
        duration: getMapAnimationDuration(600),
      });
      return;
    }
    map.flyTo({
      center: [0, 0],
      zoom: 2,
      duration: getMapAnimationDuration(600),
    });
  }, [trees]);

  const handleMyLocation = useCallback(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    map.flyTo({
      center: [userLocation.longitude, userLocation.latitude],
      zoom: 13,
      duration: getMapAnimationDuration(600),
    });
  }, [userLocation]);

  const handleZoomInForAdopt = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const zoom = map.getZoom();
    const center = map.getCenter();
    const useUserLocation =
      Boolean(userLocation) &&
      (zoom < 3 ||
        (Math.abs(center.lat) < 0.001 && Math.abs(center.lng) < 0.001));
    const targetCenter: [number, number] =
      useUserLocation && userLocation
        ? [userLocation.longitude, userLocation.latitude]
        : Number.isFinite(center.lng) && Number.isFinite(center.lat)
          ? [center.lng, center.lat]
          : [0, 0];
    map.easeTo({
      center: targetCenter,
      zoom: ADOPT_HEX_ZOOM_TARGET,
      duration: getMapAnimationDuration(650),
    });
  }, [userLocation]);

  const handleZoomToAdoptCell = useCallback(
    (h3Index: string) => {
      const map = mapRef.current;
      let center: [number, number] | null = null;
      try {
        const [lat, lng] = cellToLatLng(h3Index);
        center = [lng, lat];
      } catch {
        center = null;
      }
      setIsCellSheetOpen(false);
      setSelectedCell(null);
      updateHexParam(null);
      if (map && center) {
        map.easeTo({
          center,
          zoom: ADOPT_HEX_ZOOM_TARGET,
          duration: getMapAnimationDuration(650),
        });
      }
    },
    [updateHexParam],
  );

  const handleRetryGrid = useCallback(() => {
    setGridError(false);
    setGridReloadNonce((value) => value + 1);
  }, []);

  const activeSelectedId = activePopup?.tree.id ?? "";
  const selectedHaloLayer = useMemo(
    () => createSelectedHaloLayer(activeSelectedId),
    [activeSelectedId],
  );

  const hasActiveFilters = Boolean(
    status ||
      effectiveStage !== "all" ||
      effectiveBountiesOnly ||
      effectiveTimeRange !== "all" ||
      query.trim() ||
      userLocation ||
      (radius !== null && radius !== defaultRadius),
  );

  const interactiveLayerIds = useMemo(
    () => [
      ...(livingGridEnabled
        ? [LIVING_GRID_FILL_LAYER_ID, LIVING_GRID_LINE_LAYER_ID]
        : []),
      "trees-clusters",
      "trees-unclustered",
    ],
    [livingGridEnabled],
  );

  const showAdoptZoomHint =
    livingGridEnabled &&
    isAdoptHexMode &&
    viewport.zoom < ADOPT_HEX_MIN_ZOOM;
  const showTruncatedNote =
    livingGridEnabled &&
    (gridTruncated || Boolean(synthesizedAdoptGrid?.capped));
  const showEmptyOverlay =
    !isAdoptHexMode &&
    trees.length === 0 &&
    visibleGridCells.length === 0;
  const showStatusStack =
    showAdoptZoomHint ||
    showTruncatedNote ||
    (livingGridEnabled && gridError);

  return (
    <div className="relative h-full w-full overflow-hidden bg-card">
      <BaseMap
        ref={mapRef}
        initialViewState={initialView}
        navigationPosition="top-left"
        attributionPosition="bottom-right"
        compactAttribution={true}
        interactiveLayerIds={interactiveLayerIds}
        cursor={isHoveringFeature ? "pointer" : "default"}
        onLoad={(event) => {
          syncViewport(event.target);
          setIsMapLoaded(true);
        }}
        onMoveEnd={(event) => syncViewport(event.target)}
        onClick={handleMapClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {livingGridEnabled ? (
          <Source
            id={LIVING_GRID_SOURCE_ID}
            type="geojson"
            data={gridGeojson}
          >
            <Layer {...gridFillLayer} />
            <Layer {...gridLineLayer} />
            <Layer {...gridSponsoredOutlineLayer} />
            <Layer {...gridHoverOutlineLayer} />
            <Layer {...gridSelectedOutlineLayer} />
          </Source>
        ) : null}
        {userLocation ? <UserMarker userLocation={userLocation} /> : null}
        <Source
          id="trees-source"
          type="geojson"
          data={geojson}
          cluster={true}
          clusterMaxZoom={13}
          clusterRadius={46}
        >
          <Layer {...CLUSTERS_LAYER} />
          <Layer {...CLUSTER_COUNT_LAYER} />
          <Layer {...UNCLUSTERED_LAYER} />
          <Layer {...selectedHaloLayer} />
        </Source>
        {activePopup ? (
          <TreePopup
            popupInfo={activePopup}
            onClose={handleClosePopup}
            treeDetailHrefBase={treeDetailHrefBase}
          />
        ) : null}
      </BaseMap>

      <TreesMapControlStrip
        showFitAll={trees.length > 0}
        showMyLocation={Boolean(userLocation)}
        onFitAll={handleFitAll}
        onMyLocation={handleMyLocation}
      />
      {showStatusStack ? (
        <div className="pointer-events-none absolute inset-x-0 top-14 z-20 flex flex-col items-center gap-2 px-3 sm:top-3">
          {showAdoptZoomHint ? (
            <TreesMapAdoptZoomHint onZoomIn={handleZoomInForAdopt} />
          ) : null}
          {showTruncatedNote ? (
            <TreesMapStatusNote>
              Zoom in to see all areas
            </TreesMapStatusNote>
          ) : null}
          {livingGridEnabled && gridError ? (
            <TreesMapGridErrorChip onRetry={handleRetryGrid} />
          ) : null}
        </div>
      ) : null}
      {showEmptyOverlay ? (
        <TreesMapEmptyOverlay
          hasActiveFilters={hasActiveFilters}
          onResetFilters={handleResetFilters}
          plantHref={emptyPlantHref}
        />
      ) : null}
      {livingGridEnabled ? (
        <LivingGridCellSheet
          open={isCellSheetOpen}
          onOpenChange={handleCellSheetOpenChange}
          cell={selectedCell}
          timeRange={isAdoptHexMode ? "all" : effectiveTimeRange}
          treeDetailHrefBase={treeDetailHrefBase}
          onZoomToAdopt={handleZoomToAdoptCell}
          onPaymentBusyChange={handleSheetPaymentBusyChange}
        />
      ) : null}
    </div>
  );
}
