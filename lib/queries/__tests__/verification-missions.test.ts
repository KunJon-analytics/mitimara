import { describe, expect, it, vi } from "vitest";

import {
  DISCOVERY_RADIUS_2KM_RING_K,
  getDiscoveryCells,
  getDistanceMeters,
  getPublicLocation,
} from "@/lib/geo/h3";
import { buildGeoWhereFilter, computeGeoBoundingBox } from "@/lib/queries/rules";
import { queryNearbyVerificationMissions } from "@/lib/queries/trees/missions";
import { verificationV2Config } from "@/config/rules";
import { lastArgs } from "./fixtures";

const USER_ID = "user-1";
const BASE = { latitude: 6.5244, longitude: 3.3792 };
const METERS_PER_DEGREE = 111_320;
const DEGREES_PER_RADIAN = 180 / Math.PI;

function offsetMeters(northMeters: number, eastMeters: number) {
  return {
    latitude: BASE.latitude + northMeters / METERS_PER_DEGREE,
    longitude:
      BASE.longitude +
      eastMeters /
        (METERS_PER_DEGREE * Math.cos(BASE.latitude / DEGREES_PER_RADIAN)),
  };
}

const CELLS = getDiscoveryCells(
  BASE.latitude,
  BASE.longitude,
  DISCOVERY_RADIUS_2KM_RING_K,
);

type FakeMilestone = {
  id: string;
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
  status?: string;
  verifications?: { id: string }[];
};

type FakeTree = {
  id: string;
  planterId: string;
  latitude: number;
  longitude: number;
  h3Res7: string | null;
  h3Res9: string | null;
  isPublicExactPin: boolean | null;
  status: string;
  archivedAt: Date | null;
  planter: { username: string; referrer: string | null };
  localBounty: { creatorId: string } | null;
  verifications: { id: string }[];
  verifierSkips: { id: string }[];
  milestones: FakeMilestone[];
};

function makeTree(overrides: Partial<FakeTree> = {}): FakeTree {
  const at = offsetMeters(80, 30);
  return {
    id: "tree-1",
    planterId: "planter-1",
    latitude: at.latitude,
    longitude: at.longitude,
    h3Res7: CELLS[1],
    h3Res9: null,
    isPublicExactPin: true,
    status: "ESTABLISHED",
    archivedAt: null,
    planter: { username: "planter1", referrer: null },
    localBounty: null,
    verifications: [],
    verifierSkips: [],
    milestones: [
      {
        id: "milestone-1",
        stage: "SURVIVAL_90D",
        status: "OPEN_LOCAL",
        verifications: [],
      },
    ],
    ...overrides,
  };
}

function createMissionsDb(input: {
  user?: {
    trustTier?: string;
    username?: string;
    referrer?: string | null;
  } | null;
  trees?: FakeTree[];
  milestoneVerifications?: {
    milestone: { tree: { planterId: string } };
  }[];
  treeVerifications?: {
    tree: { planterId: string };
  }[];
}) {
  return {
    user: {
      findUnique: vi.fn().mockResolvedValue(
        input.user === null
          ? null
          : {
              trustTier: input.user?.trustTier ?? "SEEDLING",
              username: input.user?.username ?? "alice",
              referrer: input.user?.referrer ?? null,
            },
      ),
    },
    tree: {
      findMany: vi.fn().mockResolvedValue(input.trees ?? []),
    },
    milestoneVerification: {
      findMany: vi
        .fn()
        .mockResolvedValue(input.milestoneVerifications ?? []),
    },
    treeVerification: {
      findMany: vi.fn().mockResolvedValue(input.treeVerifications ?? []),
    },
  };
}

describe("queryNearbyVerificationMissions", () => {
  it("uses Res-7 gridDisk cells, bbox guard, null-h3 fallback, and skip exclusion", async () => {
    const db = createMissionsDb({ trees: [] });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result).toEqual({
      eligible: true,
      missions: [],
      totalPendingTrees: 0,
    });

    const args = lastArgs(db.tree.findMany);
    // Prefilter box pads 0.5 km beyond the 2 km discovery radius for Res-9 spillover.
    const box = computeGeoBoundingBox(BASE.latitude, BASE.longitude, 2.5);

    expect(args.where).toMatchObject({
      archivedAt: null,
      status: { not: "FLAGGED" },
      planterId: { not: USER_ID },
      verifications: { none: { verifierId: USER_ID } },
      OR: [
        { localBountyId: null },
        { localBounty: { is: { creatorId: { not: USER_ID } } } },
      ],
    });
    expect(args.where.AND).toEqual(
      expect.arrayContaining([
        buildGeoWhereFilter(box),
        {
          OR: [{ h3Res7: { in: CELLS } }, { h3Res7: null }],
        },
        { verifierSkips: { none: { verifierId: USER_ID } } },
      ]),
    );
    expect(CELLS).toEqual(
      getDiscoveryCells(
        BASE.latitude,
        BASE.longitude,
        DISCOVERY_RADIUS_2KM_RING_K,
      ),
    );
  });

  it("prioritizes survival missions over planting, then higher pending count, then nearer distance", async () => {
    const highSurvivalAt = offsetMeters(1400, 0);
    const nearSurvivalAt = offsetMeters(100, 0);
    const farSurvivalAt = offsetMeters(600, 0);
    const plantingAt = offsetMeters(50, 0);

    const db = createMissionsDb({
      trees: [
        makeTree({
          id: "planting-only",
          h3Res7: CELLS[4],
          latitude: plantingAt.latitude,
          longitude: plantingAt.longitude,
          planterId: "planter-planting",
          planter: { username: "planter4", referrer: null },
          milestones: [
            {
              id: "m-plant",
              stage: "PLANTING",
              status: "OPEN_LOCAL",
              verifications: [],
            },
          ],
        }),
        makeTree({
          id: "far-survival",
          h3Res7: CELLS[3],
          latitude: farSurvivalAt.latitude,
          longitude: farSurvivalAt.longitude,
          planterId: "planter-far",
          planter: { username: "planter3", referrer: null },
          milestones: [
            {
              id: "m-far",
              stage: "SURVIVAL_90D",
              status: "OPEN_LOCAL",
              verifications: [],
            },
          ],
        }),
        makeTree({
          id: "high-survival",
          h3Res7: CELLS[2],
          latitude: highSurvivalAt.latitude,
          longitude: highSurvivalAt.longitude,
          planterId: "planter-high",
          planter: { username: "planter2", referrer: null },
          milestones: [
            {
              id: "m-high-90",
              stage: "SURVIVAL_90D",
              status: "OPEN_LOCAL",
              verifications: [],
            },
            {
              id: "m-high-365",
              stage: "SURVIVAL_365D",
              status: "OPEN_LOCAL",
              verifications: [],
            },
          ],
        }),
        makeTree({
          id: "near-survival",
          h3Res7: CELLS[1],
          latitude: nearSurvivalAt.latitude,
          longitude: nearSurvivalAt.longitude,
          planterId: "planter-near",
          planter: { username: "planter1", referrer: null },
          milestones: [
            {
              id: "m-near",
              stage: "SURVIVAL_90D",
              status: "OPEN_LOCAL",
              verifications: [],
            },
          ],
        }),
      ],
    });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result.eligible).toBe(true);
    expect(result.missions.map((mission) => mission.h3Res7)).toEqual([
      CELLS[2],
      CELLS[1],
      CELLS[3],
      CELLS[4],
    ]);
    expect(result.missions.map((mission) => mission.nextStageLabel)).toEqual([
      "1-Year Survival",
      "90-Day Survival",
      "90-Day Survival",
      "Day-0 Planting",
    ]);
    expect(result.missions[0]).toMatchObject({
      pendingSurvivalCount: 2,
      pendingPlantingCount: 0,
      totalPending: 2,
    });
    expect(result.missions[1]).toMatchObject({
      pendingSurvivalCount: 1,
      pendingPlantingCount: 0,
      totalPending: 1,
    });
    expect(result.missions[3]).toMatchObject({
      pendingSurvivalCount: 0,
      pendingPlantingCount: 1,
      totalPending: 1,
    });

    const nearDistance = getDistanceMeters(
      { lat: BASE.latitude, lng: BASE.longitude },
      {
        lat: nearSurvivalAt.latitude,
        lng: nearSurvivalAt.longitude,
      },
    );
    expect(result.missions[1].nearestDistanceMeters).toBe(
      Math.round(nearDistance),
    );
    expect(result.missions[1].nearestDistanceMeters).toBeLessThan(
      result.missions[2].nearestDistanceMeters,
    );
    expect(result.missions[2].nearestDistanceMeters).toBeLessThan(
      result.missions[0].nearestDistanceMeters,
    );
    expect(result.totalPendingTrees).toBe(5);
  });

  it("counts legacy verifying trees without milestones as planting pending", async () => {
    const at = offsetMeters(300, 0);
    const db = createMissionsDb({
      trees: [
        makeTree({
          id: "legacy-verifying",
          h3Res7: CELLS[2],
          latitude: at.latitude,
          longitude: at.longitude,
          planterId: "planter-legacy",
          planter: { username: "legacy", referrer: null },
          status: "VERIFYING",
          milestones: [],
        }),
      ],
    });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result.missions).toHaveLength(1);
    expect(result.missions[0]).toMatchObject({
      h3Res7: CELLS[2],
      pendingPlantingCount: 1,
      pendingSurvivalCount: 0,
      totalPending: 1,
      nextStageLabel: "Day-0 Planting",
    });
  });

  it("caps results at the top 5 mission cells while reporting total pending trees", async () => {
    const trees = Array.from({ length: 7 }, (_, index) => {
      const at = offsetMeters((index + 1) * 120, 0);
      return makeTree({
        id: `tree-${index}`,
        h3Res7: CELLS[index + 1],
        latitude: at.latitude,
        longitude: at.longitude,
        planterId: `planter-${index}`,
        planter: { username: `planter-${index}`, referrer: null },
        milestones: [
          {
            id: `m-${index}`,
            stage: "PLANTING" as const,
            status: "OPEN_LOCAL",
            verifications: [],
          },
        ],
      });
    });
    const db = createMissionsDb({ trees });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result.missions).toHaveLength(5);
    expect(result.totalPendingTrees).toBe(7);
  });

  it("excludes self-planted, skipped, referral-linked, pairwise-capped, bounty-owner, archived, flagged, and already-voted trees", async () => {
    const trapped = (id: string, cellIndex: number, overrides: Partial<FakeTree>) =>
      makeTree({
        id,
        h3Res7: CELLS[cellIndex],
        planterId: `planter-${id}`,
        planter: { username: `user-${id}`, referrer: null },
        ...overrides,
      });

    const db = createMissionsDb({
      user: { username: "alice", referrer: "bob" },
      trees: [
        trapped("self", 2, { planterId: USER_ID }),
        trapped("skipped", 3, { verifierSkips: [{ id: "skip-1" }] }),
        trapped("referral-out", 4, {
          planter: { username: "linked-out", referrer: "alice" },
        }),
        trapped("referral-in", 5, {
          planter: { username: "bob", referrer: null },
        }),
        trapped("pairwise-capped", 6, {
          planterId: "planter-capped",
          planter: { username: "capped", referrer: null },
        }),
        trapped("pairwise-allowed", 7, {
          planterId: "planter-allowed",
          planter: { username: "allowed", referrer: null },
        }),
        trapped("bounty-owner", 8, { localBounty: { creatorId: USER_ID } }),
        trapped("already-voted-legacy", 9, {
          verifications: [{ id: "legacy-vote" }],
        }),
        trapped("already-voted-milestone", 10, {
          milestones: [
            {
              id: "m-voted",
              stage: "SURVIVAL_90D",
              status: "OPEN_LOCAL",
              verifications: [{ id: "milestone-vote" }],
            },
          ],
        }),
        trapped("archived", 11, { archivedAt: new Date("2026-12-01") }),
        trapped("flagged", 12, { status: "FLAGGED" }),
      ],
      milestoneVerifications: [
        { milestone: { tree: { planterId: "planter-capped" } } },
      ],
      treeVerifications: [
        { tree: { planterId: "planter-capped" } },
        { tree: { planterId: "planter-capped" } },
        { tree: { planterId: "planter-allowed" } },
        { tree: { planterId: "planter-allowed" } },
      ],
    });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(verificationV2Config.maxPairwiseVerifications30d).toBe(3);
    expect(result.missions).toHaveLength(1);
    expect(result.missions[0].h3Res7).toBe(CELLS[7]);
    expect(result.missions[0].totalPending).toBe(1);
    expect(result.totalPendingTrees).toBe(1);
  });

  it("returns eligible:false with empty missions for RESTRICTED users", async () => {
    const db = createMissionsDb({
      user: { trustTier: "RESTRICTED" },
      trees: [makeTree()],
    });

    await expect(
      queryNearbyVerificationMissions(
        db,
        USER_ID,
        BASE.latitude,
        BASE.longitude,
      ),
    ).resolves.toEqual({
      eligible: false,
      restrictionReason: "restricted_tier",
      missions: [],
      totalPendingTrees: 0,
    });

    expect(db.tree.findMany).not.toHaveBeenCalled();
    expect(db.milestoneVerification.findMany).not.toHaveBeenCalled();
    expect(db.treeVerification.findMany).not.toHaveBeenCalled();
  });

  it("computes nearestDistanceMeters from the Res-9 public centroid instead of raw private coordinates", async () => {
    const rawAt = offsetMeters(150, 0);
    const privateLocation = getPublicLocation({
      latitude: rawAt.latitude,
      longitude: rawAt.longitude,
      isPublicExactPin: false,
    });
    const rawToCentroidMeters = getDistanceMeters(
      { lat: rawAt.latitude, lng: rawAt.longitude },
      { lat: privateLocation.latitude, lng: privateLocation.longitude },
    );
    expect(rawToCentroidMeters).toBeGreaterThan(100);
    expect(rawToCentroidMeters).toBeLessThan(150);

    const rawDistance = getDistanceMeters(
      { lat: BASE.latitude, lng: BASE.longitude },
      { lat: rawAt.latitude, lng: rawAt.longitude },
    );
    const centroidDistance = getDistanceMeters(
      { lat: BASE.latitude, lng: BASE.longitude },
      { lat: privateLocation.latitude, lng: privateLocation.longitude },
    );
    expect(Math.round(rawDistance)).not.toBe(Math.round(centroidDistance));

    const db = createMissionsDb({
      trees: [
        makeTree({
          id: "private-tree",
          latitude: rawAt.latitude,
          longitude: rawAt.longitude,
          h3Res7: CELLS[2],
          h3Res9: privateLocation.h3Res9,
          isPublicExactPin: false,
          planterId: "planter-private",
          planter: { username: "privateplanter", referrer: null },
        }),
      ],
    });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result.missions).toHaveLength(1);
    expect(result.missions[0].nearestDistanceMeters).toBe(
      Math.round(centroidDistance),
    );
    expect(result.missions[0].nearestDistanceMeters).not.toBe(
      Math.round(rawDistance),
    );

    const args = lastArgs(db.tree.findMany);
    expect(args.select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });

    // DB bounding box must pad beyond 2 km so raw private coordinates near the
    // Res-9 hex edge cannot act as a box-boundary presence oracle.
    const whereAnd = (args.where as { AND: Record<string, unknown>[] }).AND;
    const geoClause = whereAnd.find(
      (clause) => "latitude" in clause && "longitude" in clause,
    ) as { latitude: { gte: number; lte: number } } | undefined;
    expect(geoClause).toBeDefined();
    const latSpanDegrees = geoClause!.latitude.lte - geoClause!.latitude.gte;
    // 2.0 km unpadded is ~0.036 deg full span; 2.5 km padded is ~0.045 deg.
    expect(latSpanDegrees).toBeGreaterThan(0.044);
  });

  it("never exposes raw tree latitude or longitude in mission DTOs", async () => {
    const rawTreeLat = 6.5250123;
    const rawTreeLng = 3.3798123;
    const db = createMissionsDb({
      trees: [
        makeTree({
          id: "raw-tree",
          latitude: rawTreeLat,
          longitude: rawTreeLng,
          h3Res7: CELLS[2],
        }),
      ],
    });

    const result = await queryNearbyVerificationMissions(
      db,
      USER_ID,
      BASE.latitude,
      BASE.longitude,
    );

    expect(result.missions).toHaveLength(1);
    const mission = result.missions[0];
    expect(Object.keys(mission).sort()).toEqual(
      [
        "h3Res7",
        "zoneCode",
        "pendingPlantingCount",
        "pendingSurvivalCount",
        "totalPending",
        "nearestDistanceMeters",
        "nextStageLabel",
      ].sort(),
    );
    expect(mission).not.toHaveProperty("latitude");
    expect(mission).not.toHaveProperty("longitude");

    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/latitude|longitude/i);
    expect(serialized).not.toContain(String(rawTreeLat));
    expect(serialized).not.toContain(String(rawTreeLng));
  });
});
