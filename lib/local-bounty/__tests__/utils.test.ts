import { describe, expect, it } from "vitest";

import { getUserRewards, isWithinEvent } from "@/lib/local-bounty/utils";

describe("isWithinEvent", () => {
  it("reports inside radius at a distance of zero", () => {
    const result = isWithinEvent({
      eventLat: 6.5244,
      eventLng: 3.3792,
      eventRadius: 1,
      userLat: 6.5244,
      userLng: 3.3792,
    });

    expect(result.distanceFromEvent).toBe(0);
    expect(result.withinEvent).toBe(true);
  });

  it("reports inside radius for a point within the event radius", () => {
    const result = isWithinEvent({
      eventLat: 6.5244,
      eventLng: 3.3792,
      eventRadius: 5,
      userLat: 6.529,
      userLng: 3.3792,
    });

    expect(result.distanceFromEvent).toBe(0);
    expect(result.withinEvent).toBe(true);
  });

  it("reports outside radius for a point beyond the event radius", () => {
    const result = isWithinEvent({
      eventLat: 6.5244,
      eventLng: 3.3792,
      eventRadius: 1,
      userLat: 6.6,
      userLng: 3.3792,
    });

    expect(result.distanceFromEvent).toBeGreaterThan(0);
    expect(result.withinEvent).toBe(false);
  });

  it("handles exact identical coordinates", () => {
    const result = isWithinEvent({
      eventLat: 0,
      eventLng: 0,
      eventRadius: 0,
      userLat: 0,
      userLng: 0,
    });

    expect(result.distanceFromEventCenter).toBe(0);
    expect(result.distanceFromEvent).toBe(0);
    expect(result.withinEvent).toBe(true);
  });
});

const NOW = new Date("2026-12-21T12:00:00.000Z");

const baseParams = {
  bountyRewards: [{ treesPlanted: 1, treesVerified: 2 }],
  totalBounty: 100,
  bountyClaimed: 0,
  endDate: new Date(NOW.getTime()),
  userTreesPlanted: 1,
  userTreesVerified: 1,
  now: NOW,
};

describe("getUserRewards", () => {
  it("returns 0 while the event end date is in the future", () => {
    const result = getUserRewards({
      ...baseParams,
      endDate: new Date(NOW.getTime() + 1),
    });

    expect(result).toBe(0);
  });

  it("treats endDate equal to now as claimable", () => {
    const result = getUserRewards({
      ...baseParams,
      endDate: new Date(NOW.getTime()),
    });

    expect(result).toBe(80);
  });

  it("returns 0 when the bounty pool is fully claimed or over-claimed", () => {
    expect(
      getUserRewards({ ...baseParams, bountyClaimed: 100 }),
    ).toBe(0);
    expect(
      getUserRewards({ ...baseParams, bountyClaimed: 150 }),
    ).toBe(0);
  });

  it("returns 0 (not NaN) when bountyRewards is empty", () => {
    const result = getUserRewards({
      ...baseParams,
      bountyRewards: [],
    });

    expect(result).toBe(0);
    expect(Number.isNaN(result)).toBe(false);
  });

  it("returns 0 (not NaN) when all total counts are zero", () => {
    const result = getUserRewards({
      ...baseParams,
      bountyRewards: [{ treesPlanted: 0, treesVerified: 0 }],
    });

    expect(result).toBe(0);
    expect(Number.isNaN(result)).toBe(false);
  });

  it("returns 0 when the user has no planting or verification shares", () => {
    const result = getUserRewards({
      ...baseParams,
      userTreesPlanted: 0,
      userTreesVerified: 0,
    });

    expect(result).toBe(0);
  });

  it("computes exact weighted planter + verifier share of unclaimed Pi", () => {
    // Total shares: 1 planted * 6 + 2 verified * 2 = 10
    // User shares: 1 planted * 6 + 1 verified * 2 = 8
    // Unclaimed: 100 => (100 / 10) * 8 = 80
    const result = getUserRewards(baseParams);

    expect(result).toBe(80);
  });
});
