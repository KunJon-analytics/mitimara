"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Hexagon, Loader2, ZoomIn } from "lucide-react";
import { cellToLatLng } from "h3-js";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdoptHexPanel } from "@/components/adoptions/adopt-hex-sheet";
import { StatusBadge } from "@/components/app/operate-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { TreeStatus } from "@/generated/prisma/enums";
import { formatDate, formatPi } from "@/lib/app/format";
import { getTreeStageMeta, type StatusTone } from "@/lib/app/status-mappers";
import { formatH3ZoneCode } from "@/lib/geo/h3";
import {
  resolveAdoptableRes8Hex,
  type LivingGridCellItem,
  type LivingGridCellState,
  type LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { H3StatsResolution } from "@/lib/geo/stats";
import type { HexPublicAdoptionSummary } from "@/lib/queries/adoptions";
import type { LivingGridCellDetail } from "@/lib/queries/geo/living-grid";
import type { TreeDetailHrefBase } from "./tree-popup";

type LivingGridCellDetailResponse = LivingGridCellDetail & {
  hexAdoptionSummary?: HexPublicAdoptionSummary | null;
};

const RESOLUTION_LABELS: Record<H3StatsResolution, string> = {
  6: "Region",
  7: "City",
  8: "Neighborhood",
  9: "Privacy Zone",
};

type StateMeta = { label: string; tone: StatusTone };

const STATE_META: Record<LivingGridCellState, StateMeta> = {
  uncovered: { label: "Uncovered", tone: "neutral" },
  needs_check: { label: "Needs Check", tone: "warning" },
  active: { label: "Active", tone: "info" },
  growing: { label: "Growing", tone: "success" },
  mature: { label: "Mature", tone: "success" },
  sponsored: { label: "Sponsored", tone: "warning" },
};

function getPlantHereHref(
  detail: LivingGridCellDetail,
  fallbackIndex?: string,
): string {
  if (detail.activeBounties.length === 1) {
    return `/app/local-bounty/${detail.activeBounties[0]!.id}/hunt`;
  }

  const params = new URLSearchParams();
  const index = detail.h3Index || fallbackIndex;
  if (index) {
    try {
      const [lat, lng] = cellToLatLng(index);
      params.set("lat", lat.toFixed(6));
      params.set("lng", lng.toFixed(6));
    } catch {
      // Omit coordinates when the cell index cannot be converted.
    }
  }
  if (detail.activeBounties.length > 0) {
    params.set("bountyId", detail.activeBounties[0]!.id);
  }
  const query = params.toString();
  return query ? `/app/plant-tree?${query}` : "/app/plant-tree";
}

type LivingGridCellSheetProps = {
  cell: (Pick<LivingGridCellItem, "h3Index" | "resolution"> & {
    zoneCode?: string;
    state?: LivingGridCellState;
  }) | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timeRange?: LivingGridTimeRange;
  treeDetailHrefBase?: TreeDetailHrefBase;
  onZoomToAdopt?: (h3Index: string) => void;
};

type CellDetailTarget = {
  h3Index: string;
  resolution: H3StatsResolution;
};

export function LivingGridCellSheet({
  cell,
  open,
  onOpenChange,
  timeRange = "all",
  treeDetailHrefBase = "/trees",
  onZoomToAdopt,
}: LivingGridCellSheetProps) {
  const [detail, setDetail] = useState<LivingGridCellDetailResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorCellH3, setErrorCellH3] = useState<string | null>(null);
  const [sheetView, setSheetView] = useState<"details" | "adopt">("details");
  const [isAdoptionSettling, setIsAdoptionSettling] = useState(false);
  const isSettlingRef = useRef(false);
  const [res8HexSummary, setRes8HexSummary] = useState<{
    h3Index: string;
    summary: HexPublicAdoptionSummary | null;
  } | null>(null);
  const [isLoadingRes8HexSummary, setIsLoadingRes8HexSummary] = useState(false);
  const [parentSummaryReloadNonce, setParentSummaryReloadNonce] = useState(0);

  const handleAdoptionSettlingChange = useCallback((value: boolean) => {
    isSettlingRef.current = value;
    setIsAdoptionSettling(value);
  }, []);

  const fetchDetailForCell = useCallback(
    (
      targetCell: CellDetailTarget,
      options?: { signal?: AbortSignal; refresh?: boolean },
    ) => {
      const query = new URLSearchParams({
        cell: targetCell.h3Index,
        resolution: String(targetCell.resolution),
        timeRange,
      });
      if (options?.refresh) {
        query.set("refresh", String(Date.now()));
      }
      return fetch(`/api/trees/grid?${query.toString()}`, {
        signal: options?.signal,
      }).then(async (response) => {
        if (!response.ok) {
          throw new Error(
            `Living Grid detail request failed: ${response.status}`,
          );
        }
        return (await response.json()) as LivingGridCellDetailResponse;
      });
    },
    [timeRange],
  );

  const cellH3Index = cell?.h3Index ?? null;
  const cellResolution = cell?.resolution ?? null;
  const hasError = Boolean(cellH3Index) && errorCellH3 === cellH3Index;
  const adoptableRes8 = cell
    ? resolveAdoptableRes8Hex(cell.h3Index)
    : null;

  useEffect(() => {
    if (!open || !cellH3Index || cellResolution === null) return;
    const controller = new AbortController();

    // Clear the previous cell's detail before loading the next cell so its
    // header badge and metrics never flash for the newly selected hex.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDetail(null);
    setIsLoading(true);
    setErrorCellH3(null);

    fetchDetailForCell(
      { h3Index: cellH3Index, resolution: cellResolution },
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.h3Index !== cellH3Index) return;
        setDetail(data);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setErrorCellH3(cellH3Index);
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [cellH3Index, cellResolution, fetchDetailForCell, open]);

  useEffect(() => {
    // Reset the inline adoption panel whenever the sheet closes or the
    // selected cell changes, unless a Pi settlement is still in flight.
    if (isSettlingRef.current) return;
    setSheetView("details");
  }, [cellH3Index, open]);

  useEffect(() => {
    if (!open || cellResolution !== 9 || !adoptableRes8) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingRes8HexSummary(true);
    fetchDetailForCell(
      { h3Index: adoptableRes8, resolution: 8 },
      {
        signal: controller.signal,
        refresh: parentSummaryReloadNonce > 0,
      },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.h3Index !== adoptableRes8) return;
        setRes8HexSummary({
          h3Index: adoptableRes8,
          summary: data.hexAdoptionSummary ?? null,
        });
        setIsLoadingRes8HexSummary(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setIsLoadingRes8HexSummary(false);
      });

    return () => controller.abort();
  }, [
    adoptableRes8,
    cellResolution,
    fetchDetailForCell,
    open,
    parentSummaryReloadNonce,
  ]);

  const refreshCellDetail = () => {
    if (!cell) return;
    const currentCell = cell;
    fetchDetailForCell(
      { h3Index: currentCell.h3Index, resolution: currentCell.resolution },
      { refresh: true },
    )
      .then((data) => {
        if (data.h3Index === currentCell.h3Index) {
          setDetail(data);
        }
      })
      .catch(() => {
        // Keep the current cell detail visible if the refresh fails.
      });
    if (currentCell.resolution === 9) {
      setParentSummaryReloadNonce((value) => value + 1);
    }
  };

  const activeDetail =
    detail && cell && detail.h3Index === cell.h3Index ? detail : null;
  const isLoadingForCell =
    isLoading ||
    (Boolean(cell) && activeDetail === null && !hasError);

  const resolvedState = activeDetail?.state ?? cell?.state ?? "uncovered";
  const stateMeta = STATE_META[resolvedState];
  const resolution = activeDetail?.resolution ?? cell?.resolution ?? 6;
  const zoneCode =
    activeDetail?.zoneCode ?? cell?.zoneCode ?? cell?.h3Index ?? "";
  const counts = activeDetail?.counts;
  const isHeaderStateLoading =
    isLoadingForCell && activeDetail === null && cell?.state === undefined;
  const isHeaderZoneLoading =
    isLoadingForCell && activeDetail === null && cell?.zoneCode === undefined;

  const adoptZoneLabel = adoptableRes8
    ? formatH3ZoneCode(adoptableRes8)
    : zoneCode;
  const view: "details" | "adopt" =
    cell && adoptableRes8 && sheetView === "adopt" ? "adopt" : "details";

  const detailHexSummary =
    activeDetail?.resolution === 8
      ? activeDetail.hexAdoptionSummary ?? null
      : null;
  const parentHexSummary =
    adoptableRes8 && res8HexSummary?.h3Index === adoptableRes8
      ? res8HexSummary.summary
      : null;
  const hexSummary = adoptableRes8
    ? detailHexSummary ?? parentHexSummary
    : null;
  const isHexSummaryLoading =
    resolution === 9 && !parentHexSummary && isLoadingRes8HexSummary;
  const metrics = counts
    ? [
        { label: "Total Trees", value: counts.totalTrees },
        { label: "Needs Check", value: counts.pendingVerification },
        { label: "Confirmed Plantings", value: counts.verifiedPlantings },
        { label: "90d Survived", value: counts.survived90Days },
        { label: "1yr Survived", value: counts.survived365Days },
        { label: "Active Participants", value: counts.activeParticipants },
        { label: "Active Bounties", value: counts.activeBounties },
        ...(counts.hexAdoptions > 0 && resolution <= 8
          ? [{ label: "Hex Adoptions", value: counts.hexAdoptions }]
          : []),
        ...(adoptableRes8 && hexSummary
          ? [
              {
                label: "Neighborhood Hex Guardians",
                value: hexSummary.activeCount,
              },
            ]
          : []),
      ]
    : [];

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && isSettlingRef.current) {
        return;
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full max-w-[calc(100vw-1rem)] flex-col gap-4 sm:max-w-md"
      >
        <SheetHeader className="gap-3 pr-10">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="font-serif text-2xl font-semibold tracking-tight">
              {RESOLUTION_LABELS[resolution]}
            </SheetTitle>
            {isHeaderStateLoading ? (
              <>
                <Skeleton
                  className="h-6 w-20 rounded-full"
                  aria-hidden="true"
                />
                <span className="sr-only">Loading cell status</span>
              </>
            ) : (
              <StatusBadge tone={stateMeta.tone}>
                {stateMeta.label}
              </StatusBadge>
            )}
          </div>
          <SheetDescription
            asChild
            className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <div>
              <span>H3 zone code</span>
              {isHeaderZoneLoading ? (
                <>
                  <Skeleton className="h-4 w-24" aria-hidden="true" />
                  <span className="sr-only">Loading H3 zone code</span>
                </>
              ) : (
                <span
                  className="font-mono text-xs tabular-nums text-foreground"
                  title={cell?.h3Index ?? zoneCode}
                >
                  {zoneCode}
                </span>
              )}
              <span className="tabular-nums">· Resolution {resolution}</span>
            </div>
          </SheetDescription>
        </SheetHeader>

        {view === "adopt" && adoptableRes8 ? (
          <div className="flex flex-col gap-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 self-start"
              disabled={isAdoptionSettling}
              onClick={() => {
                if (isSettlingRef.current) return;
                setSheetView("details");
              }}
            >
              {isAdoptionSettling ? (
                <Loader2
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ArrowLeft className="size-4" aria-hidden="true" />
              )}
              <span>
                {isAdoptionSettling
                  ? "Settlement in progress…"
                  : "Back to area details"}
              </span>
            </Button>
            <AdoptHexPanel
              h3Res8={adoptableRes8}
              zoneLabel={adoptZoneLabel}
              showIntro
              onAdopted={refreshCellDetail}
              onCancel={() => {
                if (isSettlingRef.current) return;
                setSheetView("details");
              }}
              onDone={() => {
                if (isSettlingRef.current) return;
                setSheetView("details");
              }}
              onSettlingChange={handleAdoptionSettlingChange}
            />
          </div>
        ) : (
          <>
            {cell && adoptableRes8 ? (
              <section
                aria-label="Adopt this neighborhood hex"
                className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
              >
                <h3 className="text-sm font-semibold text-foreground">
                  Adopt this neighborhood hex
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Guard {adoptZoneLabel} with a one-time Pi adoption and earn a
                  persistent Hex Guardian badge.
                </p>
                <Button
                  type="button"
                  variant="pi"
                  className="min-h-11 w-full"
                  onClick={() => setSheetView("adopt")}
                >
                  <Hexagon className="size-4" aria-hidden="true" />
                  <span>Adopt this neighborhood hex</span>
                </Button>
              </section>
            ) : cell && resolution <= 7 ? (
              <section
                aria-label="Adopt a neighborhood hex"
                className="flex flex-col gap-2 rounded-lg border border-dashed border-border bg-card p-4"
              >
                <h3 className="text-sm font-semibold text-foreground">
                  Adopt a neighborhood hex here
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Zoom in to neighborhood resolution to pick a hex and become
                  its Guardian.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  onClick={() => {
                    if (!cell) return;
                    onOpenChange(false);
                    onZoomToAdopt?.(cell.h3Index);
                  }}
                >
                  <ZoomIn className="size-4" aria-hidden="true" />
                  <span>Zoom in to adopt a neighborhood hex</span>
                </Button>
              </section>
            ) : null}

            {isLoadingForCell ? (
              <div
                role="status"
                aria-live="polite"
                aria-busy="true"
                className="flex min-h-40 items-center justify-center gap-2 border border-border bg-card text-sm text-muted-foreground"
              >
                <Loader2
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
                <span>Loading cell activity…</span>
              </div>
            ) : hasError ? (
              <div
                role="alert"
                className="border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                Could not load this cell. Try closing the panel and selecting
                it again.
              </div>
            ) : activeDetail ? (
              <div className="flex flex-col gap-5">
                <section
                  aria-label="Recorded cell activity"
                  className="flex flex-col gap-2"
                >
                  <h3 className="text-sm font-semibold text-foreground">
                    Recorded activity
                  </h3>
                  <dl className="grid grid-cols-2 gap-2">
                    {metrics.map((metric) => (
                      <div
                        key={metric.label}
                        className="flex flex-col gap-1 border border-border bg-card p-2.5"
                      >
                        <dt className="text-xs font-medium text-muted-foreground">
                          {metric.label}
                        </dt>
                        <dd className="font-sans text-lg font-semibold leading-none tabular-nums text-foreground">
                          {metric.value.toLocaleString("en-US")}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {"Cell shades reflect recorded MitiMara activity, not independent ecological certification."}
                  </p>
                </section>

                {activeDetail.counts.totalTrees === 0 ? (
                  <Empty className="border border-dashed border-border bg-card p-4">
                    <EmptyHeader>
                      <EmptyTitle as="h3" className="text-sm">
                        No Trees recorded in this cell yet
                      </EmptyTitle>
                      <EmptyDescription className="text-xs leading-relaxed">
                        A sparse cell means low MitiMara activity, not an
                        absence of trees on the ground. Plant here or check a
                        nearby Tree to start the record.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : null}

                {activeDetail.activeBounties.length > 0 ? (
                  <section
                    aria-label="Active Local Bounties"
                    className="flex flex-col gap-2"
                  >
                    <h3 className="text-sm font-semibold text-foreground">
                      Active Local Bounties
                    </h3>
                    <ul className="flex flex-col gap-2">
                      {activeDetail.activeBounties.map((bounty) => (
                        <li
                          key={bounty.id}
                          className="flex flex-col gap-2 border border-border bg-card p-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="min-w-0 text-sm font-semibold leading-snug text-foreground">
                              {bounty.title}
                            </p>
                            <span className="shrink-0 text-xs font-semibold tabular-nums text-pi">
                              {formatPi(bounty.totalBounty)} Pi
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {bounty.mode === "SURVIVAL_ESCROW"
                              ? "Survival escrow"
                              : "Quick planting"}{" "}
                            · Ends{" "}
                            <span>
                              {formatDate(bounty.endDate, { fallback: "—" })}
                            </span>
                          </p>
                          <Link
                            href={`/app/local-bounty/${bounty.id}`}
                            className="inline-flex items-center gap-1.5 self-start rounded-md text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          >
                            <span>View Local Bounty</span>
                            <ArrowRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <section
                  aria-label="Public Trees in this cell"
                  className="flex flex-col gap-2"
                >
                  <h3 className="text-sm font-semibold text-foreground">
                    Public Trees in this cell
                  </h3>
                  {activeDetail.trees.length > 0 ? (
                    <ul className="flex flex-col divide-y divide-border border border-border bg-card">
                      {activeDetail.trees.map((tree) => {
                        const stage = getTreeStageMeta(
                          tree.status as TreeStatus,
                          tree.isAuthentic,
                        );
                        const speciesName = tree.speciesName?.trim();
                        const shortId = tree.id.slice(-6);
                        return (
                          <li key={tree.id}>
                            <Link
                              href={`${treeDetailHrefBase}/${tree.id}`}
                              className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                            >
                              <span className="flex min-w-0 flex-col gap-1">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {speciesName ?? `Tree #${shortId}`}
                                </span>
                                <span className="truncate text-xs text-muted-foreground">
                                  @{tree.planter.username} ·{" "}
                                  <span className="font-mono tabular-nums">
                                    {tree.zoneCode}
                                  </span>
                                </span>
                              </span>
                              <StatusBadge tone={stage.tone} className="shrink-0">
                                {tree.verificationBadge ?? stage.shortLabel}
                              </StatusBadge>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="border border-dashed border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                      {activeDetail.counts.totalTrees > 0
                        ? "Recorded activity in this cell is currently awaiting public listing or review."
                        : "No public Trees listed in this cell yet."}
                    </p>
                  )}
                </section>

                {adoptableRes8 ? (
                  <section
                    aria-label="Neighborhood Hex Guardians"
                    className="flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <h3 className="text-sm font-semibold text-foreground">
                          Neighborhood Hex Guardians
                        </h3>
                        {resolution === 9 ? (
                          <p className="text-xs text-muted-foreground">
                            Parent neighborhood hex {adoptZoneLabel}
                          </p>
                        ) : null}
                      </div>
                      {hexSummary ? (
                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                          {hexSummary.activeCount} Guardians ·{" "}
                          {formatPi(hexSummary.totalBackedPi)} Pi backed
                        </span>
                      ) : isHexSummaryLoading ? (
                        <Skeleton
                          className="h-4 w-28"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>

                    {isHexSummaryLoading && !hexSummary ? (
                      <div
                        role="status"
                        aria-live="polite"
                        aria-busy="true"
                        className="flex flex-col gap-2 border border-border bg-card p-3"
                      >
                        <Skeleton className="h-4 w-2/3" aria-hidden="true" />
                        <Skeleton className="h-3 w-1/3" aria-hidden="true" />
                        <span className="sr-only">
                          Loading Hex Guardians…
                        </span>
                      </div>
                    ) : hexSummary && hexSummary.guardians.length > 0 ? (
                      <ul className="flex flex-col divide-y divide-border border border-border bg-card">
                        {hexSummary.guardians.map((guardian) => (
                          <li
                            key={guardian.id}
                            className="flex flex-col gap-1.5 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                                {guardian.displayName}
                                {guardian.isFirstGuardian ? (
                                  <Badge variant="pi">First Guardian</Badge>
                                ) : null}
                              </span>
                              <span className="text-xs font-semibold text-pi tabular-nums">
                                {formatPi(guardian.amountPi)} Pi
                              </span>
                            </div>
                            {guardian.dedication ? (
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                {guardian.dedication}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="border border-dashed border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                        No Hex Guardians yet. Adopt this neighborhood hex to
                        fund MitiMara&apos;s open Revenue Pots and claim a
                        persistent badge.
                      </p>
                    )}

                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Hex adoption funds 100% to MitiMara&apos;s open 70/5/5/20
                      Revenue Pots and awards a persistent Hex Pi Guardian
                      badge. Stewardship sponsorship does not confer legal
                      land or tree ownership.
                    </p>
                  </section>
                ) : null}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild size="sm" className="min-h-11 flex-1">
                    <Link href="/app/verify-tree">Verify nearby</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-11 flex-1"
                  >
                    <Link href={getPlantHereHref(activeDetail, cell?.h3Index)}>
                      Plant here
                    </Link>
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
