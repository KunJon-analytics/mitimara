import { cellToLatLng, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  GROVE_HEX_OUTSIDE_ERROR,
  GROVE_LOCATION_OUTSIDE_ERROR,
  validateBountyTerritoryAgainstGrove,
} from "@/lib/groves/bounty-territory";
import { RES_ZONE, getZoneGridCells } from "@/lib/geo/h3";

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

  it("accepts a radius territory whose center cell intersects the Grove", () => {
    const groveCell = cellsAroundCenter(0)[0]!;
    const [centerLatitude, centerLongitude] = cellToLatLng(groveCell);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [groveCell],
        territory: {
          type: "circle",
          centerLatitude,
          centerLongitude,
          radius: 0.5,
        },
      }),
    ).toEqual({ ok: true });
  });

  it("accepts a radius territory whose radius coverage cells overlap the Grove", () => {
    const groveCell = cellsAroundCenter(0)[0]!;
    const outsideCenterCell = latLngToCell(
      CENTER.latitude + 0.5,
      CENTER.longitude,
      RES_ZONE,
    );
    const [centerLatitude, centerLongitude] = cellToLatLng(outsideCenterCell);

    expect(
      validateBountyTerritoryAgainstGrove({
        groveH3Coverage: [groveCell],
        territory: {
          type: "circle",
          centerLatitude,
          centerLongitude,
          radius: 2,
          coverageCells: [outsideCenterCell, groveCell],
        },
      }),
    ).toEqual({ ok: true });
  });

  it("rejects a radius territory disjoint from the Grove", () => {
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
