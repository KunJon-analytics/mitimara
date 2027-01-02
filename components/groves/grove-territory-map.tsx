import { DynamicMapWithRadius } from "@/components/map/dynamic-maps";
import {
  cellsToGeoJsonBoundary,
  computeGeoJsonBoundsSummary,
  resolvePublicGroveCenter,
} from "@/lib/geo/h3";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import { cn } from "@/lib/utils";

export type GroveTerritoryMapGrove = Readonly<{
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  h3Coverage: readonly string[];
  centerLatitude: number;
  centerLongitude: number;
  isPublicExactPin: boolean;
}>;

function resolveGroveBoundary(
  grove: GroveTerritoryMapGrove,
): BountyBoundaryGeoJson | null {
  if (grove.boundaryGeoJson) return grove.boundaryGeoJson;
  if (grove.h3Coverage.length === 0) return null;
  try {
    return cellsToGeoJsonBoundary([...grove.h3Coverage]);
  } catch {
    return null;
  }
}

export function GroveTerritoryMap({
  grove,
  className,
}: {
  grove: GroveTerritoryMapGrove;
  className?: string;
}) {
  const boundary = resolveGroveBoundary(grove);
  const bounds = boundary ? computeGeoJsonBoundsSummary(boundary) : null;
  const publicCenter = resolvePublicGroveCenter({
    centerLatitude: grove.centerLatitude,
    centerLongitude: grove.centerLongitude,
    h3Coverage: grove.h3Coverage,
    isPublicExactPin: grove.isPublicExactPin,
  });
  const mapCenter = {
    lat:
      bounds?.centerLatitude ??
      publicCenter?.latitude ??
      grove.centerLatitude,
    lng:
      bounds?.centerLongitude ??
      publicCenter?.longitude ??
      grove.centerLongitude,
  };
  const mapRadius = bounds?.radiusKm ?? 1;

  return (
    <div
      className={cn(
        "h-72 w-full overflow-hidden rounded-lg border border-border sm:h-80",
        className,
      )}
    >
      <DynamicMapWithRadius
        center={mapCenter}
        radius={mapRadius}
        boundaryGeoJson={boundary}
      />
    </div>
  );
}
