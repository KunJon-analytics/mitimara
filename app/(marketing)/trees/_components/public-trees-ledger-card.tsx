import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPin, Target, TreePine } from "lucide-react";

import { formatDate } from "@/lib/app/format";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { canVerifyTree, getPublicTreeBadge } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

type PublicTreesLedgerCardProps = {
  tree: TreeMapItemWithDistance;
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
    <li className="flex flex-col border border-[#ffd200]/45 bg-[#09271f]/65 text-[var(--depot-on-green)]">
      <div
        className={cn(
          "relative aspect-[16/10] w-full overflow-hidden border-b border-[#ffd200]/30",
          thumbnailUrl ? "bg-[#e7e2d4]" : "bg-[#09271f]",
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
              className="h-10 w-10 text-[#ffd200]/80"
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {badge.pending ? (
        <div aria-hidden="true" className="h-1 w-full bg-[#ffd200]" />
      ) : null}

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              className={cn(
                "depot-display text-2xl font-bold text-[var(--depot-on-green)]",
                !speciesName && "tabular-nums",
              )}
            >
              {speciesName ?? `Tree #${shortId}`}
            </h3>
            {speciesName ? (
              <p className="mt-1 font-mono text-[11px] leading-none tabular-nums text-[var(--depot-on-green-muted)]">
                Tree #{shortId}
              </p>
            ) : null}
          </div>
          <span className="depot-label shrink-0 border border-[#ffd200]/45 px-2 py-0.5 text-xs font-bold text-[var(--depot-yellow)]">
            {badge.label}
          </span>
        </div>

        <dl className="space-y-1.5 text-xs text-[var(--depot-on-green-muted)]">
          <div className="flex items-baseline justify-between gap-2">
            <dt>Planter</dt>
            <dd className="truncate font-semibold text-[var(--depot-on-green)]">
              @{tree.planter.username}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt>Planted</dt>
            <dd className="tabular-nums text-[var(--depot-on-green)]">
              {formatDate(tree.createdAt, { fallback: "—" })}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt>Checks</dt>
            <dd className="tabular-nums text-[var(--depot-on-green)]">
              {checkCount} {checkCount === 1 ? "check" : "checks"}
            </dd>
          </div>
          {distanceLabel ? (
            <div className="flex items-baseline justify-between gap-2">
              <dt>Distance</dt>
              <dd className="tabular-nums text-[var(--depot-on-green)]">
                {distanceLabel}
              </dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-2">
            <dt className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              Pinned
            </dt>
            <dd className="font-mono tabular-nums text-[var(--depot-on-green)]">
              {tree.latitude.toFixed(4)}, {tree.longitude.toFixed(4)}
            </dd>
          </div>
          {tree.localBounty ? (
            <div className="flex items-start justify-between gap-2">
              <dt className="inline-flex shrink-0 items-center gap-1">
                <Target className="h-3 w-3" aria-hidden="true" />
                Local Bounty
              </dt>
              <dd className="min-w-0 truncate text-right font-semibold text-[var(--depot-on-green)]">
                {tree.localBounty.title}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-[#ffd200]/30 pt-3">
          <Link
            href={`/trees/${tree.id}`}
            className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>See Photos and Pin</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          {canVerifyTree(tree) ? (
            <Link
              href="/app/verify-tree"
              className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-on-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Verify Nearby</span>
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}
