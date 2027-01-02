import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  parseAsRes8H3,
  resolveTreeViewMode,
  searchParamsParsers,
} from "@/lib/trees/map-search-params";

const VALID_RES8 = latLngToCell(6.5244, 3.3792, 8);
const VALID_RES9 = latLngToCell(6.5244, 3.3792, 9);
const VALID_RES7 = latLngToCell(6.5244, 3.3792, 7);

describe("resolveTreeViewMode", () => {
  it("defaults to split view when neither view nor zoom is supplied", () => {
    expect(resolveTreeViewMode(null, null)).toBe("split");
    expect(resolveTreeViewMode(undefined, undefined)).toBe("split");
  });

  it("opens map view for a zoom deep link such as /trees?zoom=10", () => {
    expect(resolveTreeViewMode(null, 10)).toBe("map");
    expect(resolveTreeViewMode(null, Number.NaN)).toBe("split");
  });

  it("honors an explicit view param over zoom", () => {
    expect(resolveTreeViewMode("list", 10)).toBe("list");
    expect(resolveTreeViewMode("map", null)).toBe("map");
  });

  it("forces map view when adopt-hex mode is active", () => {
    expect(resolveTreeViewMode("list", null, "adopt-hex")).toBe("map");
    expect(resolveTreeViewMode(null, null, "adopt-hex")).toBe("map");
    expect(resolveTreeViewMode("list", null, "explore")).toBe("list");
  });
});

describe("map mode search parameter", () => {
  it("accepts explore and adopt-hex modes and defaults to explore", () => {
    expect(searchParamsParsers.mode.defaultValue).toBe("explore");
    expect(searchParamsParsers.mode.parse("explore")).toBe("explore");
    expect(searchParamsParsers.mode.parse("adopt-hex")).toBe("adopt-hex");
    expect(searchParamsParsers.mode.parse("bogus")).toBeNull();
  });
});

describe("hex search parameter", () => {
  it("parses and serializes a valid Res-8 H3 index", () => {
    expect(parseAsRes8H3.parse(VALID_RES8)).toBe(VALID_RES8);
    expect(parseAsRes8H3.parse(`  ${VALID_RES8}  `)).toBe(VALID_RES8);
    expect(parseAsRes8H3.serialize(VALID_RES8)).toBe(VALID_RES8);
  });

  it("rejects invalid, coarser, and finer H3 indexes", () => {
    expect(parseAsRes8H3.parse("not-a-cell")).toBeNull();
    expect(parseAsRes8H3.parse(VALID_RES7)).toBeNull();
    expect(parseAsRes8H3.parse(VALID_RES9)).toBeNull();
    expect(parseAsRes8H3.parse("")).toBeNull();
  });
});

describe("Adopt-a-Hex discovery CTA deep link", () => {
  it("links to the Living Grid map view in adopt-hex mode", () => {
    const source = readFileSync(
      resolve(
        process.cwd(),
        "app/(marketing)/donate/_components/adoption-discovery.tsx",
      ),
      "utf8",
    );
    expect(source).toContain('href="/trees?view=map&mode=adopt-hex"');
  });
});
