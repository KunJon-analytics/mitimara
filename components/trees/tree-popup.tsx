"use client";

import Link from "next/link";
import { MapPin, Target, TreePine } from "lucide-react";
import { Popup } from "react-map-gl/maplibre";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/app/format";
import { formatDistanceKm, getTreeStageMeta } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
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
  const tree = popupInfo.tree;
  const isPublicExactPin =
    popupInfo.isPublicExactPin ?? tree.isPublicExactPin ?? false;
  const zoneCode = popupInfo.zoneCode ?? tree.zoneCode;
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  const badgeLabel = tree.verificationBadge ?? stage.label;
  const distanceLabel = formatDistanceKm(tree.distance);
  const isPublic = treeDetailHrefBase === "/trees";
  const shortId = tree.id.slice(-6);
  const speciesName = tree.speciesName?.trim() || null;
  const altText = speciesName ? `${speciesName} — Tree #${shortId}` : `Tree #${shortId}`;
  const thumbnailUrl = toCloudinaryThumbnailUrl(tree.thumbnailUrl, {
    width: 480,
    height: 300,
  });

  return (
    <Popup
      latitude={popupInfo.latitude}
      longitude={popupInfo.longitude}
      onClose={onClose}
      closeButton={true}
      closeOnClick={false}
    >
      <div className="text-card-foreground">
        <div className="aspect-[16/10] w-full border-b border-border bg-muted">
          {thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnailUrl}
              alt={altText}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              role="img"
              aria-label={altText}
              className="flex h-full w-full items-center justify-center"
            >
              <TreePine
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {speciesName ? (
                <>
                  <h3 className="truncate font-sans text-base font-semibold leading-snug tracking-tight text-foreground">
                    {speciesName}
                  </h3>
                  <p className="mt-1 font-mono text-xs leading-none tabular-nums text-muted-foreground">
                    #{shortId}
                  </p>
                </>
              ) : (
                <h3 className="font-sans text-base font-semibold leading-snug tracking-tight tabular-nums text-foreground">
                  Tree #{shortId}
                </h3>
              )}
            </div>
            <StatusBadge tone={stage.tone} className="shrink-0">
              {badgeLabel}
            </StatusBadge>
          </div>

          <dl className="flex flex-col gap-1.5 text-xs">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Planter</dt>
              <dd className="truncate font-medium text-foreground">
                @{tree.planter.username}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Date</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {formatDate(tree.createdAt, { fallback: "—" })}
              </dd>
            </div>
            {typeof tree.verificationCount === "number" ? (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Checks</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {`${tree.verificationCount} ${
                    tree.verificationCount === 1 ? "check" : "checks"
                  }`}
                </dd>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-3">
              <dt className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                <MapPin className="size-3" aria-hidden="true" />
                Location
              </dt>
              <dd className="text-xs text-foreground">
                {isPublicExactPin ? (
                  <span className="font-mono tabular-nums">
                    {tree.latitude.toFixed(4)}, {tree.longitude.toFixed(4)}
                  </span>
                ) : (
                  <>
                    Approximate zone ·{" "}
                    <span className="font-mono tabular-nums">{zoneCode}</span>
                  </>
                )}
              </dd>
            </div>
            {distanceLabel ? (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Distance</dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {distanceLabel}
                </dd>
              </div>
            ) : null}
            {tree.localBounty ? (
              <div className="flex items-start justify-between gap-3">
                <dt className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                  <Target className="size-3" aria-hidden="true" />
                  Local Bounty
                </dt>
                <dd className="min-w-0 truncate font-medium text-foreground">
                  {tree.localBounty.title}
                </dd>
              </div>
            ) : null}
          </dl>

          <div className="flex flex-col gap-2">
            <Button asChild size="sm" className="min-h-11 w-full">
              <Link href={`${treeDetailHrefBase}/${tree.id}`}>
                {isPublic ? "Inspect Photos & Proof" : "Open Tree Record"}
              </Link>
            </Button>

            {canVerifyTree(tree) ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-11 w-full"
              >
                <Link href="/app/verify-tree">
                  {isPublic ? "Verify & Earn Pi" : "Verify Nearby (≤ 2 km)"}
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Popup>
  );
}

export default TreePopup;
