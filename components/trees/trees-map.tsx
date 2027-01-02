"use client";

import type { GeoJSONSource } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layer, Source, type MapLayerMouseEvent, type MapRef } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import {
  getMapAnimationDuration,
  useMapTheme,
} from "@/components/map/use-map-theme";
import { getPointsBounds, getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import {
  getLivingGridResolutionForZoom,
  livingGridCellsToGeoJson,
  type LivingGridCellItem,
  type LivingGridStageFilter,
  type LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { H3StatsResolution } from "@/lib/geo/stats";
import type { TreeData } from "@/lib/queries/types";
import type { LivingGridBoundingBox } from "@/lib/queries/geo/living-grid";
import {
  defaultRadius,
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
  createLivingGridLineLayer,
  createLivingGridSelectedOutlineLayer,
  createLivingGridSponsoredOutlineLayer,
} from "./living-grid-layers";
import { TreePopup, type TreeDetailHrefBase } from "./tree-popup";
import {
  CLUSTER_COUNT_LAYER, CLUSTERS_LAYER, UNCLUSTERED_LAYER, createSelectedHaloLayer,
} from "./trees-map-layers";
import { TreesMapControlStrip, TreesMapEmptyOverlay } from "./trees-map-overlays";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
  treeDetailHrefBase?: TreeDetailHrefBase; emptyPlantHref?: string; shallow?: boolean;
  selectedTreeId?: string | null; onSelectTreeId?: (treeId: string | null) => void;
  initialGridCells?: LivingGridCellItem[];
  livingGridEnabled?: boolean;
  stageFilter?: LivingGridStageFilter;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange;
  initialZoom?: number;
};

const LIVING_GRID_FETCH_LIMIT = "200";
const VIEWPORT_DEBOUNCE_MS = 180;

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

export function TreesMap({
  trees,
  treeDetailHrefBase = "/app/tree",
  emptyPlantHref = "/app/plant-tree",
  shallow,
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
  const [isHoveringFeature, setIsHoveringFeature] = useState(false);
  const [localSelection, setLocalSelection] = useState<{ filterKey: string; treeId: string } | null>(null);
  const [selectedCell, setSelectedCell] = useState<{
    h3Index: string;
    resolution: H3StatsResolution;
  } | null>(null);
  const [isCellSheetOpen, setIsCellSheetOpen] = useState(false);
  const [gridCells, setGridCells] = useState<LivingGridCellItem[]>(
    () => initialGridCells ?? [],
  );
  const {
    searchParams: { latitude, longitude, status, stage, bounties, range, sortBy, radius, query },
    updateSearchParams,
  } = useMapSearchParams({ shallow });
  const filterKey = `${latitude ?? ""},${longitude ?? ""},${status ?? ""},${stage ?? ""},${bounties ? "1" : ""},${range ?? ""},${sortBy ?? ""},${radius ?? ""},${query ?? ""}`;

  const userLocation = useMemo(
    () => (latitude !== null && longitude !== null ? { latitude, longitude } : undefined), [latitude, longitude]);
  const geojson = useMemo(() => treesToGeoJson(trees), [trees]);
  const treesById = useMemo(() => new Map(trees.map((tree) => [tree.id, tree])), [trees]);
  const baseTargetView = useMemo(
    () => getTreesInitialView({ trees, userLocation }),
    [trees, userLocation],
  );
  const targetView = useMemo(() => {
    if (typeof initialZoom !== "number" || !Number.isFinite(initialZoom)) {
      return baseTargetView;
    }
    return {
      ...baseTargetView,
      zoom: Math.min(18, Math.max(1, initialZoom)),
    };
  }, [baseTargetView, initialZoom]);

  const { mapTheme } = useMapTheme();
  const effectiveStage = stageFilter ?? resolveStageFilter(stage, status);
  const effectiveBountiesOnly =
    activeBountiesOnly ?? Boolean(bounties);
  const effectiveTimeRange = timeRange ?? resolveTimeRange(range);
  const [viewport, setViewport] = useState<{
    resolution: H3StatsResolution;
    bbox: LivingGridBoundingBox | null;
  }>(() => ({
    resolution: getLivingGridResolutionForZoom(targetView.zoom),
    bbox: null,
  }));

  const syncViewport = useCallback((map: ViewportMap) => {
    const resolution = getLivingGridResolutionForZoom(map.getZoom());
    const bbox = getViewportBoundingBox(map);
    setViewport((previous) => {
      if (
        previous.resolution === resolution &&
        sameBoundingBox(previous.bbox, bbox)
      ) {
        return previous;
      }
      return { resolution, bbox };
    });
  }, []);

  useEffect(() => {
    if (!livingGridEnabled) return;
    if (!viewport.bbox) return;
    const bbox = viewport.bbox;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        resolution: String(viewport.resolution),
        bbox: bbox.join(","),
        stage: effectiveStage,
        timeRange: effectiveTimeRange,
        limit: LIVING_GRID_FETCH_LIMIT,
      });
      if (effectiveBountiesOnly) {
        params.set("activeBounties", "1");
      }
      fetch(`/api/trees/grid?${params.toString()}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Living Grid request failed: ${response.status}`);
          }
          return (await response.json()) as { cells?: LivingGridCellItem[] };
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          if (Array.isArray(data.cells)) {
            setGridCells(data.cells);
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
        });
    }, VIEWPORT_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    effectiveBountiesOnly,
    effectiveStage,
    effectiveTimeRange,
    livingGridEnabled,
    viewport.bbox,
    viewport.resolution,
  ]);

  const visibleGridCells = useMemo(() => {
    const exactCells = gridCells.filter(
      (cell) => cell.resolution === viewport.resolution,
    );
    if (exactCells.length > 0) return exactCells;
    // While a resolution-switch fetch is in flight, keep showing the
    // previously loaded resolution instead of flashing an empty grid.
    return gridCells;
  }, [gridCells, viewport.resolution]);
  const gridGeojson = useMemo(
    () =>
      livingGridEnabled
        ? livingGridCellsToGeoJson(visibleGridCells)
        : { type: "FeatureCollection" as const, features: [] },
    [livingGridEnabled, visibleGridCells],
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
  const gridSelectedOutlineLayer = useMemo(
    () =>
      createLivingGridSelectedOutlineLayer(
        mapTheme,
        selectedCell?.h3Index ?? null,
      ),
    [mapTheme, selectedCell?.h3Index],
  );

  const targetKey = `${targetView.latitude},${targetView.longitude},${targetView.zoom}`;
  const prevTargetKeyRef = useRef(targetKey);
  useEffect(() => {
    if (prevTargetKeyRef.current === targetKey) return;
    prevTargetKeyRef.current = targetKey;
    mapRef.current?.flyTo({
      center: [targetView.longitude, targetView.latitude],
      zoom: targetView.zoom,
      duration: getMapAnimationDuration(800),
    });
  }, [targetKey, targetView.latitude, targetView.longitude, targetView.zoom]);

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

  const handleClosePopup = useCallback(() => {
    setLocalSelection(null); onSelectTreeId?.(null);
  }, [onSelectTreeId]);
  const handleResetFilters = useCallback(() => {
    setLocalSelection(null); onSelectTreeId?.(null); updateSearchParams(null);
  }, [onSelectTreeId, updateSearchParams]);

  const handleMapClick = useCallback(
    (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const map = mapRef.current;
      if (
        livingGridEnabled &&
        feature?.layer?.id &&
        (feature.layer.id === LIVING_GRID_FILL_LAYER_ID ||
          feature.layer.id === LIVING_GRID_LINE_LAYER_ID)
      ) {
        const h3Index = feature.properties?.h3Index;
        if (typeof h3Index === "string" && h3Index.length > 0) {
          const featureResolution = Number(feature.properties?.resolution);
          const resolution = isStatsResolution(featureResolution)
            ? featureResolution
            : viewport.resolution;
          handleClosePopup();
          setSelectedCell({ h3Index, resolution });
          setIsCellSheetOpen(true);
          return;
        }
      }
      if (feature?.layer?.id === "trees-clusters" && map) {
        const clusterId = Number(feature.properties?.cluster_id);
        if (!Number.isFinite(clusterId)) return;
        const coordinates: [number, number] =
          feature.geometry?.type === "Point"
            ? [
                feature.geometry.coordinates[0] ?? event.lngLat.lng,
                feature.geometry.coordinates[1] ?? event.lngLat.lat,
              ]
            : [event.lngLat.lng, event.lngLat.lat];
        const source = map.getSource("trees-source") as GeoJSONSource | undefined;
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
      if (feature?.layer?.id === "trees-unclustered") {
        const treeId = feature.properties?.id;
        const tree = typeof treeId === "string" ? treesById.get(treeId) : undefined;
        if (tree) {
          setLocalSelection({ filterKey, treeId: tree.id });
          skipNextExternalFlyRef.current = tree.id;
          onSelectTreeId?.(tree.id);
          return;
        }
      }
      handleClosePopup();
    },
    [filterKey, handleClosePopup, livingGridEnabled, onSelectTreeId, treesById, viewport.resolution],
  );

  const handleFitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (trees.length >= 2) {
      const bounds = getPointsBounds(trees);
      if (bounds) {
        map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: getMapAnimationDuration(600) });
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
    map.flyTo({ center: [0, 0], zoom: 2, duration: getMapAnimationDuration(600) });
  }, [trees]);

  const handleMyLocation = useCallback(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    map.flyTo({ center: [userLocation.longitude, userLocation.latitude], zoom: 13, duration: getMapAnimationDuration(600) });
  }, [userLocation]);

  const activeSelectedId = activePopup?.tree.id ?? "";
  const selectedHaloLayer = useMemo(() => createSelectedHaloLayer(activeSelectedId), [activeSelectedId]);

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

  return (
    <div className="relative h-full w-full overflow-hidden bg-card">
      <BaseMap
        ref={mapRef}
        initialViewState={targetView}
        navigationPosition="top-left"
        attributionPosition="bottom-right"
        compactAttribution={true}
        interactiveLayerIds={interactiveLayerIds}
        cursor={isHoveringFeature ? "pointer" : "default"}
        onLoad={(event) => syncViewport(event.target)}
        onMoveEnd={(event) => syncViewport(event.target)}
        onClick={handleMapClick}
        onMouseEnter={(event) => setIsHoveringFeature(Boolean(event.features?.length))}
        onMouseLeave={() => setIsHoveringFeature(false)}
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
      {trees.length === 0 && visibleGridCells.length === 0 ? (
        <TreesMapEmptyOverlay
          hasActiveFilters={hasActiveFilters}
          onResetFilters={handleResetFilters}
          plantHref={emptyPlantHref}
        />
      ) : null}
      {livingGridEnabled ? (
        <LivingGridCellSheet
          open={isCellSheetOpen}
          onOpenChange={(open) => {
            setIsCellSheetOpen(open);
            if (!open) setSelectedCell(null);
          }}
          cell={selectedCell}
          timeRange={effectiveTimeRange}
          treeDetailHrefBase={treeDetailHrefBase}
        />
      ) : null}
    </div>
  );
}
