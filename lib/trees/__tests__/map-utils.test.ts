import { describe, expect, it } from "vitest";

import type { TreeData } from "@/lib/queries/types";
import {
  TREE_MARKER_COLORS,
  getPublicTreeBadge,
  matchesTreeSearchQuery,
  treeHexPolygonToGeoJson,
  treesToGeoJson,
} from "@/lib/trees/map-utils";

function makeTree(overrides: Partial<TreeData> = {}): TreeData {
  return {
    id: "tree-abcdef123456",
    latitude: -1.2921,
    longitude: 36.8219,
    h3Res9: "89589c984c7ffff",
    zoneCode: "H3-89589C984",
    isPublicExactPin: false,
    status: "ESTABLISHED",
    isAuthentic: true,
    createdAt: new Date("2026-01-02T00:00:00.000Z"),
    planter: { username: "alice" },
    verificationBadge: "Planted",
    speciesName: "Oak",
    thumbnailUrl: null,
    verificationCount: 0,
    localBounty: null,
    ...overrides,
  };
}

describe("matchesTreeSearchQuery", () => {
  const tree = makeTree({
    id: "tree-abcdef123456",
    planter: { username: "alice" },
    speciesName: "Oak",
    localBounty: { id: "b1", title: "Nairobi Green Belt" },
  });

  it("matches everything for empty or whitespace queries", () => {
    expect(matchesTreeSearchQuery(tree, "")).toBe(true);
    expect(matchesTreeSearchQuery(tree, "   ")).toBe(true);
    expect(matchesTreeSearchQuery(tree, null)).toBe(true);
    expect(matchesTreeSearchQuery(tree, undefined)).toBe(true);
  });

  it("matches species names case-insensitively", () => {
    expect(matchesTreeSearchQuery(tree, "oak")).toBe(true);
    expect(matchesTreeSearchQuery(tree, "OAK")).toBe(true);
  });

  it("matches usernames with or without a leading @", () => {
    expect(matchesTreeSearchQuery(tree, "@alice")).toBe(true);
    expect(matchesTreeSearchQuery(tree, "@ALICE")).toBe(true);
    expect(matchesTreeSearchQuery(tree, "alice")).toBe(true);
  });

  it("matches short and full tree ids, with or without a leading #", () => {
    expect(matchesTreeSearchQuery(tree, "#123456")).toBe(true);
    expect(matchesTreeSearchQuery(tree, "123456")).toBe(true);
    expect(matchesTreeSearchQuery(tree, tree.id)).toBe(true);
  });

  it("matches local bounty titles", () => {
    expect(matchesTreeSearchQuery(tree, "green belt")).toBe(true);
  });

  it("returns false when no field matches", () => {
    expect(matchesTreeSearchQuery(tree, "mango")).toBe(false);
    expect(
      matchesTreeSearchQuery(makeTree({ localBounty: null }), "green belt"),
    ).toBe(false);
  });
});

describe("getPublicTreeBadge", () => {
  it("marks warning and info stages as pending checks", () => {
    expect(getPublicTreeBadge(makeTree({ status: "PLANTED" }))).toEqual({
      label: "Needs a Check",
      kind: "pending",
      pending: true,
    });
    expect(getPublicTreeBadge(makeTree({ status: "VERIFYING" }))).toEqual({
      label: "Needs a Check",
      kind: "pending",
      pending: true,
    });
  });

  it("marks destructive stages as reported fake", () => {
    expect(getPublicTreeBadge(makeTree({ status: "FLAGGED" }))).toEqual({
      label: "Reported Fake",
      kind: "rejected",
      pending: false,
    });
    expect(
      getPublicTreeBadge(
        makeTree({ status: "MATURED", isAuthentic: false }),
      ),
    ).toEqual({
      label: "Reported Fake",
      kind: "rejected",
      pending: false,
    });
  });

  it("uses a custom verification badge for confirmed trees", () => {
    expect(
      getPublicTreeBadge(
        makeTree({
          status: "ESTABLISHED",
          isAuthentic: true,
          verificationBadge: "  Thriving  ",
        }),
      ),
    ).toEqual({
      label: "Thriving",
      kind: "verified",
      pending: false,
    });
  });

  it("falls back to Confirmed Real when the badge is Planted or blank", () => {
    expect(
      getPublicTreeBadge(
        makeTree({
          status: "ESTABLISHED",
          isAuthentic: true,
          verificationBadge: "Planted",
        }),
      ),
    ).toEqual({
      label: "Confirmed Real",
      kind: "verified",
      pending: false,
    });
    expect(
      getPublicTreeBadge(
        makeTree({
          status: "VERIFIED",
          isAuthentic: true,
          verificationBadge: null,
        }),
      ),
    ).toEqual({
      label: "Confirmed Real",
      kind: "verified",
      pending: false,
    });
  });

  it("uses the stage short label for neutral stages", () => {
    expect(
      getPublicTreeBadge(
        makeTree({
          status: "MATURED",
          isAuthentic: undefined as unknown as boolean,
          verificationBadge: null,
        }),
      ),
    ).toEqual({
      label: "Matured",
      kind: "neutral",
      pending: false,
    });
  });
});

describe("treesToGeoJson", () => {
  it("maps coordinates in [lng, lat] order with marker status and color", () => {
    const result = treesToGeoJson([
      makeTree({
        id: "t-verified",
        latitude: -1.25,
        longitude: 36.8,
        status: "ESTABLISHED",
        isAuthentic: true,
        isPublicExactPin: true,
      }),
      makeTree({
        id: "t-verifying",
        latitude: 10,
        longitude: 20,
        status: "VERIFYING",
        isAuthentic: false,
        isPublicExactPin: true,
      }),
      makeTree({
        id: "t-rejected",
        latitude: 30,
        longitude: 40,
        status: "MATURED",
        isAuthentic: false,
        isPublicExactPin: true,
      }),
    ]);

    expect(result.type).toBe("FeatureCollection");
    expect(result.features).toHaveLength(3);
    expect(result.features[0]).toMatchObject({
      type: "Feature",
      geometry: { type: "Point", coordinates: [36.8, -1.25] },
      properties: {
        id: "t-verified",
        markerStatus: "verified",
        color: TREE_MARKER_COLORS.verified,
        h3Res9: "89589c984c7ffff",
        zoneCode: "H3-89589C984",
        isPublicExactPin: true,
      },
    });
    expect(result.features[1]).toMatchObject({
      geometry: { type: "Point", coordinates: [20, 10] },
      properties: {
        markerStatus: "verifying",
        color: TREE_MARKER_COLORS.verifying,
      },
    });
    expect(result.features[2]).toMatchObject({
      geometry: { type: "Point", coordinates: [40, 30] },
      properties: {
        markerStatus: "rejected",
        color: TREE_MARKER_COLORS.rejected,
      },
    });
  });

  it("returns an empty FeatureCollection for empty input", () => {
    expect(treesToGeoJson([])).toEqual({
      type: "FeatureCollection",
      features: [],
    });
  });

  it("shields raw coordinates through the Res-9 centroid when isPublicExactPin is false", () => {
    const result = treesToGeoJson([
      makeTree({
        id: "t-private",
        latitude: 6.524379,
        longitude: 3.379206,
        h3Res9: "89589c984c7ffff",
        zoneCode: "H3-89589C984",
        isPublicExactPin: false,
      }),
    ]);

    expect(result.features).toHaveLength(1);
    const [lng, lat] = result.features[0]!.geometry.coordinates;
    expect(lng).not.toBe(3.379206);
    expect(lat).not.toBe(6.524379);
    expect(lat).toBeCloseTo(6.524725287774964, 9);
    expect(lng).toBeCloseTo(3.3796361463612112, 9);
    expect(result.features[0]!.properties).toMatchObject({
      id: "t-private",
      isPublicExactPin: false,
    });
  });

  it("marks public exact pins in feature properties", () => {
    const result = treesToGeoJson([
      makeTree({
        id: "t-exact",
        latitude: 6.524379,
        longitude: 3.379206,
        isPublicExactPin: true,
      }),
    ]);

    expect(result.features[0].properties).toMatchObject({
      id: "t-exact",
      isPublicExactPin: true,
      h3Res9: "89589c984c7ffff",
      zoneCode: "H3-89589C984",
    });
  });

  it("filters out trees with non-finite coordinates", () => {
    const result = treesToGeoJson([
      makeTree({ id: "valid", latitude: 1, longitude: 2 }),
      makeTree({ id: "nan-lat", latitude: Number.NaN, longitude: 2 }),
      makeTree({ id: "inf-lng", latitude: 1, longitude: Infinity }),
      makeTree({
        id: "neg-inf",
        latitude: -Infinity,
        longitude: 2,
      }),
    ]);

    expect(result.features.map((feature) => feature.properties.id)).toEqual([
      "valid",
    ]);
  });
});

describe("treeHexPolygonToGeoJson", () => {
  const ring: [number, number][] = [
    [3.379, 6.524],
    [3.381, 6.524],
    [3.382, 6.526],
    [3.38, 6.527],
    [3.379, 6.524],
  ];

  it("returns a valid GeoJSON FeatureCollection with one Polygon for fill and line layers", () => {
    const result = treeHexPolygonToGeoJson(ring);

    expect(result.type).toBe("FeatureCollection");
    expect(result.features).toHaveLength(1);
    expect(result.features[0]).toMatchObject({
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [ring],
      },
    });
  });

  it("closes an unclosed boundary ring", () => {
    const unclosed: [number, number][] = ring.slice(0, 4);
    const result = treeHexPolygonToGeoJson(unclosed);

    expect(result.features).toHaveLength(1);
    expect(result.features[0].geometry.coordinates[0]).toEqual(ring);
  });

  it("returns an empty FeatureCollection for degenerate rings", () => {
    expect(treeHexPolygonToGeoJson([])).toEqual({
      type: "FeatureCollection",
      features: [],
    });
    expect(treeHexPolygonToGeoJson([[3.379, 6.524], [3.381, 6.524]])).toEqual({
      type: "FeatureCollection",
      features: [],
    });
  });
});
