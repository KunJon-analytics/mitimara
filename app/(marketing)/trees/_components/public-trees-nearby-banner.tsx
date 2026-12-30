import Link from "next/link";

import {
  DepotButtonLabel,
  depotOutlineAdaptiveBtnClass,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import {
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { cn } from "@/lib/utils";

type PublicTreesNearbyBannerProps = {
  interactive: boolean;
  hasLocation: boolean;
  nearbyVerifiableCount: number;
  closestDistanceLabel: string | null;
  treesCount: number;
  radius: number;
  onShowAllTrees?: () => void;
};

export function PublicTreesNearbyBanner({
  interactive,
  hasLocation,
  nearbyVerifiableCount,
  closestDistanceLabel,
  treesCount,
  radius,
  onShowAllTrees,
}: PublicTreesNearbyBannerProps) {
  if (!interactive || !hasLocation) {
    return null;
  }

  if (nearbyVerifiableCount > 0) {
    return (
      <div className="depot-weave-green flex flex-col gap-3 border-2 border-[#ffd200] px-4 py-4 text-[var(--depot-on-green)] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0 space-y-1">
          <p className="depot-display text-xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
            {nearbyVerifiableCount}{" "}
            {nearbyVerifiableCount === 1 ? "tree" : "trees"} within{" "}
            {treeLogicConfig.maxVerifierDistance} km need a neighbor check
          </p>
          <p className="text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
            Walk within {verificationV2Config.maxPhysicalVerifyMeters} m, snap a
            fresh photo, and earn Pi shares in the{" "}
            {epochEconomyConfig.epochDurationDays}-day payout cycle.
          </p>
        </div>
        <Link
          href="/app/verify-tree"
          className={cn(
            depotPrimaryBtnClass,
            "inline-flex shrink-0 items-center justify-center self-start sm:self-center",
          )}
        >
          <DepotButtonLabel>Check Nearest Tree</DepotButtonLabel>
        </Link>
      </div>
    );
  }

  if (treesCount > 0) {
    return (
      <div className="flex flex-col gap-3 rounded-none border-2 border-[#0e3a2e]/25 bg-[#e7e2d4] px-4 py-4 text-[#0e2b22] sm:flex-row sm:items-center sm:justify-between sm:gap-6 dark:border-[#ffd200]/40 dark:bg-[#09271f] dark:text-[#f2efe6]">
        <p className="text-sm leading-relaxed">
          No trees within {treeLogicConfig.maxVerifierDistance} km need a check
          right now.
          {closestDistanceLabel
            ? ` Closest matching tree is ${closestDistanceLabel} away.`
            : ""}
        </p>
        <Link
          href="/app/plant-tree"
          className={cn(
            depotOutlineAdaptiveBtnClass,
            "inline-flex shrink-0 items-center justify-center self-start sm:self-center",
          )}
        >
          <DepotButtonLabel>Plant a Tree Here</DepotButtonLabel>
        </Link>
      </div>
    );
  }

  const radiusLabel = radius.toLocaleString("en-US");
  return (
    <div className="flex flex-col gap-3 rounded-none border-2 border-dashed border-[#ffd200] bg-[#0e3a2e] px-4 py-4 text-[#f2efe6] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <p className="text-sm leading-relaxed">
        No trees pinned within {radiusLabel} km yet — be the first planter in
        your neighborhood.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onShowAllTrees?.()}
          disabled={!onShowAllTrees}
          className={cn(
            depotPrimaryBtnClass,
            "inline-flex items-center justify-center disabled:pointer-events-none disabled:opacity-60",
          )}
        >
          <DepotButtonLabel>Show All Global Trees</DepotButtonLabel>
        </button>
        <Link
          href="/app/plant-tree"
          className={cn(
            depotOutlineOnGreenBtnClass,
            "inline-flex items-center justify-center",
          )}
        >
          <DepotButtonLabel>Plant the First Tree</DepotButtonLabel>
        </Link>
      </div>
    </div>
  );
}
