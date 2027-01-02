import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { resolveTreeViewMode } from "@/lib/trees/map-search-params";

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
});

describe("Adopt-a-Hex discovery CTA deep link", () => {
  it("links to the Living Grid map view with zoom=10", () => {
    const source = readFileSync(
      resolve(
        process.cwd(),
        "app/(marketing)/donate/_components/adoption-discovery.tsx",
      ),
      "utf8",
    );
    expect(source).toContain('href="/trees?view=map&zoom=10"');
  });
});
