"use client";

import Link from "next/link";
import { Popup } from "react-map-gl/maplibre";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { formatDistanceKm, getTreeStageMeta } from "@/lib/app/status-mappers";
import { canVerifyTree, type PopupInfo } from "@/lib/trees/map-utils";

export type TreeDetailHrefBase = "/trees" | "/app/tree";

type TreePopupProps = {
  popupInfo: PopupInfo;
  onClose: () => void;
  treeDetailHrefBase?: TreeDetailHrefBase;
};

export function TreePopup({
  popupInfo,
  onClose,
  treeDetailHrefBase = "/app/tree",
}: TreePopupProps) {
  const stage = getTreeStageMeta(
    popupInfo.tree.status,
    popupInfo.tree.isAuthentic,
  );
  const badgeLabel = popupInfo.tree.verificationBadge ?? stage.label;
  const distanceLabel = formatDistanceKm(popupInfo.tree.distance);
  const isPublic = treeDetailHrefBase === "/trees";

  return (
    <Popup
      latitude={popupInfo.latitude}
      longitude={popupInfo.longitude}
      onClose={onClose}
      closeButton={true}
      closeOnClick={false}
    >
      <div className="space-y-3 p-3 pr-8 text-card-foreground">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase leading-none tracking-[-0.015em] tabular-nums text-foreground">
            Tree #{popupInfo.tree.id.slice(-6)}
          </h3>
          <StatusBadge tone={stage.tone}>{badgeLabel}</StatusBadge>
        </div>

        <dl className="space-y-1.5 text-xs">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Planted by</dt>
            <dd className="truncate font-medium text-foreground">
              {popupInfo.tree.planter.username}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Date</dt>
            <dd className="font-medium tabular-nums text-foreground">
              {new Date(popupInfo.tree.createdAt).toLocaleDateString()}
            </dd>
          </div>
          {distanceLabel ? (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Distance</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {distanceLabel}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="flex flex-col gap-2">
          <Button asChild size="sm" className="min-h-10 w-full">
            <Link href={`${treeDetailHrefBase}/${popupInfo.tree.id}`}>
              {isPublic ? "Inspect Proof" : "View Details"}
            </Link>
          </Button>

          {canVerifyTree(popupInfo.tree) ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="min-h-10 w-full"
            >
              <Link href="/app/verify-tree">Verify Nearby</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </Popup>
  );
}

export default TreePopup;
