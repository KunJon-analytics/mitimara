"use client";

import type { GeoJSONSource } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layer, Source, type MapLayerMouseEvent, type MapRef } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import { getMapAnimationDuration } from "@/components/map/use-map-theme";
import { getPointsBounds, getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type { TreeData } from "@/lib/queries/types";
import { defaultRadius } from "@/lib/trees/map-search-params";
import { treesToGeoJson, type PopupInfo } from "@/lib/trees/map-utils";
import { TreePopup, type TreeDetailHrefBase } from "./tree-popup";
import {
  CLUSTER_COUNT_LAYER, CLUSTERS_LAYER, UNCLUSTERED_LAYER, createSelectedHaloLayer,
} from "./trees-map-layers";
import { TreesMapControlStrip, TreesMapEmptyOverlay } from "./trees-map-overlays";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
  treeDetailHrefBase?: TreeDetailHrefBase; emptyPlantHref?: string; shallow?: boolean;
  selectedTreeId?: string | null; onSelectTreeId?: (treeId: string | null) => void;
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
  const [localSelection, setLocalSelection] = useState<{ filterKey: string; treeId: string } | null>(null);
  const {
    searchParams: { latitude, longitude, status, sortBy, radius, query }, updateSearchParams,
  } = useMapSearchParams({ shallow });
  const filterKey = `${latitude ?? ""},${longitude ?? ""},${status ?? ""},${sortBy ?? ""},${radius ?? ""},${query ?? ""}`;

  const userLocation = useMemo(
    () => (latitude !== null && longitude !== null ? { latitude, longitude } : undefined), [latitude, longitude]);
  const geojson = useMemo(() => treesToGeoJson(trees), [trees]);
  const treesById = useMemo(() => new Map(trees.map((tree) => [tree.id, tree])), [trees]);
  const targetView = useMemo(() => getTreesInitialView({ trees, userLocation }), [trees, userLocation]);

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
    [filterKey, handleClosePopup, onSelectTreeId, treesById],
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
      query.trim() ||
      userLocation ||
      (radius !== null && radius !== defaultRadius),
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
        onMouseEnter={(event) => setIsHoveringFeature(Boolean(event.features?.length))}
        onMouseLeave={() => setIsHoveringFeature(false)}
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

      <TreesMapControlStrip
        showFitAll={trees.length > 0}
        showMyLocation={Boolean(userLocation)}
        onFitAll={handleFitAll}
        onMyLocation={handleMyLocation}
      />
      {trees.length === 0 ? (
        <TreesMapEmptyOverlay
          hasActiveFilters={hasActiveFilters}
          onResetFilters={handleResetFilters}
          plantHref={emptyPlantHref}
        />
      ) : null}
    </div>
  );
}
