import { addDays } from "date-fns";
import { describe, expect, it } from "vitest";

import { REWARD_COOLDOWN_DAYS } from "@/config/rules";
import { calculateDistance } from "@/lib/utils";
import {
  DEFAULT_TREES_RADIUS_KM,
  buildGeoWhereFilter,
  computeGeoBoundingBox,
  computePotProgressPercent,
  filterAndSortTreesByDistance,
  formatPiExplorerTxLink,
  isValidCoordinate,
  pickFirstTreeWithinDistance,
  summarizeUserRewards,
} from "@/lib/queries/rules";
import type { UserExchangeHistoryItem } from "@/lib/queries/types";

describe("isValidCoordinate", () => {
  it("accepts equator/prime-meridian and boundary coordinates", () => {
    expect(isValidCoordinate(0, 0)).toBe(true);
    expect(isValidCoordinate(-90, -180)).toBe(true);
    expect(isValidCoordinate(90, 180)).toBe(true);
  });

  it("rejects nullish, non-finite, and out-of-range coordinates", () => {
    expect(isValidCoordinate(null, 0)).toBe(false);
    expect(isValidCoordinate(0, undefined)).toBe(false);
    expect(isValidCoordinate(NaN, 0)).toBe(false);
    expect(isValidCoordinate(0, Infinity)).toBe(false);
    expect(isValidCoordinate(90.01, 0)).toBe(false);
    expect(isValidCoordinate(0, -180.01)).toBe(false);
  });
});

describe("computeGeoBoundingBox and buildGeoWhereFilter", () => {
  it("produces a bounded box at (0, 0)", () => {
    const box = computeGeoBoundingBox(0, 0, 100);

    expect(box).not.toBeNull();
    expect(box!.minLat).toBeLessThan(0);
    expect(box!.maxLat).toBeGreaterThan(0);
    expect(box!.minLng).not.toBeNull();
    expect(box!.maxLng).not.toBeNull();
    expect(buildGeoWhereFilter(box)).toEqual({
      latitude: { gte: box!.minLat, lte: box!.maxLat },
      longitude: { gte: box!.minLng, lte: box!.maxLng },
    });
  });

  it("omits longitude bounds near poles", () => {
    const box = computeGeoBoundingBox(89.9, 0, 500);

    expect(box).toEqual({
      minLat: expect.any(Number),
      maxLat: 90,
      minLng: null,
      maxLng: null,
    });
    expect(buildGeoWhereFilter(box)).toEqual({
      latitude: { gte: box!.minLat, lte: box!.maxLat },
    });
  });

  it("uses the poleward latitude bound in the Southern Hemisphere", () => {
    const capeTown = computeGeoBoundingBox(-33.9, 18.4, 6000);
    expect(capeTown).toEqual({
      minLat: expect.any(Number),
      maxLat: expect.any(Number),
      minLng: null,
      maxLng: null,
    });

    const highSouth = computeGeoBoundingBox(-85, 0, 500);
    expect(highSouth).toEqual({
      minLat: expect.any(Number),
      maxLat: expect.any(Number),
      minLng: null,
      maxLng: null,
    });

    const midSouth = computeGeoBoundingBox(-60, 0, 500);
    expect(midSouth).not.toBeNull();
    expect(midSouth!.minLng).not.toBeNull();
    expect(midSouth!.maxLng).not.toBeNull();
    expect(calculateDistance(-60, 0, -63, 6)).toBeLessThanOrEqual(500);
    expect(-63).toBeGreaterThanOrEqual(midSouth!.minLat);
    expect(-63).toBeLessThanOrEqual(midSouth!.maxLat);
    expect(6).toBeGreaterThanOrEqual(midSouth!.minLng!);
    expect(6).toBeLessThanOrEqual(midSouth!.maxLng!);
  });

  it("omits longitude bounds when crossing the antimeridian", () => {
    const box = computeGeoBoundingBox(0, 179.9, 100);

    expect(box).not.toBeNull();
    expect(box!.minLng).toBeNull();
    expect(box!.maxLng).toBeNull();
  });

  it("omits longitude bounds when lngDelta reaches 180", () => {
    const box = computeGeoBoundingBox(0, 0, 25000);

    expect(box).toEqual({ minLat: -90, maxLat: 90, minLng: null, maxLng: null });
  });

  it("supports radiusKm = 0", () => {
    const box = computeGeoBoundingBox(0, 0, 0);

    expect(box).not.toBeNull();
    expect(box!.minLat).toBeLessThanOrEqual(0);
    expect(box!.maxLat).toBeGreaterThanOrEqual(0);
    expect(buildGeoWhereFilter(box).longitude).toBeDefined();
  });

  it("returns null for negative, NaN, or invalid inputs", () => {
    expect(computeGeoBoundingBox(0, 0, -1)).toBeNull();
    expect(computeGeoBoundingBox(0, 0, NaN)).toBeNull();
    expect(computeGeoBoundingBox(95, 0, 10)).toBeNull();
    expect(computeGeoBoundingBox(0, 181, 10)).toBeNull();
    expect(buildGeoWhereFilter(null)).toEqual({});
  });
});

describe("filterAndSortTreesByDistance", () => {
  const trees = [
    { id: "far", latitude: 0.02, longitude: 0 },
    { id: "near", latitude: 0.001, longitude: 0 },
    { id: "edge", latitude: 0.008, longitude: 0 },
  ];

  it("filters and sorts distances at (0, 0)", () => {
    const result = filterAndSortTreesByDistance(trees, {
      latitude: 0,
      longitude: 0,
      radius: 1,
      sortBy: "distance",
    });

    expect(result.map((tree) => tree.id)).toEqual(["near", "edge"]);
    expect(result[0].distance).toBeLessThan(result[1].distance!);
  });

  it("skips distance filtering when coordinates are missing or invalid", () => {
    const result = filterAndSortTreesByDistance(trees, {
      latitude: null,
      longitude: 0,
      sortBy: "distance",
    });

    expect(result).toEqual(trees);
    expect(result.every((tree) => tree.distance === undefined)).toBe(true);
  });

  it("uses the default radius when radius is undefined", () => {
    const result = filterAndSortTreesByDistance(trees, {
      latitude: 0,
      longitude: 0,
    });

    expect(result).toHaveLength(trees.length);
    expect(DEFAULT_TREES_RADIUS_KM).toBe(6000);
  });

  it("does not mutate the input array and includes boundary distance", () => {
    const input = [...trees];
    const result = filterAndSortTreesByDistance(input, {
      latitude: 0,
      longitude: 0,
      radius: 0.9,
    });

    expect(result.map((tree) => tree.id)).toEqual(["near", "edge"]);
    expect(input).toEqual(trees);
  });
});

describe("pickFirstTreeWithinDistance", () => {
  const trees = [
    { id: "first-far", latitude: 0.5, longitude: 0 },
    { id: "second-near", latitude: 0.001, longitude: 0 },
    { id: "third-near", latitude: 0.002, longitude: 0 },
  ];

  it("preserves input FIFO order and returns the first within distance", () => {
    expect(pickFirstTreeWithinDistance(trees, 0, 0, 2)?.id).toBe(
      "second-near",
    );
  });

  it("returns null when none are within distance", () => {
    expect(pickFirstTreeWithinDistance(trees, 0, 0, 0.01)).toBeNull();
  });
});

describe("computePotProgressPercent", () => {
  it("returns 0 for zero, negative, or non-finite inputs", () => {
    expect(computePotProgressPercent(10, 0)).toBe(0);
    expect(computePotProgressPercent(10, -5)).toBe(0);
    expect(computePotProgressPercent(10, NaN)).toBe(0);
    expect(computePotProgressPercent(10, Infinity)).toBe(0);
    expect(computePotProgressPercent(0, 100)).toBe(0);
    expect(computePotProgressPercent(-1, 100)).toBe(0);
    expect(computePotProgressPercent(NaN, 100)).toBe(0);
  });

  it("computes and clamps percentages", () => {
    expect(computePotProgressPercent(25, 100)).toBe(25);
    expect(computePotProgressPercent(200, 100)).toBe(100);
  });
});

describe("summarizeUserRewards", () => {
  const createdAt = new Date("2026-01-01T00:00:00.000Z");

  it("uses createdAt when exchange history is empty", () => {
    const summary = summarizeUserRewards({
      points: 42,
      createdAt,
      exchangeHistory: [],
      hasEligibleActivity: true,
    });

    expect(summary).toEqual({
      points: 42,
      nextClaimDate: addDays(createdAt, REWARD_COOLDOWN_DAYS),
      verifiedOrPlantedAuthTrees: true,
      hasPendingExchange: false,
      exchangeHistory: [],
    });
  });

  it("uses the newest exchange updatedAt and flags only INITIATED exchanges", () => {
    const exchangeHistory: UserExchangeHistoryItem[] = [
      {
        id: "ex-2",
        amount: 1,
        updatedAt: new Date("2026-02-01T00:00:00.000Z"),
        status: "VERIFIED",
      },
      {
        id: "ex-1",
        amount: 2,
        updatedAt: new Date("2026-01-15T00:00:00.000Z"),
        status: "VERIFIED",
      },
    ];

    const summary = summarizeUserRewards({
      points: 7,
      createdAt,
      exchangeHistory,
      hasEligibleActivity: false,
    });

    expect(summary.nextClaimDate).toEqual(
      addDays(exchangeHistory[0].updatedAt, REWARD_COOLDOWN_DAYS),
    );
    expect(summary.hasPendingExchange).toBe(false);
    expect(summary.verifiedOrPlantedAuthTrees).toBe(false);
  });

  it("flags hasPendingExchange when an exchange is INITIATED", () => {
    const summary = summarizeUserRewards({
      points: 7,
      createdAt,
      exchangeHistory: [
        {
          id: "ex-1",
          amount: 2,
          updatedAt: new Date("2026-01-15T00:00:00.000Z"),
          status: "INITIATED",
        },
      ],
      hasEligibleActivity: true,
    });

    expect(summary.hasPendingExchange).toBe(true);
  });
});

describe("formatPiExplorerTxLink", () => {
  it("trims trailing slashes and whitespace", () => {
    expect(
      formatPiExplorerTxLink("https://explorer.example///", "  tx-123  "),
    ).toBe("https://explorer.example/tx/tx-123");
  });

  it("returns null for empty or nullish inputs", () => {
    expect(formatPiExplorerTxLink("", "tx-1")).toBeNull();
    expect(formatPiExplorerTxLink("https://explorer.example", null)).toBeNull();
    expect(
      formatPiExplorerTxLink("https://explorer.example", undefined),
    ).toBeNull();
    expect(formatPiExplorerTxLink("https://explorer.example", "   ")).toBeNull();
  });
});
