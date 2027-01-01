export const OPENFREEMAP_STYLE_URLS = Object.freeze({
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  bright: "https://tiles.openfreemap.org/styles/bright",
  positron: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
  fiord: "https://tiles.openfreemap.org/styles/fiord",
} as const);

export type OpenFreeMapStyle = keyof typeof OPENFREEMAP_STYLE_URLS;

export const DEFAULT_MAP_STYLE_URL = OPENFREEMAP_STYLE_URLS.liberty;

export type MapTheme = "light" | "dark";

export type MapCoordinate = {
  latitude: number;
  longitude: number;
};

export type MapBounds = [[number, number], [number, number]];

export const THEME_MAP_STYLE_URLS = Object.freeze({
  light: OPENFREEMAP_STYLE_URLS.liberty,
  dark: OPENFREEMAP_STYLE_URLS.dark,
} as const);

export const MAP_OVERLAY_COLORS = Object.freeze({
  light: Object.freeze({
    radiusFill: "#174B36",
    radiusFillOpacity: 0.18,
    radiusLine: "#174B36",
    hexSelectedFill: "#174B36",
    hexSelectedFillOpacity: 0.32,
    hexSelectedLine: "#174B36",
    hexUnselectedFill: "#535C54",
    hexUnselectedFillOpacity: 0.08,
    hexUnselectedLine: "#535C54",
  }),
  dark: Object.freeze({
    radiusFill: "#52D18A",
    radiusFillOpacity: 0.2,
    radiusLine: "#52D18A",
    hexSelectedFill: "#52D18A",
    hexSelectedFillOpacity: 0.3,
    hexSelectedLine: "#52D18A",
    hexUnselectedFill: "#9DA69E",
    hexUnselectedFillOpacity: 0.1,
    hexUnselectedLine: "#9DA69E",
  }),
} as const);

export const DEFAULT_MAP_ZOOM = 14;

export const LIVING_GRID_CELL_COLORS = Object.freeze({
  light: Object.freeze({
    uncovered: "#E6E1D3",
    needs_check: "#E19509",
    active: "#1A6070",
    growing: "#1B6B49",
    mature: "#174B36",
    sponsored: "#9A5B13",
    sponsoredOutline: "#9A5B13",
    selectedOutline: "#174B36",
  }),
  dark: Object.freeze({
    uncovered: "#27302B",
    needs_check: "#F2B84B",
    active: "#5CC3D6",
    growing: "#52D18A",
    mature: "#2E9B6B",
    sponsored: "#F2B84B",
    sponsoredOutline: "#F2B84B",
    selectedOutline: "#52D18A",
  }),
} as const);

export function resolveMapTheme(resolvedTheme?: string | null): MapTheme {
  return resolvedTheme === "dark" ? "dark" : "light";
}

export function getLivingGridCellColors(theme?: string | null) {
  return LIVING_GRID_CELL_COLORS[resolveMapTheme(theme)];
}

export function getMapStyleUrl(
  theme?: string | null,
  styleOverride?: OpenFreeMapStyle,
): string {
  if (styleOverride) {
    return OPENFREEMAP_STYLE_URLS[styleOverride];
  }
  return THEME_MAP_STYLE_URLS[resolveMapTheme(theme)];
}

export function getMapOverlayColors(theme?: string | null) {
  return MAP_OVERLAY_COLORS[resolveMapTheme(theme)];
}

export function getTreesInitialView({
  trees,
  userLocation,
}: {
  trees: readonly MapCoordinate[];
  userLocation?: MapCoordinate;
}): { latitude: number; longitude: number; zoom: number } {
  if (trees.length > 0) {
    return {
      latitude: trees[0].latitude,
      longitude: trees[0].longitude,
      zoom: 12,
    };
  }

  if (userLocation) {
    return {
      latitude: userLocation.latitude,
      longitude: userLocation.longitude,
      zoom: 10,
    };
  }

  return {
    latitude: 0,
    longitude: 0,
    zoom: 2,
  };
}

export function getPolygonBounds(
  ring: readonly (readonly number[])[],
): MapBounds | null {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let validCount = 0;

  for (const point of ring) {
    if (point.length < 2) continue;
    const [lng, lat] = point;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
    validCount++;
  }

  if (validCount < 2 || (minLng === maxLng && minLat === maxLat)) {
    return null;
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function getPointsBounds(
  points: readonly MapCoordinate[],
): MapBounds | null {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let validCount = 0;

  for (const point of points) {
    const { longitude: lng, latitude: lat } = point;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
    validCount++;
  }

  if (
    validCount < 2 ||
    (Math.abs(maxLng - minLng) < 1e-5 && Math.abs(maxLat - minLat) < 1e-5)
  ) {
    return null;
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function resolveMapWorkerUrl(
  workerPath: string,
  origin?: string | null,
): string {
  if (/^https?:\/\//.test(workerPath)) {
    return workerPath;
  }
  if (origin && /^https?:\/\//.test(origin)) {
    return new URL(workerPath, origin).href;
  }
  return workerPath;
}
