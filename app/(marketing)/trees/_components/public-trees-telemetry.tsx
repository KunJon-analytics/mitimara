import { ACTIVE_COUNTRIES } from "@/config/site";
import type { PublicTreeStatusFilter } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

export type PublicTreesStatusCounts = {
  all: number;
  verifying: number;
  verified: number;
};

type PublicTreesTelemetryProps = {
  totalCounts: PublicTreesStatusCounts;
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
    "depot-weave-green flex h-full flex-col justify-between border-2 px-3.5 py-4 text-left text-[var(--depot-on-green)] transition-colors hover:border-[#ffd200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-calico)]",
    isHighlighted
      ? "border-[#ffd200]"
      : "border-[#0b2d23] dark:border-[#ffd200]/35",
    selected && hasExplicitFilter && "bg-[#144a3b]",
  );
}

export function PublicTreesTelemetry({
  totalCounts,
  activeStatus,
  onTelemetryFilter,
  interactive,
}: PublicTreesTelemetryProps) {
  const tiles: TelemetryTile[] = [
    {
      key: "all",
      label: "Live Trees",
      value: totalCounts.all,
      note: `${ACTIVE_COUNTRIES} countries`,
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

  if (interactive) {
    return (
      <div
        role="group"
        aria-label="Filter Trees by verification status"
        className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:col-span-5"
      >
        {tiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            aria-pressed={activeStatus === tile.status}
            onClick={() => onTelemetryFilter?.(tile.status)}
            className={cn(
              getTileClass(tile, activeStatus === tile.status, hasExplicitFilter),
              tile.key === "all" && "col-span-2 sm:col-span-1",
            )}
          >
            <span className="flex w-full items-baseline justify-between gap-2">
              <span className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                {tile.value.toLocaleString("en-US")}
              </span>
              {tile.note ? (
                <span className="whitespace-nowrap text-xs font-medium text-[var(--depot-on-green-muted)] tabular-nums">
                  {tile.note}
                </span>
              ) : null}
            </span>
            <span className="depot-label mt-3 text-xs font-bold text-[var(--depot-on-green)]">
              {tile.label}
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <dl className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:col-span-5">
      {tiles.map((tile) => (
        <div
          key={tile.key}
          className={cn(
            getTileClass(tile, false, false),
            "flex-col-reverse",
            tile.key === "all" && "col-span-2 sm:col-span-1",
          )}
        >
          <dt className="depot-label mt-3 text-xs font-bold text-[var(--depot-on-green)]">
            {tile.label}
          </dt>
          <dd className="flex w-full items-baseline justify-between gap-2">
            <span className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
              {tile.value.toLocaleString("en-US")}
            </span>
            {tile.note ? (
              <span className="whitespace-nowrap text-xs font-medium text-[var(--depot-on-green-muted)] tabular-nums">
                {tile.note}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
