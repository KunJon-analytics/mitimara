import type { LayerProps } from "react-map-gl/maplibre";

import {
  getLivingGridCellColors,
  type MapTheme,
} from "@/config/map";

export const LIVING_GRID_SOURCE_ID = "living-grid-source";
export const LIVING_GRID_FILL_LAYER_ID = "living-grid-fill";
export const LIVING_GRID_LINE_LAYER_ID = "living-grid-line";
export const LIVING_GRID_SPONSORED_OUTLINE_LAYER_ID =
  "living-grid-sponsored-outline";
export const LIVING_GRID_HOVER_OUTLINE_LAYER_ID =
  "living-grid-hover-outline";
export const LIVING_GRID_SELECTED_OUTLINE_LAYER_ID =
  "living-grid-selected-outline";

type LivingGridColors = ReturnType<typeof getLivingGridCellColors>;

function stateColorExpression(colors: LivingGridColors) {
  return [
    "match",
    ["get", "state"],
    "uncovered",
    colors.uncovered,
    "needs_check",
    colors.needs_check,
    "active",
    colors.active,
    "growing",
    colors.growing,
    "mature",
    colors.mature,
    "sponsored",
    colors.sponsored,
    colors.uncovered,
  ];
}

export function createLivingGridFillLayer(
  theme: MapTheme = "light",
): LayerProps {
  const colors = getLivingGridCellColors(theme);
  return {
    id: LIVING_GRID_FILL_LAYER_ID,
    type: "fill",
    paint: {
      "fill-color": stateColorExpression(colors) as never,
      "fill-opacity": 0.58,
    },
  };
}

export function createLivingGridLineLayer(
  theme: MapTheme = "light",
): LayerProps {
  const colors = getLivingGridCellColors(theme);
  return {
    id: LIVING_GRID_LINE_LAYER_ID,
    type: "line",
    paint: {
      "line-color": stateColorExpression(colors) as never,
      "line-width": 1,
      "line-opacity": 0.9,
    },
  };
}

export function createLivingGridSponsoredOutlineLayer(
  theme: MapTheme = "light",
): LayerProps {
  const colors = getLivingGridCellColors(theme);
  return {
    id: LIVING_GRID_SPONSORED_OUTLINE_LAYER_ID,
    type: "line",
    filter: ["==", ["get", "state"], "sponsored"],
    paint: {
      "line-color": colors.sponsoredOutline,
      "line-width": 2,
      "line-dasharray": [2, 1.5],
    },
  };
}

export function createLivingGridHoverOutlineLayer(
  theme: MapTheme = "light",
  hoveredH3Index?: string | null,
): LayerProps {
  const colors = getLivingGridCellColors(theme);
  return {
    id: LIVING_GRID_HOVER_OUTLINE_LAYER_ID,
    type: "line",
    filter: ["==", ["get", "h3Index"], hoveredH3Index ?? ""],
    paint: {
      "line-color": colors.selectedOutline,
      "line-width": 1.75,
      "line-opacity": 0.85,
    },
  };
}

export function createLivingGridSelectedOutlineLayer(
  theme: MapTheme = "light",
  selectedH3Index?: string | null,
): LayerProps {
  const colors = getLivingGridCellColors(theme);
  return {
    id: LIVING_GRID_SELECTED_OUTLINE_LAYER_ID,
    type: "line",
    filter: ["==", ["get", "h3Index"], selectedH3Index ?? ""],
    paint: {
      "line-color": colors.selectedOutline,
      "line-width": 2.5,
      "line-opacity": 1,
    },
  };
}
