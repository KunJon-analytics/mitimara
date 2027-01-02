"use client";

import Link from "next/link";
import { CheckCircle2, LocateFixed, MapPin, Target, TreePine } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isTreeAdoptable } from "@/lib/adoptions/rules";
import { formatDate } from "@/lib/app/format";
import { formatDistanceKm, getTreeStageMeta } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import {
  canVerifyTree,
  getPublicTreeBadge,
  type PublicTreeBadgeKind,
} from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

type TreeExplorerCardProps = {
  tree: TreeMapItemWithDistance;
  variant?: "public" | "operate";
  detailHrefBase: "/trees" | "/app/tree";
  selected?: boolean;
  onFocusMap?: (treeId: string) => void;
};

const PUBLIC_BADGE_VARIANTS: Record<
  PublicTreeBadgeKind,
  "pi" | "success" | "destructive" | "neutral"
> = {
  pending: "pi",
  verified: "success",
  rejected: "destructive",
  neutral: "neutral",
};

export function TreeExplorerCard({
  tree,
  variant = "operate",
  detailHrefBase,
  selected = false,
  onFocusMap,
}: TreeExplorerCardProps) {
  const isPublic = variant === "public";
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  const badgeLabel = tree.verificationBadge ?? stage.label;
  const publicBadge = isPublic ? getPublicTreeBadge(tree) : null;
  const shortId = tree.id.slice(-6);
  const speciesName = tree.speciesName?.trim() || null;
  const title = speciesName ?? `Tree #${shortId}`;
  const altText = speciesName ? `${speciesName} — Tree #${shortId}` : `Tree #${shortId}`;
  const thumbnailUrl = toCloudinaryThumbnailUrl(tree.thumbnailUrl, { width: 320, height: 200 });
  const distanceLabel = formatDistanceKm(tree.distance);
  const checkCount = tree.verificationCount ?? 0;
  const canVerify = canVerifyTree(tree);
  const canAdopt =
    isPublic &&
    isTreeAdoptable({
      id: tree.id,
      planterId: "",
      status: tree.status,
      isAuthentic: tree.isAuthentic ?? null,
      archivedAt: null,
    });

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors",
        selected ? "border-primary ring-1 ring-primary" : "border-border",
      )}
      aria-current={selected ? "true" : undefined}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border bg-muted">
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnailUrl} alt={altText} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div
            role="img"
            aria-label={altText}
            className="flex h-full w-full items-center justify-center"
          >
            <TreePine className="size-9 text-muted-foreground" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              className={cn(
                "truncate font-sans text-base font-semibold leading-snug tracking-tight text-foreground",
                !speciesName && "tabular-nums",
              )}
            >
              {title}
            </h3>
            {speciesName ? (
              <p className="mt-1 font-mono text-xs leading-none tabular-nums text-muted-foreground">
                #{shortId}
              </p>
            ) : null}
          </div>
          {publicBadge ? (
            <Badge
              variant={PUBLIC_BADGE_VARIANTS[publicBadge.kind]}
              className="shrink-0 whitespace-nowrap"
            >
              {publicBadge.label}
            </Badge>
          ) : (
            <StatusBadge tone={stage.tone} className="shrink-0">
              {badgeLabel}
            </StatusBadge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted-foreground">
          <span className="truncate font-semibold text-foreground">
            @{tree.planter.username}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatDate(tree.createdAt, { fallback: "—" })}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {checkCount} {checkCount === 1 ? "check" : "checks"}
          </span>
          {distanceLabel ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">
              <LocateFixed className="size-3 shrink-0" aria-hidden="true" />
              {distanceLabel}
            </span>
          ) : null}
          {tree.localBounty ? (
            <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
              <Target className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">Local Bounty: {tree.localBounty.title}</span>
            </span>
          ) : null}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10"
            onClick={() => onFocusMap?.(tree.id)}
            disabled={!onFocusMap}
          >
            <MapPin aria-hidden="true" />
            <span>On Map</span>
          </Button>
          <Button
            asChild
            variant={isPublic ? "outline" : "default"}
            size="sm"
            className="min-h-10"
          >
            <Link href={`${detailHrefBase}/${tree.id}`}>
              {isPublic
                ? canAdopt
                  ? "Inspect & Adopt"
                  : "Inspect Proof"
                : "Details"}
            </Link>
          </Button>
          {canVerify ? (
            <Button asChild variant="outline" size="sm" className="min-h-10">
              <Link href="/app/verify-tree">
                <CheckCircle2 aria-hidden="true" />
                <span>Verify Nearby</span>
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
