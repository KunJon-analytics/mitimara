"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getResolution, isValidCell } from "h3-js";
import { Check, ChevronDown, RotateCcw } from "lucide-react";
import {
  Layer,
  Source,
  type FillLayerSpecification,
  type LineLayerSpecification,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";

import { Button } from "@/components/ui/button";
import { DEFAULT_MAP_ZOOM } from "@/config/map";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import {
  MAX_BOUNTY_H3_CELLS,
  cellsToGeoJsonBoundary,
  cellsToSelectableFeatureCollection,
  computeGeoJsonBoundsSummary,
  formatH3ZoneCode,
  getCellsTotalAreaKm2,
  getZoneGridCells,
} from "@/lib/geo/h3";
import { cn } from "@/lib/utils";

import { BaseMap } from "./base-map";
import { TreeMarker } from "./map-pin";
import { useMapTheme } from "./use-map-theme";

const FILL_LAYER_ID = "bounty-hex-fill";
const LINE_LAYER_ID = "bounty-hex-line";
const GRID_RING_K = 3;

export type BountyTerritorySelection = {
  selectedH3Cells: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
};

type BountyTerritorySelectorProps = {
  center: { lat: number; lng: number };
  selectedCells: string[];
  onSelectionChange: (selection: BountyTerritorySelection) => void;
  className?: string;
  autoSeed?: boolean;
};

export function BountyTerritorySelector({
  center,
  selectedCells,
  onSelectionChange,
  className,
  autoSeed = true,
}: BountyTerritorySelectorProps) {
  const mapRef = useRef<MapRef>(null);
  const seededCenterRef = useRef<string | null>(null);
  const [capAnnouncement, setCapAnnouncement] = useState("");
  const [isMapReady, setIsMapReady] = useState(false);
  const { overlayColors } = useMapTheme();

  const centerLat = center.lat;
  const centerLng = center.lng;
  const lastCenteredRef = useRef({ lat: centerLat, lng: centerLng });

  useEffect(() => {
    if (!isMapReady) return;
    const map = mapRef.current?.getMap();
    if (!map) return;

    const container = map.getContainer();
    if (typeof ResizeObserver !== "undefined" && container) {
      const observer = new ResizeObserver(() => {
        map.resize();
      });
      observer.observe(container);
      return () => observer.disconnect();
    }
  }, [isMapReady]);

  useEffect(() => {
    if (!isMapReady) return;
    if (
      lastCenteredRef.current.lat === centerLat &&
      lastCenteredRef.current.lng === centerLng
    ) {
      return;
    }
    const map = mapRef.current?.getMap();
    if (!map) return;
    lastCenteredRef.current = { lat: centerLat, lng: centerLng };
    map.jumpTo({
      center: [centerLng, centerLat],
      zoom: Math.max(map.getZoom(), DEFAULT_MAP_ZOOM - 1),
    });
  }, [centerLat, centerLng, isMapReady]);

  const centerCell = useMemo(
    () => getZoneGridCells(centerLat, centerLng, 0)[0],
    [centerLat, centerLng],
  );

  const gridCells = useMemo(
    () => getZoneGridCells(centerLat, centerLng, GRID_RING_K),
    [centerLat, centerLng],
  );

  const maxCells = MAX_BOUNTY_H3_CELLS;

  const validSelectedCells = useMemo(
    () =>
      selectedCells.filter((cell) => {
        if (typeof cell !== "string" || !isValidCell(cell)) return false;
        return getResolution(cell) === 8;
      }),
    [selectedCells],
  );

  const selectedSet = useMemo(
    () => new Set(validSelectedCells),
    [validSelectedCells],
  );

  const featureCells = useMemo(() => {
    const cells = new Set(gridCells);
    for (const cell of validSelectedCells) {
      if (cell.length > 0) {
        cells.add(cell);
      }
    }
    return Array.from(cells);
  }, [gridCells, validSelectedCells]);

  const featureCollection = useMemo(() => {
    const validCells = featureCells.filter((cell) => {
      try {
        return getResolution(cell) === 8;
      } catch {
        return false;
      }
    });
    return cellsToSelectableFeatureCollection(validCells, selectedSet);
  }, [featureCells, selectedSet]);

  const totalAreaKm2 = useMemo(
    () => getCellsTotalAreaKm2(validSelectedCells),
    [validSelectedCells],
  );

  const commitCells = useCallback(
    (cells: readonly string[]) => {
      const validCells = cells.filter((cell) => {
        if (typeof cell !== "string" || !isValidCell(cell)) return false;
        return getResolution(cell) === 8;
      });
      const uniqueCells = Array.from(new Set(validCells)).sort();
      if (uniqueCells.length === 0) {
        onSelectionChange({
          selectedH3Cells: [],
          boundaryGeoJson: null,
          centerLatitude: centerLat,
          centerLongitude: centerLng,
          radius: 0.1,
        });
        return;
      }
      const cappedCells = uniqueCells.slice(0, maxCells);
      const boundaryGeoJson = cellsToGeoJsonBoundary(cappedCells);
      const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
      onSelectionChange({
        selectedH3Cells: cappedCells,
        boundaryGeoJson,
        centerLatitude: bounds.centerLatitude,
        centerLongitude: bounds.centerLongitude,
        radius: bounds.radiusKm,
      });
    },
    [centerLat, centerLng, maxCells, onSelectionChange],
  );

  useEffect(() => {
    const centerKey = `${centerLat},${centerLng}`;
    if (
      autoSeed &&
      validSelectedCells.length === 0 &&
      centerCell &&
      seededCenterRef.current !== centerKey
    ) {
      seededCenterRef.current = centerKey;
      commitCells([centerCell]);
    }
  }, [
    autoSeed,
    centerCell,
    centerLat,
    centerLng,
    commitCells,
    validSelectedCells.length,
  ]);

  const toggleCell = useCallback(
    (h3Index: string) => {
      if (!isValidCell(h3Index) || getResolution(h3Index) !== 8) {
        return;
      }
      const next = new Set(validSelectedCells);
      if (next.has(h3Index)) {
        next.delete(h3Index);
        setCapAnnouncement("");
      } else {
        if (next.size >= maxCells) {
          setCapAnnouncement(`Maximum ${maxCells} hexes selected`);
          return;
        }
        next.add(h3Index);
        setCapAnnouncement("");
      }
      commitCells(Array.from(next));
    },
    [commitCells, maxCells, validSelectedCells],
  );

  const handleMapClick = useCallback(
    (event: MapLayerMouseEvent) => {
      const h3Index = event.features?.[0]?.properties?.h3Index;
      if (typeof h3Index === "string") {
        toggleCell(h3Index);
      }
    },
    [toggleCell],
  );

  const handleMouseMove = useCallback((event: MapLayerMouseEvent) => {
    const canvas = mapRef.current?.getMap().getCanvas();
    if (!canvas) return;
    canvas.style.cursor =
      event.features && event.features.length > 0 ? "pointer" : "";
  }, []);

  const fillPaint = useMemo(
    () =>
      ({
        "fill-color": [
          "case",
          ["boolean", ["get", "selected"], false],
          overlayColors.hexSelectedFill,
          overlayColors.hexUnselectedFill,
        ],
        "fill-opacity": [
          "case",
          ["boolean", ["get", "selected"], false],
          overlayColors.hexSelectedFillOpacity,
          overlayColors.hexUnselectedFillOpacity,
        ],
      }) as FillLayerSpecification["paint"],
    [
      overlayColors.hexSelectedFill,
      overlayColors.hexSelectedFillOpacity,
      overlayColors.hexUnselectedFill,
      overlayColors.hexUnselectedFillOpacity,
    ],
  );

  const linePaint = useMemo(
    () =>
      ({
        "line-color": [
          "case",
          ["boolean", ["get", "selected"], false],
          overlayColors.hexSelectedLine,
          overlayColors.hexUnselectedLine,
        ],
        "line-width": [
          "case",
          ["boolean", ["get", "selected"], false],
          1.75,
          0.75,
        ],
        "line-opacity": [
          "case",
          ["boolean", ["get", "selected"], false],
          0.9,
          0.45,
        ],
      }) as LineLayerSpecification["paint"],
    [overlayColors.hexSelectedLine, overlayColors.hexUnselectedLine],
  );

  const selectedCount = validSelectedCells.length;
  const countLabel = `${selectedCount} ${selectedCount === 1 ? "hex" : "hexes"}`;
  const areaLabel = `${totalAreaKm2.toFixed(2)} km²`;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div
        role="region"
        aria-label="Interactive H3 territory map"
        aria-describedby="bounty-territory-help"
        className="relative h-72 w-full overflow-hidden rounded-xl border border-border sm:h-80"
      >
        <BaseMap
          ref={mapRef}
          initialViewState={{
            longitude: centerLng,
            latitude: centerLat,
            zoom: DEFAULT_MAP_ZOOM - 1,
          }}
          interactiveLayerIds={[FILL_LAYER_ID]}
          onClick={handleMapClick}
          onMouseMove={handleMouseMove}
          onLoad={() => setIsMapReady(true)}
        >
          <Source
            id="bounty-territory-grid"
            type="geojson"
            data={featureCollection}
          >
            <Layer id={FILL_LAYER_ID} type="fill" paint={fillPaint} />
            <Layer id={LINE_LAYER_ID} type="line" paint={linePaint} />
          </Source>
          <TreeMarker
            tree={{ latitude: centerLat, longitude: centerLng }}
            label="Your GPS location"
          />
        </BaseMap>
      </div>
      <details className="group rounded-lg border border-border bg-card px-3 py-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
          <span>Select hexes by keyboard</span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <ul className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-3">
          {gridCells.map((h3Index) => {
            const isSelected = selectedSet.has(h3Index);
            const code = formatH3ZoneCode(h3Index);
            return (
              <li key={h3Index}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={
                    h3Index === centerCell
                      ? `${code} (your location)`
                      : code
                  }
                  onClick={() => toggleCell(h3Index)}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-2.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent",
                  )}
                >
                  <span className="font-mono tabular-nums">{code}</span>
                  {isSelected ? (
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="status"
          aria-live="polite"
          className="text-xs tabular-nums text-muted-foreground"
        >
          {countLabel} · {areaLabel}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 shrink-0 gap-1.5"
          onClick={() => {
            if (centerCell) {
              setCapAnnouncement("");
              commitCells([centerCell]);
            }
          }}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Reset to my zone
        </Button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {capAnnouncement}
      </p>
      <p
        id="bounty-territory-help"
        className="text-xs leading-relaxed text-muted-foreground"
      >
        Tap hexes around your current location to build this Local Bounty
        territory, up to{" "}
        <span className="tabular-nums">{maxCells}</span> hexes. The exact hex
        area is{" "}
        <span className="tabular-nums text-foreground">{areaLabel}</span>.
      </p>
    </div>
  );
}
