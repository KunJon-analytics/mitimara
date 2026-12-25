"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";

import { BaseMap } from "@/components/map/base-map";
import { UserMarker } from "@/components/map/map-pin";
import { getMapAnimationDuration } from "@/components/map/use-map-theme";
import { getTreesInitialView } from "@/config/map";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type { TreeData } from "@/lib/queries/types";
import { PopupInfo } from "../utils";
import TreeMarkerWithPopup from "./tree-marker-with-popup";
import TreePopup from "./tree-popup";

type TreesMapProps = {
  trees: (TreeData & { distance?: number })[];
};

export function TreesMap({ trees }: TreesMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [popupInfo, setPopupInfo] = useState<PopupInfo | null>(null);

  const {
    searchParams: { latitude, longitude },
  } = useMapSearchParams();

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
    popupInfo && trees.some((tree) => tree.id === popupInfo.tree.id)
      ? popupInfo
      : null;

  const handleSelectTree = useCallback((info: PopupInfo) => {
    setPopupInfo(info);
  }, []);

  return (
    <div className="h-full w-full rounded-lg overflow-hidden border">
      <BaseMap
        ref={mapRef}
        initialViewState={targetView}
        navigationPosition="top-left"
        attributionPosition="top-right"
        onClick={() => setPopupInfo(null)}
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
          <TreePopup popupInfo={activePopup} setPopupInfo={setPopupInfo} />
        ) : null}
      </BaseMap>
    </div>
  );
}
