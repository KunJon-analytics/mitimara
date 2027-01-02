import { gridDisk, latLngToCell, getResolution } from "h3-js";
import { describe, expect, it } from "vitest";

import { groveConfig } from "@/config/rules";
import {
  canCreateGrove,
  normalizeGroveSlug,
  validateCreateGroveInput,
  validateGroveSlug,
  validateUpdateGroveInput,
} from "@/lib/groves/validation";

const CENTER_CELL = latLngToCell(0, 0, 8);
const SECOND_CELL = gridDisk(CENTER_CELL, 1)[1]!;

const VALID_POLYGON = {
  type: "Polygon" as const,
  coordinates: [
    [
      [0, 0],
      [0.001, 0],
      [0.001, 0.001],
      [0, 0.001],
      [0, 0],
    ] as [number, number][],
  ],
};

function validCreateInput(overrides: Record<string, unknown> = {}) {
  return {
    slug: "Kilimani Ridge",
    name: "Kilimani Ridge",
    orgName: "  Ridge Friends  ",
    description: "  Restoring the ridge.  ",
    h3Coverage: [SECOND_CELL, CENTER_CELL, CENTER_CELL],
    boundaryGeoJson: VALID_POLYGON,
    centerLatitude: -1.286,
    centerLongitude: 36.817,
    plantingTarget: 500,
    ...overrides,
  };
}

describe("normalizeGroveSlug and validateGroveSlug", () => {
  it("normalizes mixed case, punctuation, and whitespace into a clean slug", () => {
    expect(normalizeGroveSlug("  My Grove!!  ")).toBe("my-grove");
    expect(normalizeGroveSlug("Kilimani___Ridge")).toBe("kilimani-ridge");
    expect(normalizeGroveSlug("---Admin---")).toBe("admin");
    expect(normalizeGroveSlug("A  -  B")).toBe("a-b");
  });

  it("accepts valid slugs within the configured length bounds", () => {
    expect(validateGroveSlug("abc")).toMatchObject({ ok: true, slug: "abc" });
    expect(
      validateGroveSlug("a".repeat(groveConfig.slugMaxLength)),
    ).toMatchObject({ ok: true });
  });

  it("rejects malformed, too-short, too-long, and reserved slugs", () => {
    expect(validateGroveSlug("ab")).toMatchObject({
      ok: false,
      code: "invalid_slug",
    });
    expect(
      validateGroveSlug("a".repeat(groveConfig.slugMaxLength + 1)),
    ).toMatchObject({ ok: false, code: "invalid_slug" });
    expect(validateGroveSlug("Bad Slug")).toMatchObject({
      ok: false,
      code: "invalid_slug",
    });
    expect(validateGroveSlug("bad--slug")).toMatchObject({
      ok: false,
      code: "invalid_slug",
    });
    expect(validateGroveSlug("-leading")).toMatchObject({
      ok: false,
      code: "invalid_slug",
    });
    for (const reserved of groveConfig.reservedSlugs) {
      expect(validateGroveSlug(reserved)).toMatchObject({
        ok: false,
        code: "slug_reserved",
      });
    }
  });
});

describe("canCreateGrove", () => {
  it("allows admins regardless of trust score and requires 40 for others", () => {
    expect(canCreateGrove({ trustScore: 0, role: "ADMIN" })).toBe(true);
    expect(canCreateGrove({ trustScore: 40 })).toBe(true);
    expect(canCreateGrove({ trustScore: 39 })).toBe(false);
    expect(canCreateGrove({ trustScore: 100, role: "USER" })).toBe(true);
  });
});

describe("validateCreateGroveInput", () => {
  it("normalizes the slug, dedupes and sorts H3 coverage, trims text, and defaults flags", () => {
    const result = validateCreateGroveInput(validCreateInput());
    expect(result).toMatchObject({
      ok: true,
      grove: {
        slug: "kilimani-ridge",
        name: "Kilimani Ridge",
        orgName: "Ridge Friends",
        description: "Restoring the ridge.",
        h3Coverage: [CENTER_CELL, SECOND_CELL].sort(),
        centerLatitude: -1.286,
        centerLongitude: 36.817,
        plantingTarget: 500,
        isPublicExactPin: false,
        isPublic: true,
      },
    });
    if (!result.ok) return;
    expect(result.grove.boundaryGeoJson).toEqual(VALID_POLYGON);
  });

  it("rejects invalid inputs with field-specific failures", () => {
    const cases: Array<{ overrides: Record<string, unknown>; code: string }> = [
      { overrides: { name: "   " }, code: "invalid_name" },
      { overrides: { orgName: "x".repeat(121) }, code: "invalid_org_name" },
      { overrides: { description: "x".repeat(2001) }, code: "invalid_description" },
      { overrides: { h3Coverage: [] }, code: "invalid_h3_coverage" },
      { overrides: { h3Coverage: ["not-a-cell"] }, code: "invalid_h3_coverage" },
      {
        overrides: { h3Coverage: ["872a100d28fffff"] },
        code: "invalid_h3_coverage",
      },
      { overrides: { centerLatitude: Number.NaN }, code: "invalid_coordinates" },
      { overrides: { centerLongitude: 181 }, code: "invalid_coordinates" },
      { overrides: { plantingTarget: 0 }, code: "invalid_planting_target" },
      { overrides: { plantingTarget: 1.5 }, code: "invalid_planting_target" },
      {
        overrides: { plantingTarget: groveConfig.maxPlantingTarget + 1 },
        code: "invalid_planting_target",
      },
      {
        overrides: { boundaryGeoJson: { type: "Polygon", coordinates: [] } },
        code: "invalid_boundary",
      },
      { overrides: { slug: "admin" }, code: "slug_reserved" },
    ];

    for (const testCase of cases) {
      const result = validateCreateGroveInput(
        validCreateInput(testCase.overrides),
      );
      expect(result, JSON.stringify(testCase.overrides)).toMatchObject({
        ok: false,
        code: testCase.code,
      });
    }
  });

  it("caps H3 coverage at maxH3Cells", () => {
    const cells = Array.from(
      new Set(gridDisk(CENTER_CELL, 13)),
    ).slice(0, groveConfig.maxH3Cells + 1);
    expect(cells.length).toBe(groveConfig.maxH3Cells + 1);
    for (const cell of cells) {
      expect(getResolution(cell)).toBe(8);
    }
    const result = validateCreateGroveInput(
      validCreateInput({ h3Coverage: cells }),
    );
    expect(result).toMatchObject({ ok: false, code: "invalid_h3_coverage" });
  });
});

describe("validateUpdateGroveInput", () => {
  it("validates provided fields and treats blank optional text as null", () => {
    const result = validateUpdateGroveInput({
      name: "  New Name  ",
      orgName: "   ",
      description: "",
      plantingTarget: 1200,
      isPublic: false,
    });
    expect(result).toEqual({
      ok: true,
      update: {
        name: "New Name",
        orgName: null,
        description: null,
        plantingTarget: 1200,
        isPublic: false,
      },
    });
  });

  it("omits unseen fields and rejects invalid updates", () => {
    const result = validateUpdateGroveInput({
      name: "Valid",
      h3Coverage: [CENTER_CELL],
    });
    expect(result).toEqual({
      ok: true,
      update: { name: "Valid", h3Coverage: [CENTER_CELL] },
    });
    expect(validateUpdateGroveInput({ plantingTarget: -1 })).toMatchObject({
      ok: false,
      code: "invalid_planting_target",
    });
    expect(
      validateUpdateGroveInput({
        boundaryGeoJson: { type: "Polygon", coordinates: [] },
      }),
    ).toMatchObject({ ok: false, code: "invalid_boundary" });
    expect(
      validateUpdateGroveInput({
        isPublicExactPin: "yes" as unknown as boolean,
      }),
    ).toMatchObject({ ok: false, code: "invalid_flag", field: "isPublicExactPin" });
    expect(
      validateUpdateGroveInput({ isPublic: "no" as unknown as boolean }),
    ).toMatchObject({ ok: false, code: "invalid_flag", field: "isPublic" });
  });
});
