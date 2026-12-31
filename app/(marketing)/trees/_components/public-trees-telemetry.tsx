import type { PublicTreeStatusFilter } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

export type PublicTreesStatusCounts = {
  all: number;
  verifying: number;
  verified: number;
};

type PublicTreesTelemetryProps = {
  totalCounts: PublicTreesStatusCounts;
  activeCountries?: number;
  treesSubmitted?: number;
  activeStatus: PublicTreeStatusFilter | null;
  onTelemetryFilter?: (status: PublicTreeStatusFilter | null) => void;
  interactive: boolean;
};

type TelemetryTile = {
  key: string;
  label: string;
  value: number;
  note?: string;
  status: PublicTreeStatusFilter | null;
  highlight?: boolean;
};

function getTileClass(
  tile: TelemetryTile,
  selected: boolean,
  hasExplicitFilter: boolean,
) {
  const isHighlighted = hasExplicitFilter ? selected : Boolean(tile.highlight);
  return cn(
    "flex h-full flex-col justify-between gap-2 rounded-xl border border-border bg-card p-4 text-left text-card-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    isHighlighted && "border-primary bg-primary/5 ring-1 ring-primary",
  );
}

function getValueClass(tile: TelemetryTile, hasExplicitFilter: boolean) {
  return cn(
    "font-serif text-3xl font-semibold tabular-nums",
    tile.highlight && !hasExplicitFilter ? "text-pi" : "text-foreground",
  );
}

export function PublicTreesTelemetry({
  totalCounts,
  activeCountries = 0,
  treesSubmitted = 0,
  activeStatus,
  onTelemetryFilter,
  interactive,
}: PublicTreesTelemetryProps) {
  const countryNote =
    activeCountries > 0
      ? `${activeCountries} ${activeCountries === 1 ? "country" : "countries"}`
      : undefined;
  const tiles: TelemetryTile[] = [
    {
      key: "all",
      label: "Live Trees",
      value: totalCounts.all,
      note: countryNote,
      status: null,
    },
    {
      key: "verified",
      label: "Confirmed Real",
      value: totalCounts.verified,
      status: "MATURED",
    },
    {
      key: "verifying",
      label: "Need a Check",
      value: totalCounts.verifying,
      status: "VERIFYING",
      highlight: true,
    },
  ];

  const hasExplicitFilter = activeStatus !== null;
  const caption =
    treesSubmitted > 0
      ? `Showing ${totalCounts.all.toLocaleString("en-US")} listed map records out of ${treesSubmitted.toLocaleString("en-US")} trees logged. Planted drafts awaiting evidence or listing stay off the map.`
      : null;

  return (
    <div className="flex min-w-0 flex-col gap-2 lg:col-span-5">
      {interactive ? (
        <div
          role="group"
          aria-label="Filter Trees by verification status"
          className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3"
        >
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              aria-pressed={activeStatus === tile.status}
              onClick={() => onTelemetryFilter?.(tile.status)}
              className={cn(
                getTileClass(
                  tile,
                  activeStatus === tile.status,
                  hasExplicitFilter,
                ),
                tile.key === "all" && "col-span-2 sm:col-span-1",
              )}
            >
              <span className="flex w-full items-baseline justify-between gap-2">
                <span className={getValueClass(tile, hasExplicitFilter)}>
                  {tile.value.toLocaleString("en-US")}
                </span>
                {tile.note ? (
                  <span className="whitespace-nowrap text-xs font-medium text-muted-foreground tabular-nums">
                    {tile.note}
                  </span>
                ) : null}
              </span>
              <span className="text-xs font-medium text-muted-foreground">
                {tile.label}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <dl className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
          {tiles.map((tile) => (
            <div
              key={tile.key}
              className={cn(
                getTileClass(tile, false, false),
                "flex-col-reverse",
                tile.key === "all" && "col-span-2 sm:col-span-1",
              )}
            >
              <dt className="text-xs font-medium text-muted-foreground">
                {tile.label}
              </dt>
              <dd className="flex w-full items-baseline justify-between gap-2">
                <span className={getValueClass(tile, false)}>
                  {tile.value.toLocaleString("en-US")}
                </span>
                {tile.note ? (
                  <span className="whitespace-nowrap text-xs font-medium text-muted-foreground tabular-nums">
                    {tile.note}
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {caption ? (
        <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
          {caption}
        </p>
      ) : null}
    </div>
  );
}
