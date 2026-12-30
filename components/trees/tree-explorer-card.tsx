"use client";

import Link from "next/link";
import {
  CheckCircle2,
  LocateFixed,
  MapPin,
  Target,
  TreePine,
} from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { formatDistanceKm, getTreeStageMeta } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { canVerifyTree } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

type TreeExplorerCardProps = {
  tree: TreeMapItemWithDistance;
  variant: "public" | "operate";
  detailHrefBase: "/trees" | "/app/tree";
  selected?: boolean;
  onFocusMap?: (treeId: string) => void;
};

type PublicBadgeKind = "pending" | "verified" | "rejected" | "neutral";

function getPublicBadge(tree: TreeMapItemWithDistance): {
  label: string;
  kind: PublicBadgeKind;
} {
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  if (stage.tone === "warning" || stage.tone === "info") {
    return { label: "Needs a Check", kind: "pending" };
  }
  if (stage.tone === "destructive") {
    return { label: "Reported Fake", kind: "rejected" };
  }
  if (stage.tone === "success") {
    const badge = tree.verificationBadge?.trim();
    return {
      label: badge && badge !== "Planted" ? badge : "Confirmed Real",
      kind: "verified",
    };
  }
  return { label: stage.shortLabel, kind: "neutral" };
}

function getPublicBadgeClass(kind: PublicBadgeKind) {
  switch (kind) {
    case "pending":
      return "border-[#ffd200] bg-[#ffd200] text-[#0b2d23]";
    case "verified":
      return "border-[#0e3a2e] bg-[#0e3a2e] text-[#f2efe6] dark:border-[#ffd200]/55 dark:bg-transparent dark:text-[#ffd200]";
    case "rejected":
      return "border-[#0e3a2e]/40 bg-[#e7e2d4] text-[#0e2b22] dark:border-[#c2d4cb]/40 dark:bg-transparent dark:text-[#c2d4cb]";
    default:
      return "border-[#0e3a2e]/40 text-[#0e2b22] dark:border-[#c2d4cb]/40 dark:text-[#c2d4cb]";
  }
}

function getOutlineActionClass(isPublic: boolean) {
  return isPublic
    ? "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none border border-[#0e3a2e]/40 px-3 py-2 text-xs font-semibold text-[#0e2b22] transition-colors hover:border-[#0e3a2e] hover:bg-[#e7e2d4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 dark:border-[#ffd200]/40 dark:text-[#f2efe6] dark:hover:border-[#ffd200] dark:hover:bg-[#144a3b] dark:focus-visible:ring-[#ffd200]"
    : "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-sm border border-input bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";
}

function getPrimaryLinkClass(isPublic: boolean) {
  return isPublic
    ? "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none border border-[#0b2d23]/20 bg-[#ffd200] px-3 py-2 text-xs font-bold text-[#0b2d23] transition-colors hover:bg-[#f2c400] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 dark:border-[#ffd200] dark:focus-visible:ring-[#ffd200] dark:focus-visible:ring-offset-[#0d2f25]"
    : "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-sm bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
}

export function TreeExplorerCard({
  tree,
  variant,
  detailHrefBase,
  selected = false,
  onFocusMap,
}: TreeExplorerCardProps) {
  const isPublic = variant === "public";
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  const badgeLabel = tree.verificationBadge ?? stage.label;
  const publicBadge = isPublic ? getPublicBadge(tree) : null;
  const shortId = tree.id.slice(-6);
  const speciesName = tree.speciesName?.trim() || null;
  const title = speciesName ?? `Tree #${shortId}`;
  const altText = speciesName
    ? `${speciesName} — Tree #${shortId}`
    : `Tree #${shortId}`;
  const thumbnailUrl = toCloudinaryThumbnailUrl(tree.thumbnailUrl, {
    width: 320,
    height: 200,
  });
  const distanceLabel = formatDistanceKm(tree.distance);
  const checkCount = tree.verificationCount ?? 0;
  const canVerify = canVerifyTree(tree);

  return (
    <article
      className={cn(
        "flex flex-col transition-colors",
        isPublic
          ? "rounded-none border-2"
          : "rounded-sm border",
        isPublic
          ? selected
            ? "border-[#ffd200] bg-[#f2efe6] text-[#0e2b22] ring-2 ring-[#ffd200] ring-offset-2 ring-offset-[var(--depot-prose-bg)] dark:bg-[#09271f] dark:text-[#f2efe6]"
            : "border-[#0e3a2e]/25 bg-[#f2efe6] text-[#0e2b22] dark:border-[#ffd200]/35 dark:bg-[#09271f] dark:text-[#f2efe6]"
          : selected
            ? "border-primary bg-muted/50 text-card-foreground ring-1 ring-primary"
            : "border-border bg-card text-card-foreground",
      )}
      aria-current={selected ? "true" : undefined}
    >
      <div
        className={cn(
          "relative aspect-[16/10] w-full overflow-hidden border-b",
          isPublic
            ? "border-[#0e3a2e]/20 bg-[#e7e2d4] dark:border-[#ffd200]/25"
            : "border-border bg-muted",
        )}
      >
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
              className={cn(
                "h-9 w-9",
                isPublic
                  ? "text-[#3a564c] dark:text-[#c2d4cb]"
                  : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              className={cn(
                "truncate font-display text-lg font-bold uppercase leading-none tracking-[-0.015em]",
                !speciesName && "tabular-nums",
              )}
            >
              {title}
            </h3>
            {speciesName ? (
              <p
                className={cn(
                  "mt-1 font-mono text-[11px] leading-none tabular-nums",
                  isPublic
                    ? "text-[#3a564c] dark:text-[#c2d4cb]"
                    : "text-muted-foreground",
                )}
              >
                #{shortId}
              </p>
            ) : null}
          </div>

          {isPublic && publicBadge ? (
            <span
              className={cn(
                "depot-label inline-flex shrink-0 items-center border px-2 py-1 text-[11px] font-bold leading-none",
                getPublicBadgeClass(publicBadge.kind),
              )}
            >
              {publicBadge.label}
            </span>
          ) : (
            <StatusBadge tone={stage.tone} className="shrink-0">
              {badgeLabel}
            </StatusBadge>
          )}
        </div>

        <div
          className={cn(
            "flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs",
            isPublic
              ? "text-[#3a564c] dark:text-[#c2d4cb]"
              : "text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "truncate font-semibold",
              isPublic ? "text-[#0e2b22] dark:text-[#f2efe6]" : "text-foreground",
            )}
          >
            @{tree.planter.username}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {new Date(tree.createdAt).toLocaleDateString()}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {checkCount} {checkCount === 1 ? "check" : "checks"}
          </span>

          {distanceLabel ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                isPublic
                  ? "border-[#0e3a2e]/30 text-[#0e2b22] dark:border-[#ffd200]/35 dark:text-[#f2efe6]"
                  : "border-border bg-muted text-foreground",
              )}
            >
              <LocateFixed className="h-3 w-3 shrink-0" aria-hidden="true" />
              {distanceLabel}
            </span>
          ) : null}

          {tree.localBounty ? (
            <span
              className={cn(
                "inline-flex max-w-full items-center gap-1 border px-1.5 py-0.5 text-[11px] font-semibold",
                isPublic
                  ? "border-[#0e3a2e]/30 text-[#0e2b22] dark:border-[#ffd200]/35 dark:text-[#ffd200]"
                  : "border-border bg-muted text-foreground",
              )}
            >
              <Target className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Local Bounty: {tree.localBounty.title}
              </span>
            </span>
          ) : null}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onFocusMap?.(tree.id)}
            disabled={!onFocusMap}
            className={getOutlineActionClass(isPublic)}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>On Map</span>
          </button>

          <Link
            href={`${detailHrefBase}/${tree.id}`}
            className={getPrimaryLinkClass(isPublic)}
          >
            {isPublic ? "Inspect Proof" : "Details"}
          </Link>

          {canVerify ? (
            <Link
              href="/app/verify-tree"
              className={getOutlineActionClass(isPublic)}
            >
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Verify Nearby</span>
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
