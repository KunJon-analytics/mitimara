"use client";

import { TreePalm } from "lucide-react";

import { MapPin } from "@/components/map/map-pin";
import { getTreeStageMeta } from "@/lib/app/status-mappers";
import type { TreeData } from "@/lib/queries/types";
import {
  getTreeMarkerColor,
  getTreeMarkerStatus,
  type PopupInfo,
} from "@/lib/trees/map-utils";

type TreeMarkerWithPopupProps = {
  tree: TreeData & {
    distance?: number;
  };
  onSelect: (info: PopupInfo) => void;
};

export function TreeMarkerWithPopup({
  tree,
  onSelect,
}: TreeMarkerWithPopupProps) {
  const status = getTreeMarkerStatus(tree);
  const markerColor = getTreeMarkerColor(status);
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  const badgeLabel = tree.verificationBadge ?? stage.label;

  return (
    <MapPin
      latitude={tree.latitude}
      longitude={tree.longitude}
      color={markerColor}
      label={`Tree #${tree.id.slice(-6)} — ${badgeLabel}`}
      onClick={() =>
        onSelect({
          tree,
          latitude: tree.latitude,
          longitude: tree.longitude,
          isPublicExactPin: tree.isPublicExactPin,
          zoneCode: tree.zoneCode,
        })
      }
    >
      <TreePalm className="size-4" aria-hidden="true" />
    </MapPin>
  );
}

export default TreeMarkerWithPopup;
