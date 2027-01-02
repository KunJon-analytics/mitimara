import { cellToLatLng, cellToParent, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  deriveLivingGridCellState,
  doesCellMatchStageFilter,
  getLivingGridResolutionForZoom,
  isRes8H3Index,
  livingGridCellsToGeoJson,
  resolveAdoptableRes8Hex,
  synthesizeViewportRes8Cells,
  type LivingGridCellItem,
  type LivingGridCellState,
} from "@/lib/geo/living-grid";
import {
  getCellBoundaryRingGeoJson,
  indexTreeLocation,
} from "@/lib/geo/h3";
import type { H3StatsCounts } from "@/lib/geo/stats";

const BASE = { latitude: 6.5244, longitude: 3.3792 };

function counts(overrides: Partial<H3StatsCounts> = {}): H3StatsCounts {
  return {
    totalTrees: 0,
    pendingVerification: 0,
    verifiedPlantings: 0,
    survived90Days: 0,
    survived365Days: 0,
    activeBounties: 0,
    activeParticipants: 0,
    hexAdoptions: 0,
    ...overrides,
  };
}

function makeCell(
  overrides: Partial<LivingGridCellItem> = {},
): LivingGridCellItem {
  const h3Index = overrides.h3Index ?? indexTreeLocation(BASE.latitude, BASE.longitude).h3Res8;
  return {
    h3Index,
    resolution: 8,
    zoneCode: "H3-88283082",
    state: "active",
    hasActiveBounty: false,
    totalTrees: 1,
    pendingVerification: 0,
    verifiedPlantings: 0,
    survived90Days: 0,
    survived365Days: 0,
    activeBounties: 0,
    activeParticipants: 1,
    updatedAt: "2027-01-01T12:00:00.000Z",
    ...overrides,
  };
}

describe("getLivingGridResolutionForZoom", () => {
  it.each([
    [-2, 6],
    [0, 6],
    [5.99, 6],
    [6, 7],
    [8.99, 7],
    [9, 8],
    [11.99, 8],
    [12, 9],
    [14, 9],
    [22, 9],
  ] as const)("maps zoom %s to resolution %s", (zoom, expected) => {
    expect(getLivingGridResolutionForZoom(zoom)).toBe(expected);
  });
});

describe("deriveLivingGridCellState", () => {
  const cases: Array<[string, Partial<H3StatsCounts>, LivingGridCellState]> = [
    ["uncovered when zero trees and zero bounties", {}, "uncovered"],
    [
      "sponsored when zero trees but active bounty",
      { activeBounties: 2 },
      "sponsored",
    ],
    [
      "needs_check when pending verification exists (wins over survival counts)",
      { totalTrees: 3, pendingVerification: 1, survived365Days: 1 },
      "needs_check",
    ],
    [
      "mature when 365-day survivors exist",
      { totalTrees: 3, survived90Days: 1, survived365Days: 1 },
      "mature",
    ],
    [
      "growing when 90-day survivors exist",
      { totalTrees: 2, survived90Days: 1 },
      "growing",
    ],
    [
      "growing when verified plantings exist",
      { totalTrees: 2, verifiedPlantings: 1 },
      "growing",
    ],
    [
      "active when trees exist without verification milestones",
      { totalTrees: 1 },
      "active",
    ],
  ];

  it.each(cases)("%s", (_label, input, expected) => {
    expect(deriveLivingGridCellState(counts(input))).toBe(expected);
  });
});

describe("doesCellMatchStageFilter", () => {
  it.each([
    ["all", counts({ totalTrees: 1 }), true],
    ["all", counts({ activeBounties: 1 }), true],
    ["all", counts({ activeParticipants: 2 }), false],
    ["needs_check", counts({ pendingVerification: 1 }), true],
    ["needs_check", counts({ totalTrees: 2 }), false],
    ["confirmed_planting", counts({ verifiedPlantings: 1 }), true],
    ["confirmed_planting", counts({ survived90Days: 1 }), false],
    ["survived_90d", counts({ survived90Days: 1 }), true],
    ["survived_90d", counts({ verifiedPlantings: 1 }), false],
    ["survived_365d", counts({ survived365Days: 1 }), true],
    ["survived_365d", counts({ survived90Days: 1 }), false],
  ] as const)("stage %s against %o returns %s", (stage, input, expected) => {
    expect(doesCellMatchStageFilter(input, stage)).toBe(expected);
  });
});

describe("livingGridCellsToGeoJson", () => {
  it("builds polygon features with all auditable stats properties", () => {
    const index = indexTreeLocation(BASE.latitude, BASE.longitude);
    const cell = makeCell({
      h3Index: index.h3Res8,
      resolution: 8,
      zoneCode: "H3-882830829",
      state: "growing",
      hasActiveBounty: true,
      totalTrees: 4,
      pendingVerification: 1,
      verifiedPlantings: 2,
      survived90Days: 1,
      survived365Days: 0,
      activeBounties: 1,
      activeParticipants: 3,
    });

    const collection = livingGridCellsToGeoJson([cell]);

    expect(collection.type).toBe("FeatureCollection");
    expect(collection.features).toHaveLength(1);
    const feature = collection.features[0];
    expect(feature.type).toBe("Feature");
    expect(feature.geometry.type).toBe("Polygon");
    expect(feature.geometry.coordinates[0]).toEqual(
      getCellBoundaryRingGeoJson(index.h3Res8),
    );
    expect(feature.properties).toEqual({
      h3Index: index.h3Res8,
      resolution: 8,
      zoneCode: "H3-882830829",
      state: "growing",
      hasActiveBounty: true,
      totalTrees: 4,
      pendingVerification: 1,
      verifiedPlantings: 2,
      survived90Days: 1,
      survived365Days: 0,
      activeBounties: 1,
      activeParticipants: 3,
    });
  });

  it("unwraps ring longitudes so antimeridian-crossing cells never draw world-spanning edges", () => {
    const eastCell = latLngToCell(0, 179.99, 7);
    const westCell = latLngToCell(0, -179.99, 7);
    const [eastLat, eastLng] = cellToLatLng(eastCell);
    const [westLat, westLng] = cellToLatLng(westCell);

    const collection = livingGridCellsToGeoJson([
      makeCell({ h3Index: eastCell, resolution: 7, zoneCode: "H3-EAST" }),
      makeCell({ h3Index: westCell, resolution: 7, zoneCode: "H3-WEST" }),
    ]);

    expect(collection.features).toHaveLength(2);
    expect(eastLng).toBeGreaterThan(179);
    expect(westLng).toBeLessThan(-179);
    expect(eastLat).toBeCloseTo(0, 1);
    expect(westLat).toBeCloseTo(0, 1);

    for (const index of [0, 1]) {
      const ring = collection.features[index].geometry.coordinates[0];
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      expect(ring[0][0]).toBe(ring[ring.length - 1][0]);
      expect(ring.length).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < ring.length; i += 1) {
        expect(Math.abs(ring[i][0] - ring[i - 1][0])).toBeLessThan(180);
      }
      for (const [, lat] of ring) {
        expect(lat).toBeGreaterThanOrEqual(-90);
        expect(lat).toBeLessThanOrEqual(90);
      }
    }
  });

  it("skips invalid or mismatched cells without throwing", () => {
    const index = indexTreeLocation(BASE.latitude, BASE.longitude);
    const collection = livingGridCellsToGeoJson([
      makeCell({ h3Index: "not-a-cell" }),
      makeCell({ h3Index: index.h3Res8, resolution: 6 }),
      makeCell({ h3Index: index.h3Res8, resolution: 8 }),
    ]);
    expect(collection.features).toHaveLength(1);
    expect(collection.features[0].properties.h3Index).toBe(index.h3Res8);
  });
});

describe("resolveAdoptableRes8Hex", () => {
  const indexes = indexTreeLocation(BASE.latitude, BASE.longitude);

  it("returns the same index for a Res-8 cell", () => {
    expect(resolveAdoptableRes8Hex(indexes.h3Res8)).toBe(indexes.h3Res8);
  });

  it("returns the Res-8 parent for a finer Res-9 cell", () => {
    expect(resolveAdoptableRes8Hex(indexes.h3Res9)).toBe(indexes.h3Res8);
    expect(resolveAdoptableRes8Hex(indexes.h3Res9)).toBe(
      cellToParent(indexes.h3Res9, 8),
    );
  });

  it("returns null for coarser cells and invalid inputs", () => {
    expect(resolveAdoptableRes8Hex(indexes.h3Res7)).toBeNull();
    expect(resolveAdoptableRes8Hex("not-a-cell")).toBeNull();
    expect(resolveAdoptableRes8Hex("")).toBeNull();
  });
});

describe("synthesizeViewportRes8Cells", () => {
  const bbox: [number, number, number, number] = [3.35, 6.5, 3.41, 6.55];

  it("merges live existing cells and fills uncovered cells", () => {
    const existing = makeCell({
      h3Index: indexTreeLocation(BASE.latitude, BASE.longitude).h3Res8,
      resolution: 8,
      zoneCode: "H3-LIVE",
      state: "active",
      totalTrees: 5,
      activeParticipants: 3,
    });

    const result = synthesizeViewportRes8Cells(bbox, [existing]);

    expect(result.capped).toBe(false);
    expect(result.cells.length).toBeGreaterThan(1);
    expect(result.cells.find((cell) => cell.h3Index === existing.h3Index)).toBe(
      existing,
    );
    const uncovered = result.cells.filter(
      (cell) => cell.state === "uncovered",
    );
    expect(uncovered.length).toBeGreaterThan(0);
    for (const cell of result.cells) {
      expect(cell.resolution).toBe(8);
      expect(isRes8H3Index(cell.h3Index)).toBe(true);
      expect(cell.zoneCode.startsWith("H3-")).toBe(true);
    }
    for (const cell of uncovered) {
      expect(cell.totalTrees).toBe(0);
      expect(cell.activeBounties).toBe(0);
      expect(cell.activeParticipants).toBe(0);
      expect(cell.hasActiveBounty).toBe(false);
    }
    expect(new Set(result.cells.map((cell) => cell.h3Index)).size).toBe(
      result.cells.length,
    );
  });

  it("synthesizes selectable uncovered neighborhood cells with no live cells", () => {
    const result = synthesizeViewportRes8Cells(bbox, []);
    expect(result.cells.length).toBeGreaterThan(0);
    expect(result.capped).toBe(false);
    for (const cell of result.cells) {
      expect(cell.state).toBe("uncovered");
      expect(cell.resolution).toBe(8);
      expect(isRes8H3Index(cell.h3Index)).toBe(true);
    }
  });

  it("caps dense or oversized viewports at maxCells without throwing", () => {
    const result = synthesizeViewportRes8Cells(
      [-170, -60, 170, 60],
      [],
      25,
    );
    expect(result.capped).toBe(true);
    expect(result.cells.length).toBeLessThanOrEqual(25);
    expect(result.cells.length).toBeGreaterThan(0);
  });

  it("caps merged results when existing cells plus uncovered cells exceed maxCells", () => {
    const existing = Array.from({ length: 12 }, (_, index) =>
      makeCell({
        h3Index: latLngToCell(6.5 + index * 0.0001, 3.38, 8),
        resolution: 8,
        state: "active",
        totalTrees: 1,
      }),
    );
    const result = synthesizeViewportRes8Cells(bbox, existing, 10);
    expect(result.capped).toBe(true);
    expect(result.cells.length).toBeLessThanOrEqual(10);
  });

  it("prioritizes a symmetric center disk and merges existing stats when capped", () => {
    const centerLat = (bbox[1] + bbox[3]) / 2;
    const centerLng = (bbox[0] + bbox[2]) / 2;
    const centerCell = latLngToCell(centerLat, centerLng, 8);
    const centerDisk = new Set(gridDisk(centerCell, 1));
    const centerExisting = makeCell({
      h3Index: centerCell,
      resolution: 8,
      zoneCode: "H3-CENTER",
      state: "active",
      totalTrees: 7,
      activeParticipants: 2,
    });
    const outerExisting = gridDisk(centerCell, 2)
      .filter((h3Index) => !centerDisk.has(h3Index))
      .map((h3Index, index) =>
        makeCell({
          h3Index,
          resolution: 8,
          zoneCode: `H3-OUTER-${index}`,
          state: "growing",
          totalTrees: 3,
        }),
      );

    const result = synthesizeViewportRes8Cells(
      bbox,
      [centerExisting, ...outerExisting],
      10,
    );

    expect(result.capped).toBe(true);
    expect(result.cells).toHaveLength(10);
    const byIndex = new Map(
      result.cells.map((cell) => [cell.h3Index, cell]),
    );
    for (const h3Index of centerDisk) {
      expect(byIndex.has(h3Index)).toBe(true);
    }
    expect(byIndex.get(centerCell)).toBe(centerExisting);
    const addedOuter = outerExisting.filter((cell) =>
      byIndex.has(cell.h3Index),
    );
    expect(addedOuter).toHaveLength(10 - centerDisk.size);
  });

  it("handles antimeridian-crossing bounds cleanly", () => {
    const result = synthesizeViewportRes8Cells(
      [179.975, -0.025, -179.975, 0.025],
      [],
    );
    expect(result.capped).toBe(false);
    expect(result.cells.length).toBeGreaterThan(0);
    for (const cell of result.cells) {
      expect(cell.resolution).toBe(8);
      expect(isRes8H3Index(cell.h3Index)).toBe(true);
      const [, lng] = cellToLatLng(cell.h3Index);
      expect(Math.abs(lng)).toBeGreaterThan(179);
    }
  });

  it("clamps polar latitude bounds and invalid bboxes without throwing", () => {
    const clamped = synthesizeViewportRes8Cells([-10, -90, 10, 90], [], 10);
    expect(clamped.capped).toBe(true);
    expect(clamped.cells.length).toBeLessThanOrEqual(10);
    expect(clamped.cells.length).toBeGreaterThan(0);

    const existing = makeCell();
    const invalid = synthesizeViewportRes8Cells(
      [Number.NaN, 0, 1, 1],
      [existing],
    );
    expect(invalid.cells).toEqual([existing]);
  });
});
