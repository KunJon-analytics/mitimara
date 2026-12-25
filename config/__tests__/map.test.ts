import { describe, expect, it } from "vitest";

import {
  DEFAULT_MAP_STYLE_URL,
  DEFAULT_MAP_ZOOM,
  MAP_OVERLAY_COLORS,
  OPENFREEMAP_STYLE_URLS,
  THEME_MAP_STYLE_URLS,
  getMapOverlayColors,
  getMapStyleUrl,
  getPointsBounds,
  getPolygonBounds,
  getTreesInitialView,
  resolveMapTheme,
  resolveMapWorkerUrl,
} from "@/config/map";

describe("OpenFreeMap style configuration", () => {
  it("freezes style and overlay config objects", () => {
    expect(Object.isFrozen(OPENFREEMAP_STYLE_URLS)).toBe(true);
    expect(Object.isFrozen(THEME_MAP_STYLE_URLS)).toBe(true);
    expect(Object.isFrozen(MAP_OVERLAY_COLORS)).toBe(true);
    expect(Object.isFrozen(MAP_OVERLAY_COLORS.light)).toBe(true);
    expect(Object.isFrozen(MAP_OVERLAY_COLORS.dark)).toBe(true);
  });

  it("uses liberty as the default map style URL and zoom 14", () => {
    expect(DEFAULT_MAP_STYLE_URL).toBe(OPENFREEMAP_STYLE_URLS.liberty);
    expect(DEFAULT_MAP_ZOOM).toBe(14);
  });

  it.each(Object.entries(OPENFREEMAP_STYLE_URLS))(
    "%s uses an HTTPS OpenFreeMap style URL with no query parameters",
    (_name, urlString) => {
      const url = new URL(urlString);
      expect(url.protocol).toBe("https:");
      expect(url.host).toBe("tiles.openfreemap.org");
      expect(url.pathname.startsWith("/styles/")).toBe(true);
      expect(url.search).toBe("");
    },
  );
});

describe("theme-aware map helpers", () => {
  it.each([
    ["dark", "dark"],
    ["light", "light"],
    ["system", "light"],
    [undefined, "light"],
    [null, "light"],
  ] as const)("resolveMapTheme(%s) returns %s", (input, expected) => {
    expect(resolveMapTheme(input)).toBe(expected);
  });

  it("returns liberty for light and dark for dark themes", () => {
    expect(getMapStyleUrl("light")).toBe(OPENFREEMAP_STYLE_URLS.liberty);
    expect(getMapStyleUrl("dark")).toBe(OPENFREEMAP_STYLE_URLS.dark);
    expect(getMapStyleUrl(undefined)).toBe(OPENFREEMAP_STYLE_URLS.liberty);
  });

  it("lets an explicit styleOverride win over theme", () => {
    expect(getMapStyleUrl("dark", "positron")).toBe(
      OPENFREEMAP_STYLE_URLS.positron,
    );
    expect(getMapStyleUrl("light", "fiord")).toBe(OPENFREEMAP_STYLE_URLS.fiord);
  });

  it("returns theme-specific overlay colors", () => {
    expect(getMapOverlayColors("light")).toBe(MAP_OVERLAY_COLORS.light);
    expect(getMapOverlayColors("dark")).toBe(MAP_OVERLAY_COLORS.dark);
    expect(getMapOverlayColors("system")).toBe(MAP_OVERLAY_COLORS.light);
  });
});

describe("getTreesInitialView", () => {
  it("focuses the first tree when trees exist", () => {
    expect(
      getTreesInitialView({
        trees: [
          { latitude: -1.29, longitude: 36.82 },
          { latitude: 10, longitude: 20 },
        ],
        userLocation: { latitude: 5, longitude: 6 },
      }),
    ).toEqual({ latitude: -1.29, longitude: 36.82, zoom: 12 });
  });

  it("focuses the user location when no trees exist", () => {
    expect(
      getTreesInitialView({
        trees: [],
        userLocation: { latitude: 5, longitude: 6 },
      }),
    ).toEqual({ latitude: 5, longitude: 6, zoom: 10 });
  });

  it("falls back to world view when neither trees nor user location exist", () => {
    expect(getTreesInitialView({ trees: [] })).toEqual({
      latitude: 0,
      longitude: 0,
      zoom: 2,
    });
  });
});

describe("getPolygonBounds", () => {
  it("returns [[minLng, minLat], [maxLng, maxLat]] for a valid ring", () => {
    expect(
      getPolygonBounds([
        [36.8, -1.3],
        [36.9, -1.3],
        [36.9, -1.2],
        [36.8, -1.2],
        [36.8, -1.3],
      ]),
    ).toEqual([
      [36.8, -1.3],
      [36.9, -1.2],
    ]);
  });

  it("returns null for empty, degenerate, or non-finite rings", () => {
    expect(getPolygonBounds([])).toBeNull();
    expect(
      getPolygonBounds([
        [10, 20],
        [10, 20],
      ]),
    ).toBeNull();
    expect(
      getPolygonBounds([
        [Number.NaN, 1],
        [Number.POSITIVE_INFINITY, 2],
        [3, Number.NaN],
      ]),
    ).toBeNull();
  });
});

describe("getPointsBounds", () => {
  it("returns bounds for distinct finite points", () => {
    expect(
      getPointsBounds([
        { latitude: -1.3, longitude: 36.8 },
        { latitude: -1.2, longitude: 36.9 },
      ]),
    ).toEqual([
      [36.8, -1.3],
      [36.9, -1.2],
    ]);
  });

  it("returns null for single or coincident points", () => {
    expect(getPointsBounds([{ latitude: -1.3, longitude: 36.8 }])).toBeNull();
    expect(
      getPointsBounds([
        { latitude: -1.3, longitude: 36.8 },
        { latitude: -1.3, longitude: 36.8 },
      ]),
    ).toBeNull();
  });
});

describe("resolveMapWorkerUrl", () => {
  it("resolves a root-relative worker path against an HTTP(S) origin", () => {
    expect(
      resolveMapWorkerUrl(
        "/_next/static/media/maplibre-gl-worker.abc.mjs",
        "https://tnet.mitimara.com",
      ),
    ).toBe(
      "https://tnet.mitimara.com/_next/static/media/maplibre-gl-worker.abc.mjs",
    );
  });

  it("preserves an already-absolute HTTP(S) worker URL unchanged", () => {
    const absoluteUrl =
      "https://cdn.example.com/maplibre/maplibre-gl-worker.mjs";
    expect(resolveMapWorkerUrl(absoluteUrl, "https://tnet.mitimara.com")).toBe(
      absoluteUrl,
    );
  });

  it.each([undefined, null, "null"])(
    "returns the relative path as-is when origin is %s",
    (origin) => {
      const path = "/_next/static/media/maplibre-gl-worker.abc.mjs";
      expect(resolveMapWorkerUrl(path, origin)).toBe(path);
    },
  );
});
