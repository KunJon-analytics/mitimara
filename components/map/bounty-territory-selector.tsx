"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { RotateCcw } from "lucide-react";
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
};

export function BountyTerritorySelector({
  center,
  selectedCells,
  onSelectionChange,
  className,
}: BountyTerritorySelectorProps) {
  const mapRef = useRef<MapRef>(null);
  const seededCenterRef = useRef<string | null>(null);
  const { overlayColors } = useMapTheme();

  const centerLat = center.lat;
  const centerLng = center.lng;

  const centerCell = useMemo(
    () => getZoneGridCells(centerLat, centerLng, 0)[0],
    [centerLat, centerLng],
  );

  const gridCells = useMemo(
    () => getZoneGridCells(centerLat, centerLng, GRID_RING_K),
    [centerLat, centerLng],
  );

  const selectedSet = useMemo(() => new Set(selectedCells), [selectedCells]);

  const featureCollection = useMemo(
    () => cellsToSelectableFeatureCollection(gridCells, selectedSet),
    [gridCells, selectedSet],
  );

  const totalAreaKm2 = useMemo(
    () => getCellsTotalAreaKm2(selectedCells),
    [selectedCells],
  );

  const commitCells = useCallback(
    (cells: readonly string[]) => {
      const uniqueCells = Array.from(new Set(cells)).sort();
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
      const cappedCells = uniqueCells.slice(0, MAX_BOUNTY_H3_CELLS);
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
    [centerLat, centerLng, onSelectionChange],
  );

  useEffect(() => {
    const centerKey = `${centerLat},${centerLng}`;
    if (
      selectedCells.length === 0 &&
      centerCell &&
      seededCenterRef.current !== centerKey
    ) {
      seededCenterRef.current = centerKey;
      commitCells([centerCell]);
    }
  }, [
    centerCell,
    centerLat,
    centerLng,
    commitCells,
    selectedCells.length,
  ]);

  const toggleCell = useCallback(
    (h3Index: string) => {
      const next = new Set(selectedCells);
      if (next.has(h3Index)) {
        next.delete(h3Index);
      } else {
        if (next.size >= MAX_BOUNTY_H3_CELLS) {
          return;
        }
        next.add(h3Index);
      }
      commitCells(Array.from(next));
    },
    [commitCells, selectedCells],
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

  const selectedCount = selectedCells.length;
  const countLabel = `${selectedCount} ${selectedCount === 1 ? "hex" : "hexes"}`;
  const areaLabel = `${totalAreaKm2.toFixed(2)} km²`;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="relative h-72 w-full overflow-hidden rounded-sm border border-border sm:h-80">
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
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
          onClick={() => centerCell && commitCells([centerCell])}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Reset to my zone
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Tap hexes around your current location to build this Local Bounty
        territory, up to {MAX_BOUNTY_H3_CELLS} hexes. The exact hex area is{" "}
        <span className="tabular-nums text-foreground">{areaLabel}</span>.
      </p>
    </div>
  );
}
