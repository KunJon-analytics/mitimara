"use client";

import Link from "next/link";
import { RotateCcw, TreePine } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import { getMapAnimationDuration } from "@/components/map/use-map-theme";
import { Button } from "@/components/ui/button";
import { getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type { TreeData } from "@/lib/queries/types";
import type { PopupInfo } from "@/lib/trees/map-utils";
import { TreeMarkerWithPopup } from "./tree-marker-with-popup";
import { TreePopup, type TreeDetailHrefBase } from "./tree-popup";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
  treeDetailHrefBase?: TreeDetailHrefBase;
  emptyPlantHref?: string;
  shallow?: boolean;
};

export function TreesMap({
  trees,
  treeDetailHrefBase = "/app/tree",
  emptyPlantHref = "/app/plant-tree",
  shallow,
}: TreesMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [selectedPopup, setSelectedPopup] = useState<{
    filterKey: string;
    info: PopupInfo;
  } | null>(null);

  const {
    searchParams: { latitude, longitude, status, sortBy, radius },
    updateSearchParams,
  } = useMapSearchParams({ shallow });

  const filterKey = `${latitude ?? ""},${longitude ?? ""},${status ?? ""},${sortBy ?? ""},${radius ?? ""}`;

  const userLocation = useMemo(() => {
    return latitude !== null && longitude !== null
      ? { latitude, longitude }
      : undefined;
  }, [latitude, longitude]);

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

  const activePopup =
    selectedPopup &&
    selectedPopup.filterKey === filterKey &&
    trees.some((tree) => tree.id === selectedPopup.info.tree.id)
      ? selectedPopup.info
      : null;

  const handleSelectTree = useCallback(
    (info: PopupInfo) => {
      setSelectedPopup({ filterKey, info });
    },
    [filterKey],
  );

  const handleClosePopup = useCallback(() => {
    setSelectedPopup(null);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedPopup(null);
    updateSearchParams(null);
  }, [updateSearchParams]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-card">
      <BaseMap
        ref={mapRef}
        initialViewState={targetView}
        navigationPosition="top-left"
        attributionPosition="bottom-right"
        compactAttribution={true}
        onClick={handleClosePopup}
      >
        {userLocation ? <UserMarker userLocation={userLocation} /> : null}

        {trees.map((tree) => (
          <TreeMarkerWithPopup
            key={tree.id}
            tree={tree}
            onSelect={handleSelectTree}
          />
        ))}

        {activePopup ? (
          <TreePopup
            popupInfo={activePopup}
            onClose={handleClosePopup}
            treeDetailHrefBase={treeDetailHrefBase}
          />
        ) : null}
      </BaseMap>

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
