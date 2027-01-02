import {
  cellToChildren,
  cellToLatLng,
  cellToParent,
  latLngToCell,
} from "h3-js";
import { describe, expect, it } from "vitest";

import {
  GROVE_HEX_OUTSIDE_ERROR,
  GROVE_LOCATION_OUTSIDE_ERROR,
  validateBountyTerritoryAgainstGrove,
} from "@/lib/groves/bounty-territory";
import {
  RES_ZONE,
  circleToCoverageCells,
  getZoneGridCells,
} from "@/lib/geo/h3";

const CENTER = { latitude: 6.5244, longitude: 3.3792 };

function cellsAroundCenter(ring = 1): string[] {
  return getZoneGridCells(CENTER.latitude, CENTER.longitude, ring);
}

describe("validateBountyTerritoryAgainstGrove", () => {
  it("accepts hex territory fully inside the Grove coverage", () => {
    const groveCells = cellsAroundCenter(1);
    const selectedH3Cells = groveCells.slice(0, 3);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: { type: "h3", selectedH3Cells },
      }),
    ).toEqual({ ok: true });
  });

  it("rejects hex territory when any selected hex falls outside the Grove", () => {
    const groveCells = cellsAroundCenter(1);
    const outsideCell = latLngToCell(
      CENTER.latitude + 0.5,
      CENTER.longitude,
      RES_ZONE,
    );

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: {
          type: "h3",
          selectedH3Cells: [groveCells[0]!, outsideCell],
        },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_HEX_OUTSIDE_ERROR,
      code: "hex_outside_grove",
    });
  });

  it("accepts a Res-8 hex bounty inside a legacy Res-7 Grove cell", () => {
    const res8Cell = cellsAroundCenter(0)[0]!;
    const legacyRes7Cell = cellToParent(res8Cell, 7);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [legacyRes7Cell],
        territory: { type: "h3", selectedH3Cells: [res8Cell] },
      }),
    ).toEqual({ ok: true });
  });

  it("accepts a coarser hex bounty only when every child cell is in the Grove", () => {
    const res8Cell = cellsAroundCenter(0)[0]!;
    const coarserRes7Cell = cellToParent(res8Cell, 7);
    const res8Children = cellToChildren(coarserRes7Cell, 8);

    expect(res8Children.length).toBeGreaterThan(1);
    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: res8Children,
        territory: { type: "h3", selectedH3Cells: [coarserRes7Cell] },
      }),
    ).toEqual({ ok: true });

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: res8Children.slice(0, -1),
        territory: { type: "h3", selectedH3Cells: [coarserRes7Cell] },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_HEX_OUTSIDE_ERROR,
      code: "hex_outside_grove",
    });
  });

  it("accepts a radius territory fully contained in the Grove coverage", () => {
    const { cells: coverageCells } = circleToCoverageCells(
      CENTER.latitude,
      CENTER.longitude,
      1,
    );
    const groveCells = Array.from(
      new Set([...coverageCells, ...cellsAroundCenter(2)]),
    );

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: {
          type: "circle",
          centerLatitude: CENTER.latitude,
          centerLongitude: CENTER.longitude,
          radius: 1,
          coverageCells,
        },
      }),
    ).toEqual({ ok: true });
  });

  it("rejects a radius territory that partially spills outside the Grove", () => {
    const { cells: coverageCells } = circleToCoverageCells(
      CENTER.latitude,
      CENTER.longitude,
      1,
    );
    const centerCell = latLngToCell(CENTER.latitude, CENTER.longitude, RES_ZONE);
    const spilledCell = coverageCells.find((cell) => cell !== centerCell);
    expect(spilledCell).toBeDefined();
    const groveCells = coverageCells.filter((cell) => cell !== spilledCell);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: {
          type: "circle",
          centerLatitude: CENTER.latitude,
          centerLongitude: CENTER.longitude,
          radius: 1,
          coverageCells,
        },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
      code: "location_outside_grove",
    });
  });

  it("rejects a radius territory whose center cell is inside but computed coverage spills outside", () => {
    const groveCell = cellsAroundCenter(0)[0]!;
    const [centerLatitude, centerLongitude] = cellToLatLng(groveCell);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [groveCell],
        territory: {
          type: "circle",
          centerLatitude,
          centerLongitude,
          radius: 1,
        },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
      code: "location_outside_grove",
    });
  });

  it("rejects a radius territory whose center cell is outside the Grove", () => {
    const groveCells = cellsAroundCenter(1);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: {
          type: "circle",
          centerLatitude: CENTER.latitude + 1,
          centerLongitude: CENTER.longitude + 1,
          radius: 0.5,
        },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
      code: "location_outside_grove",
    });
  });

  it("ignores invalid H3 strings in Grove coverage safely", () => {
    const groveCell = cellsAroundCenter(0)[0]!;
    const outsideCell = latLngToCell(
      CENTER.latitude + 0.5,
      CENTER.longitude,
      RES_ZONE,
    );

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: ["not-an-h3-cell", "   ", "", groveCell],
        territory: { type: "h3", selectedH3Cells: [groveCell] },
      }),
    ).toEqual({ ok: true });

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: ["not-an-h3-cell", groveCell],
        territory: { type: "h3", selectedH3Cells: [outsideCell] },
      }),
    ).toEqual({
      ok: false,
      error: GROVE_HEX_OUTSIDE_ERROR,
      code: "hex_outside_grove",
    });

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: ["not-an-h3-cell", ""],
        territory: { type: "h3", selectedH3Cells: [outsideCell] },
      }),
    ).toEqual({ ok: true });
  });

  it("fails closed when an h3 territory has no selected cells", () => {
    const groveCells = cellsAroundCenter(1);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: { type: "h3", selectedH3Cells: [] },
      }),
    ).toEqual({
      ok: false,
      error: "Select at least one hex cell inside your Grove's territory.",
      code: "hex_outside_grove",
    });

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: groveCells,
        territory: { type: "h3", selectedH3Cells: ["  ", ""] },
      }),
    ).toEqual({
      ok: false,
      error: "Select at least one hex cell inside your Grove's territory.",
      code: "hex_outside_grove",
    });
  });

  it("skips geographic validation when the Grove has no coverage cells", () => {
    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [],
        territory: {
          type: "circle",
          centerLatitude: CENTER.latitude + 10,
          centerLongitude: CENTER.longitude + 10,
          radius: 1,
        },
      }),
    ).toEqual({ ok: true });

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [],
        territory: {
          type: "h3",
          selectedH3Cells: [
            latLngToCell(CENTER.latitude + 10, CENTER.longitude + 10, RES_ZONE),
          ],
        },
      }),
    ).toEqual({ ok: true });
  });
});
