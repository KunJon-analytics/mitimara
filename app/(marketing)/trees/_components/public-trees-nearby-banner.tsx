"use client";

import Link from "next/link";

import { OPEN_MARA_EVENT } from "@/components/chat/events";
import { Button } from "@/components/ui/button";
import {
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";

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

  const openMara = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(OPEN_MARA_EVENT));
  };

  const adoptionActions = (
    <>
      <Button asChild variant="ghost" size="sm" className="min-h-11">
        <Link href="/donate#adopt">Adopt a Tree</Link>
      </Button>
      <Button asChild variant="ghost" size="sm" className="min-h-11">
        <Link href="/trees?view=map&mode=adopt-hex">Guard a Hex</Link>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11"
        onClick={openMara}
      >
        Ask Mara
      </Button>
    </>
  );

  if (nearbyVerifiableCount > 0) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-pi/35 bg-pi-soft p-4 text-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-serif text-xl font-semibold tracking-tight tabular-nums text-foreground">
            {nearbyVerifiableCount}{" "}
            {nearbyVerifiableCount === 1 ? "tree" : "trees"} within{" "}
            {treeLogicConfig.maxVerifierDistance} km need a neighbor check
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Walk within {verificationV2Config.maxPhysicalVerifyMeters} m, snap a
            fresh photo, and earn Pi shares in the{" "}
            {epochEconomyConfig.epochDurationDays}-day payout cycle.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="pi" className="shrink-0">
            <Link href="/app/verify-tree">Check Nearest Tree</Link>
          </Button>
          {adoptionActions}
        </div>
      </div>
    );
  }

  if (treesCount > 0) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-secondary p-4 text-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="text-sm leading-relaxed">
          No trees within {treeLogicConfig.maxVerifierDistance} km need a check
          right now.
          {closestDistanceLabel
            ? ` Closest matching tree is ${closestDistanceLabel} away.`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="default" className="shrink-0">
            <Link href="/app/plant-tree">Plant a Tree Here</Link>
          </Button>
          {adoptionActions}
        </div>
      </div>
    );
  }

  const radiusLabel = radius.toLocaleString("en-US");
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-card p-4 text-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <p className="text-sm leading-relaxed">
        No trees pinned within {radiusLabel} km yet — be the first planter in
        your neighborhood, or back a tree, guard a hex, or ask Mara where to
        start.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onShowAllTrees ? (
          <Button type="button" variant="default" onClick={onShowAllTrees}>
            Show All Global Trees
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/app/plant-tree">Plant the First Tree</Link>
        </Button>
        {adoptionActions}
      </div>
    </div>
  );
}
