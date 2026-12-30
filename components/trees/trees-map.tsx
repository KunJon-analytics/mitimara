"use client";

import Link from "next/link";
import { LocateFixed, Maximize2, RotateCcw, TreePine } from "lucide-react";
import type { GeoJSONSource } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Layer,
  Source,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import { getMapAnimationDuration } from "@/components/map/use-map-theme";
import { Button } from "@/components/ui/button";
import { getPointsBounds, getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type { TreeData } from "@/lib/queries/types";
import {
  treesToGeoJson,
  type PopupInfo,
} from "@/lib/trees/map-utils";
import { TreePopup, type TreeDetailHrefBase } from "./tree-popup";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
  treeDetailHrefBase?: TreeDetailHrefBase;
  emptyPlantHref?: string;
  shallow?: boolean;
  selectedTreeId?: string | null;
  onSelectTreeId?: (treeId: string | null) => void;
};

const CLUSTERS_LAYER: LayerProps = {
  id: "trees-clusters",
  type: "circle",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": "#0e3a2e",
    "circle-stroke-color": "#ffd200",
    "circle-stroke-width": 2,
    "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 50, 25],
  },
};

const CLUSTER_COUNT_LAYER: LayerProps = {
  id: "trees-cluster-count",
  type: "symbol",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-font": ["Noto Sans Regular"],
    "text-size": 12,
    "text-allow-overlap": true,
  },
  paint: {
    "text-color": "#ffd200",
  },
};

const UNCLUSTERED_LAYER: LayerProps = {
  id: "trees-unclustered",
  type: "circle",
  filter: ["!", ["has", "point_count"]],
  paint: {
    "circle-color": ["get", "color"],
    "circle-radius": 7.5,
    "circle-stroke-width": 2,
    "circle-stroke-color": "#f2efe6",
  },
};

export function TreesMap({
  trees,
  treeDetailHrefBase = "/app/tree",
  emptyPlantHref = "/app/plant-tree",
  shallow,
  selectedTreeId,
  onSelectTreeId,
}: TreesMapProps) {
  const mapRef = useRef<MapRef>(null);
  const lastSyncedSelectionRef = useRef<string | null | undefined>(undefined);
  const skipNextExternalFlyRef = useRef<string | null>(null);
  const [isHoveringFeature, setIsHoveringFeature] = useState(false);
  const [localSelection, setLocalSelection] = useState<{
    filterKey: string;
    treeId: string;
  } | null>(null);

  const {
    searchParams: { latitude, longitude, status, sortBy, radius, query },
    updateSearchParams,
  } = useMapSearchParams({ shallow });

  const filterKey = `${latitude ?? ""},${longitude ?? ""},${status ?? ""},${sortBy ?? ""},${radius ?? ""},${query ?? ""}`;

  const userLocation = useMemo(() => {
    return latitude !== null && longitude !== null
      ? { latitude, longitude }
      : undefined;
  }, [latitude, longitude]);

  const geojson = useMemo(() => treesToGeoJson(trees), [trees]);
  const treesById = useMemo(
    () => new Map(trees.map((tree) => [tree.id, tree])),
    [trees],
  );

  const targetView = useMemo(
    () => getTreesInitialView({ trees, userLocation }),
    [trees, userLocation],
  );

  const targetKey = `${targetView.latitude},${targetView.longitude},${targetView.zoom}`;
  const prevTargetKeyRef = useRef(targetKey);

  useEffect(() => {
    if (prevTargetKeyRef.current === targetKey) {
      return;
    }

    prevTargetKeyRef.current = targetKey;
    mapRef.current?.flyTo({
      center: [targetView.longitude, targetView.latitude],
      zoom: targetView.zoom,
      duration: getMapAnimationDuration(800),
    });
  }, [targetKey, targetView.latitude, targetView.longitude, targetView.zoom]);

  const activePopup = useMemo<PopupInfo | null>(() => {
    const treeId =
      selectedTreeId !== undefined
        ? selectedTreeId
        : localSelection && localSelection.filterKey === filterKey
          ? localSelection.treeId
          : null;

    if (!treeId) {
      return null;
    }

    const tree = treesById.get(treeId);
    if (!tree) {
      return null;
    }

    return {
      tree,
      latitude: tree.latitude,
      longitude: tree.longitude,
    };
  }, [filterKey, localSelection, selectedTreeId, treesById]);

  useEffect(() => {
    if (selectedTreeId === undefined) {
      return;
    }
    if (lastSyncedSelectionRef.current === selectedTreeId) {
      return;
    }

    if (selectedTreeId === null) {
      lastSyncedSelectionRef.current = null;
      return;
    }

    const tree = treesById.get(selectedTreeId);
    if (!tree) {
      return;
    }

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
    setLocalSelection(null);
    onSelectTreeId?.(null);
  }, [onSelectTreeId]);

  const handleResetFilters = useCallback(() => {
    setLocalSelection(null);
    onSelectTreeId?.(null);
    updateSearchParams(null);
  }, [onSelectTreeId, updateSearchParams]);

  const handleMapClick = useCallback(
    (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const map = mapRef.current;

      if (feature?.layer?.id === "trees-clusters" && map) {
        const clusterId = Number(feature.properties?.cluster_id);
        if (!Number.isFinite(clusterId)) {
          return;
        }

        const coordinates: [number, number] =
          feature.geometry?.type === "Point"
            ? [
                feature.geometry.coordinates[0] ?? event.lngLat.lng,
                feature.geometry.coordinates[1] ?? event.lngLat.lat,
              ]
            : [event.lngLat.lng, event.lngLat.lat];

        const source = map.getSource("trees-source") as
          | GeoJSONSource
          | undefined;
        if (!source) {
          return;
        }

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
        const tree =
          typeof treeId === "string" ? treesById.get(treeId) : undefined;
        if (tree) {
          setLocalSelection({ filterKey, treeId: tree.id });
          skipNextExternalFlyRef.current = tree.id;
          onSelectTreeId?.(tree.id);
          return;
        }
      }

      handleClosePopup();
    },
    [filterKey, handleClosePopup, onSelectTreeId, treesById],
  );

  const handleMapMouseEnter = useCallback(
    (event: MapLayerMouseEvent) => {
      setIsHoveringFeature(Boolean(event.features?.length));
    },
    [],
  );

  const handleMapMouseLeave = useCallback(() => {
    setIsHoveringFeature(false);
  }, []);

  const handleFitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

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

      const firstTree = trees[0];
      map.flyTo({
        center: [firstTree.longitude, firstTree.latitude],
        zoom: 14,
        duration: getMapAnimationDuration(600),
      });
      return;
    }

    if (trees.length === 1) {
      const tree = trees[0];
      map.flyTo({
        center: [tree.longitude, tree.latitude],
        zoom: 14,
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
    if (!map || !userLocation) {
      return;
    }

    map.flyTo({
      center: [userLocation.longitude, userLocation.latitude],
      zoom: 13,
      duration: getMapAnimationDuration(600),
    });
  }, [userLocation]);

  const activeSelectedId = activePopup?.tree.id ?? "";
  const selectedHaloLayer: LayerProps = useMemo(
    () => ({
      id: "trees-selected-halo",
      type: "circle",
      filter: [
        "all",
        ["!", ["has", "point_count"]],
        ["==", ["get", "id"], activeSelectedId],
      ],
      paint: {
        "circle-radius": 13,
        "circle-color": "rgba(255, 210, 0, 0.18)",
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffd200",
      },
    }),
    [activeSelectedId],
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-card">
      <BaseMap
        ref={mapRef}
        initialViewState={targetView}
        navigationPosition="top-left"
        attributionPosition="bottom-right"
        compactAttribution={true}
        interactiveLayerIds={["trees-clusters", "trees-unclustered"]}
        cursor={isHoveringFeature ? "pointer" : "default"}
        onClick={handleMapClick}
        onMouseEnter={handleMapMouseEnter}
        onMouseLeave={handleMapMouseLeave}
      >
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

      <div
        role="group"
        aria-label="Map controls"
        className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded-sm border border-border bg-popover text-popover-foreground"
      >
        <button
          type="button"
          onClick={handleFitAll}
          className="inline-flex min-h-10 items-center gap-1.5 px-2.5 font-display text-xs font-bold uppercase leading-none tracking-[0.08em] text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Fit All</span>
        </button>
        {userLocation ? (
          <button
            type="button"
            onClick={handleMyLocation}
            className="inline-flex min-h-10 items-center gap-1.5 border-t border-border px-2.5 font-display text-xs font-bold uppercase leading-none tracking-[0.08em] text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>My Location</span>
          </button>
        ) : null}
      </div>

      {trees.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <section
            aria-labelledby="trees-empty-heading"
            className="pointer-events-auto w-full max-w-sm rounded-sm border border-border bg-card p-5 text-center text-card-foreground"
          >
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-muted text-muted-foreground [&_svg]:size-5"
              aria-hidden="true"
            >
              <TreePine />
            </div>
            <h2
              id="trees-empty-heading"
              className="mt-3 font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
            >
              No Trees Found
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              No planted Trees match the current filters. Reset filters or plant
              a Tree nearby.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetFilters}
                className="min-h-11"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reset Filters
              </Button>
              <Button asChild size="sm" className="min-h-11">
                <Link href={emptyPlantHref}>
                  <TreePine className="h-4 w-4" aria-hidden="true" />
                  Plant a Tree
                </Link>
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
