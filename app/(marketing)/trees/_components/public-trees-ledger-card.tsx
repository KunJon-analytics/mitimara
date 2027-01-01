import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPin, Target, TreePine } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/app/format";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import {
  canVerifyTree,
  getPublicTreeBadge,
  type PublicTreeBadgeKind,
} from "@/lib/trees/map-utils";

type PublicTreesLedgerCardProps = {
  tree: TreeMapItemWithDistance;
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

export function PublicTreesLedgerCard({ tree }: PublicTreesLedgerCardProps) {
  const badge = getPublicTreeBadge(tree);
  const shortId = tree.id.slice(-6);
  const speciesName = tree.speciesName?.trim() || null;
  const altText = speciesName
    ? `${speciesName} — Tree #${shortId}`
    : `Tree #${shortId}`;
  const thumbnailUrl = toCloudinaryThumbnailUrl(tree.thumbnailUrl, {
    width: 640,
    height: 400,
  });
  const distanceLabel = formatDistanceKm(tree.distance);
  const checkCount = tree.verificationCount ?? 0;

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border bg-muted">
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
              className="size-10 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {badge.pending ? (
        <div aria-hidden="true" className="h-1 w-full bg-pi" />
      ) : null}

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-sans text-base font-semibold leading-snug tracking-tight text-foreground">
              {speciesName ?? `Tree #${shortId}`}
            </h3>
            {speciesName ? (
              <p className="mt-1 text-xs leading-none text-muted-foreground">
                Tree{" "}
                <span className="font-mono tabular-nums">#{shortId}</span>
              </p>
            ) : null}
          </div>
          <Badge
            variant={PUBLIC_BADGE_VARIANTS[badge.kind]}
            className="shrink-0 whitespace-nowrap"
          >
            {badge.label}
          </Badge>
        </div>

        <dl className="flex flex-col gap-1.5 text-xs text-muted-foreground">
          <div className="flex items-baseline justify-between gap-2">
            <dt>Planter</dt>
            <dd className="truncate font-semibold text-foreground">
              @{tree.planter.username}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt>Planted</dt>
            <dd className="tabular-nums text-foreground">
              {formatDate(tree.createdAt, { fallback: "—" })}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt>Checks</dt>
            <dd className="tabular-nums text-foreground">
              {checkCount} {checkCount === 1 ? "check" : "checks"}
            </dd>
          </div>
          {distanceLabel ? (
            <div className="flex items-baseline justify-between gap-2">
              <dt>Distance</dt>
              <dd className="tabular-nums text-foreground">
                {distanceLabel}
              </dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-2">
            <dt className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden="true" />
              Pinned
            </dt>
            <dd className="text-right text-foreground">
              {tree.isPublicExactPin ? (
                <span className="font-mono tabular-nums">
                  {tree.latitude.toFixed(4)}, {tree.longitude.toFixed(4)}
                </span>
              ) : (
                <>
                  Zone ·{" "}
                  <span className="font-mono tabular-nums">
                    {tree.zoneCode}
                  </span>
                </>
              )}
            </dd>
          </div>
          {tree.localBounty ? (
            <div className="flex items-start justify-between gap-2">
              <dt className="inline-flex shrink-0 items-center gap-1">
                <Target className="size-3" aria-hidden="true" />
                Local Bounty
              </dt>
              <dd className="min-w-0 truncate text-right font-semibold text-foreground">
                {tree.localBounty.title}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
          <Link
            href={`/trees/${tree.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span>See Photos and Pin</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          {canVerifyTree(tree) ? (
            <Link
              href="/app/verify-tree"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>Verify Nearby</span>
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}
