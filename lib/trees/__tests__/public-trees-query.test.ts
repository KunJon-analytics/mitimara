import { describe, expect, it } from "vitest";

import {
  buildPublicTreesFilterSignature,
  buildPublicTreesQueryString,
  formatPublicTreesLedgerCopy,
  getDefaultPublicTreesFilterParams,
  getPublicTreesInitialFetchPlan,
} from "@/lib/trees/public-trees-query";

describe("public trees initial fetch signature", () => {
  it("skips the redundant mount fetch for the default unfiltered /trees URL", () => {
    const plan = getPublicTreesInitialFetchPlan(
      getDefaultPublicTreesFilterParams(),
    );
    expect(plan.isDefault).toBe(true);
    expect(plan.shouldFetchOnMount).toBe(false);
  });

  it.each([
    ["status=VERIFYING", { status: "VERIFYING" as const }],
    ["stage=needs_check", { stage: "needs_check" as const }],
    ["query=oak", { query: "oak" }],
    ["bounties=1", { bounties: true }],
    ["range=30d", { range: "30d" as const }],
    ["lat/lng", { latitude: 6.52, longitude: 3.37 }],
    ["radius", { radius: 50 }],
  ])(
    "triggers a mount fetch for non-default URL filter %s",
    (_label, overrides) => {
      const params = {
        ...getDefaultPublicTreesFilterParams(),
        ...overrides,
      };
      const plan = getPublicTreesInitialFetchPlan(params);
      expect(plan.isDefault).toBe(false);
      expect(plan.shouldFetchOnMount).toBe(true);
      expect(plan.signature).not.toBe(
        buildPublicTreesFilterSignature(getDefaultPublicTreesFilterParams()),
      );
    },
  );
});

describe("buildPublicTreesQueryString", () => {
  it("forwards stage, bounties, range, location, radius, query, and sort", () => {
    const queryString = buildPublicTreesQueryString({
      limit: 48,
      offset: 96,
      query: "  oak  ",
      stage: "needs_check",
      activeBountiesOnly: true,
      timeRange: "30d",
      sortBy: "distance",
      latitude: 6.5244,
      longitude: 3.3792,
      radius: 50,
    });
    const search = new URLSearchParams(queryString);

    expect(search.get("limit")).toBe("48");
    expect(search.get("offset")).toBe("96");
    expect(search.get("query")).toBe("oak");
    expect(search.get("stage")).toBe("needs_check");
    expect(search.get("bounties")).toBe("1");
    expect(search.get("range")).toBe("30d");
    expect(search.get("sort")).toBe("distance");
    expect(search.get("lat")).toBe("6.5244");
    expect(search.get("lng")).toBe("3.3792");
    expect(search.get("radius")).toBe("50");
  });

  it("omits default stage/bounties/range/sort values", () => {
    const search = new URLSearchParams(
      buildPublicTreesQueryString({
        limit: 24,
        offset: 0,
        query: "",
        stage: "all",
        activeBountiesOnly: false,
        timeRange: "all",
        sortBy: "newest",
        latitude: null,
        longitude: null,
        radius: null,
      }),
    );
    expect(search.get("stage")).toBeNull();
    expect(search.get("bounties")).toBeNull();
    expect(search.get("range")).toBeNull();
    expect(search.get("sort")).toBeNull();
    expect(search.get("lat")).toBeNull();
    expect(search.get("query")).toBeNull();
  });
});

describe("formatPublicTreesLedgerCopy", () => {
  it("reports accurate filtered counts instead of the unfiltered site total", () => {
    expect(
      formatPublicTreesLedgerCopy({
        shownCount: 3,
        loadedCount: 3,
        totalMatching: 50,
        totalCount: 500,
        hasActiveFilters: true,
      }),
    ).toBe("Showing 3 of 50 matching trees.");
    expect(
      formatPublicTreesLedgerCopy({
        shownCount: 5,
        loadedCount: 5,
        totalMatching: 5,
        totalCount: 500,
        hasActiveFilters: true,
      }),
    ).toBe("Showing 5 matching trees.");
    expect(
      formatPublicTreesLedgerCopy({
        shownCount: 3,
        loadedCount: 3,
        totalMatching: null,
        totalCount: 500,
        hasActiveFilters: false,
      }),
    ).toBe("Showing 3 of 500 recorded public trees.");
  });
});
