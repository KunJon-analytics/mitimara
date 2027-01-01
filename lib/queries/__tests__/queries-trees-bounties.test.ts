import { describe, expect, it, vi } from "vitest";

import { getPublicLocation } from "@/lib/geo/h3";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules/bounty-finality";
import { EDITABLE_TREE_STATUSES } from "@/lib/trees/rules";
import {
  BOUNTY_CARD_SELECT,
  LOCAL_BOUNTY_SUMMARY_SELECT,
  queryActiveBountyContests,
  queryActiveContest,
  queryBountiesByCreator,
  queryBountyHuntById,
  queryDraftBountiesByCreator,
  queryOpenBountyContests,
} from "@/lib/queries/bounties";
import {
  deriveTreeVerificationBadge,
  mergeTreeVerifications,
  queryNearbyTree,
  queryPublicTreeSitemapItems,
  queryRecentVerifiedTrees,
  queryTreeById,
  queryTreeCode,
  queryTreeForReport,
  queryTrees,
  queryTreesAwaitingVerification,
  queryTreesPage,
} from "@/lib/queries/trees";
import { buildPublicListingOrFilter, MAX_TREES_LIMIT } from "@/lib/queries/trees/shared";
import { createFakeDb, lastArgs } from "./fixtures";

describe("deriveTreeVerificationBadge", () => {
  it("ignores unverified milestone statuses when deriving proof tiers", () => {
    for (const status of ["AWAITING_EVIDENCE", "OPEN_LOCAL"]) {
      expect(
        deriveTreeVerificationBadge(
          "ESTABLISHED",
          [
            { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
            { stage: "SURVIVAL_90D", status },
          ],
          true,
        ),
        status,
      ).toBe("Planted");
    }

    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [
          { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_365D", status: "AWAITING_EVIDENCE" },
        ],
        true,
      ),
    ).toBe("90-Day Proven");
  });

  it("returns null for unverified-only milestones and only applies legacy fallback to matured authentic trees", () => {
    expect(
      deriveTreeVerificationBadge(
        "PLANTED",
        [{ stage: "PLANTING", status: "AWAITING_EVIDENCE" }],
        false,
      ),
    ).toBeNull();
    expect(
      deriveTreeVerificationBadge(
        "MATURED",
        [{ stage: "PLANTING", status: "AWAITING_EVIDENCE" }],
        true,
      ),
    ).toBe("Legacy Verified");
    expect(
      deriveTreeVerificationBadge(
        "MATURED",
        [{ stage: "PLANTING", status: "AWAITING_EVIDENCE" }],
        false,
      ),
    ).toBeNull();
  });

  it("exposes failed and missed survival badges and falls through unsettled stages", () => {
    const planted = {
      stage: "PLANTING",
      status: "VERIFIED_AUTHENTIC",
    };
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [planted, { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" }],
        true,
      ),
    ).toBe("90-Day Failed");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [planted, { stage: "SURVIVAL_90D", status: "EXPIRED_DEAD" }],
        true,
      ),
    ).toBe("90-Day Missed");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [
          planted,
          { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_365D", status: "VERIFIED_FAKE" },
        ],
        true,
      ),
    ).toBe("1-Year Failed");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [
          planted,
          { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_365D", status: "EXPIRED_DEAD" },
        ],
        true,
      ),
    ).toBe("1-Year Missed");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [planted, { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" }],
        true,
      ),
    ).toBe("90-Day Proven");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [
          planted,
          { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
        ],
        true,
      ),
    ).toBe("1-Year Proven");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [
          planted,
          { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_365D", status: "OPEN_JURY" },
        ],
        true,
      ),
    ).toBe("90-Day Proven");
    expect(
      deriveTreeVerificationBadge(
        "ESTABLISHED",
        [planted, { stage: "SURVIVAL_90D", status: "ERROR_STATUS" }],
        true,
      ),
    ).toBe("Planted");
  });

  it("uses stage precedence regardless of milestone array order", () => {
    const planting = {
      stage: "PLANTING",
      status: "VERIFIED_AUTHENTIC",
    };
    const ninety = {
      stage: "SURVIVAL_90D",
      status: "VERIFIED_AUTHENTIC",
    };
    const yearFake = {
      stage: "SURVIVAL_365D",
      status: "VERIFIED_FAKE",
    };
    const yearProven = {
      stage: "SURVIVAL_365D",
      status: "VERIFIED_AUTHENTIC",
    };
    const ninetyFake = {
      stage: "SURVIVAL_90D",
      status: "VERIFIED_FAKE",
    };

    const stageOrders = [
      [planting, ninety, yearFake],
      [yearFake, ninety, planting],
      [ninety, planting, yearFake],
    ];
    for (const milestones of stageOrders) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("1-Year Failed");
    }

    for (const milestones of [
      [planting, ninety, yearProven],
      [yearProven, ninety, planting],
    ]) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("1-Year Proven");
    }

    for (const milestones of [
      [planting, ninetyFake],
      [ninetyFake, planting],
    ]) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("90-Day Failed");
    }

    for (const milestones of [
      [planting, ninety],
      [ninety, planting],
    ]) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("90-Day Proven");
    }

    const yearPending = {
      stage: "SURVIVAL_365D",
      status: "AWAITING_EVIDENCE",
    };
    for (const milestones of [
      [planting, ninety, yearPending],
      [yearPending, ninety, planting],
    ]) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("90-Day Proven");
    }

    for (const milestones of [
      [
        { stage: "SURVIVAL_365D", status: "VERIFIED_FAKE" },
        { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
      ],
      [
        { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
        { stage: "SURVIVAL_365D", status: "VERIFIED_FAKE" },
      ],
    ]) {
      expect(
        deriveTreeVerificationBadge("ESTABLISHED", milestones, true),
      ).toBe("1-Year Proven");
    }
  });
});

describe("queryTrees", () => {
  it("selects map fields without verifications and maps status filters", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryTrees(db, { status: "VERIFYING", sortBy: "newest" });
    let args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      OR: buildPublicListingOrFilter(),
      AND: [
        {
          OR: [
            { status: { in: ["LISTED", "VERIFYING"] } },
            {
              milestones: {
                some: {
                  status: {
                    in: [
                      "OPEN_LOCAL",
                      "OPEN_JURY",
                      "AI_SCREENING",
                      "AI_PENDING_RETRY",
                    ],
                  },
                },
              },
            },
          ],
        },
      ],
    });
    expect(args.select).toMatchObject({
      id: true,
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      status: true,
      isAuthentic: true,
      createdAt: true,
      planter: { select: { username: true } },
      milestones: {
        where: {
          status: {
            in: [
              "VERIFIED_AUTHENTIC",
              "VERIFIED_FAKE",
              "EXPIRED_DEAD",
              "OPEN_LOCAL",
              "OPEN_JURY",
              "AI_SCREENING",
              "AI_PENDING_RETRY",
            ],
          },
        },
        select: {
          stage: true,
          status: true,
          legacyGrandfathered: true,
        },
      },
    });
    expect(args.select).not.toHaveProperty("verifications");
    expect(args.orderBy).toEqual({ createdAt: "desc" });

    await queryTrees(db, { status: "MATURED" });
    args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      OR: buildPublicListingOrFilter(),
      AND: [
        {
          OR: [
            {
              milestones: {
                some: { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
              },
            },
            {
              status: { in: ["ESTABLISHED", "MATURED"] },
              isAuthentic: true,
            },
          ],
        },
      ],
    });

    await queryTrees(db, {});
    args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      OR: [
        { status: { in: ["LISTED", "VERIFYING"] } },
        { status: { in: ["ESTABLISHED", "MATURED"] }, isAuthentic: true },
      ],
    });
  });

  it("maps verified milestone badges on tree map rows", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      {
        id: "t1",
        latitude: 0,
        longitude: 0,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [{ stage: "PLANTING", legacyGrandfathered: false }],
      },
      {
        id: "t2",
        latitude: 0,
        longitude: 0,
        status: "MATURED",
        isAuthentic: true,
        milestones: [],
      },
    ]);
    const result = await queryTrees(db);
    expect(result.find((tree) => tree.id === "t1")?.verificationBadge).toBe(
      "Planted",
    );
    expect(result.find((tree) => tree.id === "t2")?.verificationBadge).toBe(
      "Legacy Verified",
    );
  });

  it("applies a bounding box at (0, 0) and sorts by distance", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      { id: "far", latitude: 1, longitude: 0 },
      { id: "near", latitude: 0.001, longitude: 0 },
    ]);

    const result = await queryTrees(db, {
      latitude: 0,
      longitude: 0,
      radius: 10,
      sortBy: "distance",
    });
    const args = lastArgs(db.tree.findMany);

    expect(args.where.latitude).toEqual({
      gte: expect.any(Number),
      lte: expect.any(Number),
    });
    expect(args.where.longitude).toEqual({
      gte: expect.any(Number),
      lte: expect.any(Number),
    });
    expect(args.orderBy).toEqual({ createdAt: "desc" });
    expect(result.map((tree) => tree.id)).toEqual(["near"]);
    expect(result[0].distance).toEqual(expect.any(Number));
  });

  it("returns [] without querying when valid coordinates have negative or NaN radius", async () => {
    const db = createFakeDb();

    await expect(
      queryTrees(db, { latitude: 0, longitude: 0, radius: -1 }),
    ).resolves.toEqual([]);
    await expect(
      queryTrees(db, { latitude: 0, longitude: 0, radius: NaN }),
    ).resolves.toEqual([]);
    expect(db.tree.findMany).not.toHaveBeenCalled();
  });

  it("maps enriched map fields into clean DTOs without leaking raw relations", async () => {
    const db = createFakeDb();
    const createdAt = new Date("2026-12-20T00:00:00.000Z");
    db.tree.findMany.mockResolvedValue([
      {
        id: "t-enriched",
        latitude: -1.29,
        longitude: 36.82,
        status: "ESTABLISHED",
        isAuthentic: true,
        createdAt,
        speciesName: "Oak",
        planter: { username: "alice" },
        mediaEvidence: [{ url: "https://res.cloudinary.com/demo/image/upload/v1/tree.jpg" }],
        localBounty: { id: "b1", title: "Nairobi Green Belt" },
        _count: { verifications: 3 },
        milestones: [{ stage: "PLANTING", legacyGrandfathered: false }],
      },
      {
        id: "t-bare",
        latitude: 0,
        longitude: 0,
        status: "LISTED",
        isAuthentic: false,
        createdAt,
        planter: { username: "bob" },
        speciesName: null,
        mediaEvidence: [],
        localBounty: null,
        _count: { verifications: 0 },
        milestones: [],
      },
    ]);

    const result = await queryTrees(db);
    const enriched = result.find((tree) => tree.id === "t-enriched");
    const bare = result.find((tree) => tree.id === "t-bare");

    expect(enriched).toMatchObject({
      id: "t-enriched",
      speciesName: "Oak",
      thumbnailUrl: "https://res.cloudinary.com/demo/image/upload/v1/tree.jpg",
      verificationCount: 3,
      localBounty: { id: "b1", title: "Nairobi Green Belt" },
      verificationBadge: "Planted",
      createdAt,
      planter: { username: "alice" },
    });
    expect(enriched).not.toHaveProperty("mediaEvidence");
    expect(enriched).not.toHaveProperty("_count");
    expect(enriched).not.toHaveProperty("milestones");

    expect(bare).toMatchObject({
      id: "t-bare",
      speciesName: null,
      thumbnailUrl: null,
      verificationCount: 0,
      localBounty: null,
    });

    const args = lastArgs(db.tree.findMany);
    expect(args.select).toMatchObject({
      speciesName: true,
      mediaEvidence: {
        where: { type: "IMAGE" },
        select: { url: true },
        take: 1,
      },
      localBounty: { select: { id: true, title: true } },
      _count: { select: { verifications: true } },
    });
    expect(args.select).not.toHaveProperty("verifications");
  });

  it("adds case-insensitive AND search filters for non-empty queries and omits them for blank queries", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryTrees(db, { query: "  @Alice  " });
    let args = lastArgs(db.tree.findMany);
    expect(args.where.AND).toEqual([
      {
        OR: [
          { speciesName: { contains: "@Alice", mode: "insensitive" } },
          { planter: { username: { contains: "Alice", mode: "insensitive" } } },
          { id: { contains: "Alice", mode: "insensitive" } },
          {
            localBounty: {
              is: { title: { contains: "@Alice", mode: "insensitive" } },
            },
          },
        ],
      },
    ]);

    await queryTrees(db, { query: "  Oak  " });
    args = lastArgs(db.tree.findMany);
    expect(args.where.AND).toEqual([
      {
        OR: [
          { speciesName: { contains: "Oak", mode: "insensitive" } },
          { planter: { username: { contains: "Oak", mode: "insensitive" } } },
          { id: { contains: "Oak", mode: "insensitive" } },
          {
            localBounty: {
              is: { title: { contains: "Oak", mode: "insensitive" } },
            },
          },
        ],
      },
    ]);

    await queryTrees(db, { query: "   " });
    args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      OR: [
        { status: { in: ["LISTED", "VERIFYING"] } },
        { status: { in: ["ESTABLISHED", "MATURED"] }, isAuthentic: true },
      ],
    });
    expect(args.where).not.toHaveProperty("AND");
  });

  it("maps Living Grid stage filters to public-listing Prisma clauses", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryTrees(db, { stage: "needs_check" });
    let where = lastArgs(db.tree.findMany).where as Record<string, unknown>;
    expect(where.OR).toEqual(buildPublicListingOrFilter());
    expect(where.AND).toEqual([
      {
        OR: [
          { status: { in: ["LISTED", "VERIFYING"] } },
          {
            milestones: {
              some: {
                status: {
                  in: [
                    "OPEN_LOCAL",
                    "OPEN_JURY",
                    "AI_SCREENING",
                    "AI_PENDING_RETRY",
                  ],
                },
              },
            },
          },
        ],
      },
    ]);

    await queryTrees(db, { stage: "confirmed_planting" });
    where = lastArgs(db.tree.findMany).where as Record<string, unknown>;
    expect(where.OR).toEqual(buildPublicListingOrFilter());
    expect(where.AND).toEqual([
      {
        OR: [
          {
            milestones: {
              some: { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
            },
          },
          {
            status: { in: ["ESTABLISHED", "MATURED"] },
            isAuthentic: true,
          },
        ],
      },
    ]);

    await queryTrees(db, { stage: "survived_90d" });
    where = lastArgs(db.tree.findMany).where as Record<string, unknown>;
    expect(where.OR).toEqual(buildPublicListingOrFilter());
    expect(where.AND).toEqual([
      {
        milestones: {
          some: { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
        },
      },
    ]);

    await queryTrees(db, { stage: "survived_365d" });
    where = lastArgs(db.tree.findMany).where as Record<string, unknown>;
    expect(where.OR).toEqual(buildPublicListingOrFilter());
    expect(where.AND).toEqual([
      {
        milestones: {
          some: { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
        },
      },
    ]);
  });

  it("filters active funded bounties and time ranges with the supplied now", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);
    const now = new Date("2027-01-15T12:00:00.000Z");

    await queryTrees(db, {
      activeBountiesOnly: true,
      timeRange: "30d",
      now,
    });
    const where = lastArgs(db.tree.findMany).where as {
      AND: unknown[];
    };
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          localBounty: {
            is: {
              paymentId: { not: null },
              startDate: { lte: now },
              endDate: { gte: now },
            },
          },
        },
        {
          createdAt: {
            gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      ]),
    );

    await queryTrees(db, { timeRange: "90d", now });
    expect(
      (lastArgs(db.tree.findMany).where as { AND: unknown[] }).AND,
    ).toContainEqual({
      createdAt: {
        gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000),
      },
    });

    await queryTrees(db, { timeRange: "1y", now });
    expect(
      (lastArgs(db.tree.findMany).where as { AND: unknown[] }).AND,
    ).toContainEqual({
      createdAt: {
        gte: new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000),
      },
    });

    await queryTrees(db, { timeRange: "all", now });
    const allWhere = lastArgs(db.tree.findMany).where as Record<
      string,
      unknown
    >;
    expect(allWhere).not.toHaveProperty("AND");
    expect(allWhere).not.toHaveProperty("createdAt");
  });

  it("paginates non-location queries with DB skip/take and exact hasMore", async () => {
    const db = createFakeDb();
    const makeRow = (id: string) => ({
      id,
      latitude: 6.5244,
      longitude: 3.3792,
      h3Res9: null,
      isPublicExactPin: false,
      status: "LISTED" as const,
      isAuthentic: false,
      createdAt: new Date("2026-12-20T00:00:00.000Z"),
      planter: { username: "alice" },
      milestones: [],
    });
    db.tree.count.mockResolvedValue(3);

    db.tree.findMany.mockResolvedValue([
      makeRow("t1"),
      makeRow("t2"),
      makeRow("t3"),
    ]);
    const first = await queryTreesPage(db, { limit: 2, offset: 0 });
    expect(first.trees.map((tree) => tree.id)).toEqual(["t1", "t2"]);
    expect(first.hasMore).toBe(true);
    expect(first.nextOffset).toBe(2);
    expect(first.totalMatching).toBe(3);
    let args = lastArgs(db.tree.findMany);
    expect(args.take).toBe(3);
    expect(args).not.toHaveProperty("skip");

    db.tree.findMany.mockResolvedValue([makeRow("t3")]);
    const second = await queryTreesPage(db, { limit: 2, offset: 2 });
    expect(second.trees.map((tree) => tree.id)).toEqual(["t3"]);
    expect(second.hasMore).toBe(false);
    expect(second.nextOffset).toBe(3);
    args = lastArgs(db.tree.findMany);
    expect(args.take).toBe(3);
    expect(args.skip).toBe(2);
  });

  it("filters, sorts by distance, then slices paginated location queries without DB skip", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      { id: "far", latitude: 0.5, longitude: 0 },
      { id: "near", latitude: 0.001, longitude: 0 },
      { id: "mid", latitude: 0.01, longitude: 0 },
      { id: "too-far", latitude: 1, longitude: 0 },
    ]);

    const page = await queryTreesPage(db, {
      latitude: 0,
      longitude: 0,
      radius: 100,
      sortBy: "distance",
      limit: 1,
      offset: 1,
    });

    expect(page.trees.map((tree) => tree.id)).toEqual(["mid"]);
    expect(page.totalMatching).toBe(3);
    expect(page.hasMore).toBe(true);
    expect(page.nextOffset).toBe(2);
    const args = lastArgs(db.tree.findMany);
    expect(args).not.toHaveProperty("skip");
    expect(args.take).toBe(MAX_TREES_LIMIT);

    const lastPage = await queryTreesPage(db, {
      latitude: 0,
      longitude: 0,
      radius: 100,
      sortBy: "distance",
      limit: 1,
      offset: 2,
    });
    expect(lastPage.trees.map((tree) => tree.id)).toEqual(["far"]);
    expect(lastPage.hasMore).toBe(false);
    expect(lastPage.nextOffset).toBe(3);
  });
});

describe("queryNearbyTree", () => {
  it("returns null without querying for invalid coordinates", async () => {
    const db = createFakeDb();

    expect(await queryNearbyTree(db, "u1", NaN, 0)).toBeNull();
    expect(db.tree.findMany).not.toHaveBeenCalled();
  });

  it("filters nearby candidates and returns the first FIFO match", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      { id: "far", latitude: 1, longitude: 0 },
      { id: "near", latitude: 0, longitude: 0 },
    ]);

    const result = await queryNearbyTree(db, "u1", 0, 0);
    const args = lastArgs(db.tree.findMany);

    expect(result?.id).toBe("near");
    expect(args.where).toMatchObject({
      archivedAt: null,
      planterId: { not: "u1" },
      verifications: { none: { verifierId: "u1" } },
      milestones: { some: { status: "OPEN_LOCAL" } },
    });
    expect(args.where.OR).toEqual([
      { localBountyId: null },
      { localBounty: { is: { creatorId: { not: "u1" } } } },
    ]);
    expect(args.where.status).toEqual({ not: "FLAGGED" });
    expect(args.select).not.toHaveProperty("verifications");
    expect(args.select).not.toHaveProperty("planter");
    expect(args.select).toMatchObject({
      milestones: {
        where: { status: "OPEN_LOCAL" },
        select: { id: true, stage: true },
      },
    });
    const clauses = args.where.AND as Array<Record<string, unknown>>;
    expect(clauses[0]).toMatchObject({
      latitude: {
        gte: expect.any(Number),
        lte: expect.any(Number),
      },
      longitude: {
        gte: expect.any(Number),
        lte: expect.any(Number),
      },
    });
    const spatialClause = clauses[1] as {
      OR: Array<Record<string, unknown>>;
    };
    expect(spatialClause.OR[1]).toEqual({ h3Res7: null });
    expect(args.orderBy).toEqual({ createdAt: "asc" });
  });

  it("excludes trees that belong to a bounty created by the caller", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryNearbyTree(db, "creator-1", 0, 0);

    const args = lastArgs(db.tree.findMany);
    expect(args.where.OR).toEqual([
      { localBountyId: null },
      { localBounty: { is: { creatorId: { not: "creator-1" } } } },
    ]);
  });

  it("catches rejected queries and returns null", async () => {
    const db = createFakeDb();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findMany.mockRejectedValue(new Error("boom"));

    expect(await queryNearbyTree(db, "u1", 0, 0)).toBeNull();
    errorSpy.mockRestore();
  });
});

describe("tree single and list queries", () => {
  it("queryTreeById filters by id and archivedAt and maps the pending report", async () => {
    const db = createFakeDb();
    const latitude = 6.524379;
    const longitude = 3.379206;
    const publicLocation = getPublicLocation({
      latitude,
      longitude,
      isPublicExactPin: false,
    });
    db.tree.findUnique.mockResolvedValue({
      id: "t1",
      latitude,
      longitude,
      h3Res9: publicLocation.h3Res9,
      isPublicExactPin: false,
      reports: [{ id: "report-1" }],
    });

    await expect(queryTreeById(db, "t1")).resolves.toEqual({
      id: "t1",
      latitude: publicLocation.latitude,
      longitude: publicLocation.longitude,
      h3Res9: publicLocation.h3Res9,
      zoneCode: publicLocation.zoneCode,
      isPublicExactPin: false,
      publicHexBoundary: publicLocation.hexBoundary,
      countryCode: null,
      report: { id: "report-1" },
    });
    const args = lastArgs(db.tree.findUnique);
    expect(args.where).toEqual({
      id: "t1",
      archivedAt: null,
    });
    expect(args.select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
      countryCode: true,
    });
    expect(args.select.reports).toEqual({
      where: { status: "PENDING" },
      select: { id: true },
      take: 1,
    });
    expect(args.select.mediaEvidence).toEqual({
      select: { id: true, type: true, url: true, milestoneId: true },
    });
    expect(args.select.planter).toEqual({
      select: { id: true, username: true, supporterUntil: true },
    });
    expect(args.select.milestones.select).toMatchObject({
      rejectedAt: true,
      escalatedJuryAt: true,
      _count: { select: { verifications: true } },
    });
  });

  it("queryTreeById merges settled milestone verifications with legacy votes and never surfaces open-milestone verifications", async () => {
    const db = createFakeDb();
    const createdAt = new Date("2026-12-20T00:00:00.000Z");
    db.tree.findUnique.mockResolvedValue({
      id: "t1",
      latitude: 6.524379,
      longitude: 3.379206,
      h3Res9: null,
      isPublicExactPin: false,
      verifications: [
        {
          id: "legacy-1",
          createdAt,
          rewardClaimed: false,
          verifier: { username: "alice" },
        },
      ],
      milestones: [
        {
          id: "m-local",
          status: "OPEN_LOCAL",
          _count: { verifications: 1 },
          verifications: [
            {
              id: "mv-local",
              createdAt,
              rewardSettled: false,
              verifier: { username: "local-user" },
            },
          ],
        },
        {
          id: "m-jury",
          status: "OPEN_JURY",
          _count: { verifications: 1 },
          verifications: [
            {
              id: "mv-jury",
              createdAt,
              rewardSettled: false,
              verifier: { username: "jury-user" },
            },
          ],
        },
        {
          id: "m-fake",
          status: "VERIFIED_FAKE",
          _count: { verifications: 2 },
          verifications: [
            {
              id: "mv-duplicate",
              createdAt,
              rewardSettled: true,
              verifier: { username: "alice" },
            },
            {
              id: "mv-bob",
              createdAt,
              rewardSettled: true,
              verifier: { username: "bob" },
            },
          ],
        },
        {
          id: "m-auth",
          status: "VERIFIED_AUTHENTIC",
          _count: { verifications: 1 },
          verifications: [
            {
              id: "mv-carol",
              createdAt,
              rewardSettled: true,
              verifier: { username: "carol" },
            },
          ],
        },
      ],
      reports: [],
    });

    const result = await queryTreeById(db, "t1");
    expect(result?.verifications.map((verification) => verification.id)).toEqual(
      ["legacy-1", "mv-bob", "mv-carol"],
    );
    expect(
      result?.verifications.find((verification) => verification.id === "mv-bob"),
    ).toMatchObject({ rewardClaimed: true, createdAt });
    const openMilestone = result?.milestones.find(
      (milestone) => milestone.id === "m-local",
    );
    expect(openMilestone).toBeDefined();
    expect(openMilestone).toMatchObject({ verificationCount: 1 });
    expect("verifications" in (openMilestone as object)).toBe(false);
    expect("_count" in (openMilestone as object)).toBe(false);
    const juryMilestone = result?.milestones.find(
      (milestone) => milestone.id === "m-jury",
    );
    expect(juryMilestone).toMatchObject({ verificationCount: 1 });
    expect("verifications" in (juryMilestone as object)).toBe(false);
    expect("_count" in (juryMilestone as object)).toBe(false);

    const args = lastArgs(db.tree.findUnique);
    expect(args.select.milestones.select._count).toEqual({
      select: { verifications: true },
    });
    expect(args.select.milestones.select.verifications).toMatchObject({
      where: {
        milestone: {
          status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
        },
      },
      select: {
        id: true,
        createdAt: true,
        rewardSettled: true,
        verifier: { select: { username: true } },
      },
    });
  });

  it("mergeTreeVerifications deduplicates settled milestone votes by username and ignores open milestones", () => {
    const createdAt = new Date("2026-12-20T00:00:00.000Z");
    const merged = mergeTreeVerifications({
      verifications: [
        {
          id: "legacy-1",
          createdAt,
          rewardClaimed: false,
          verifier: { username: "alice" },
        },
      ],
      milestones: [
        {
          status: "OPEN_LOCAL",
          verifications: [
            {
              id: "mv-open",
              createdAt,
              rewardSettled: false,
              verifier: { username: "open-user" },
            },
          ],
        },
        {
          status: "VERIFIED_FAKE",
          verifications: [
            {
              id: "mv-duplicate",
              createdAt,
              rewardSettled: true,
              verifier: { username: "alice" },
            },
            {
              id: "mv-dave",
              createdAt,
              rewardSettled: true,
              verifier: { username: "dave" },
            },
          ],
        },
      ],
    });
    expect(merged.map((verification) => verification.id)).toEqual([
      "legacy-1",
      "mv-dave",
    ]);
  });

  it("queryTreeForReport includes milestone targets and verification verifier ids", async () => {
    const db = createFakeDb();
    const verifiedAt = new Date("2026-12-20T00:00:00.000Z");
    const latitude = 6.524379;
    const longitude = 3.379206;
    const publicLocation = getPublicLocation({
      latitude,
      longitude,
      isPublicExactPin: false,
    });
    db.tree.findUnique.mockResolvedValue({
      id: "t1",
      latitude,
      longitude,
      h3Res9: publicLocation.h3Res9,
      isPublicExactPin: false,
      verifications: [{ verifierId: "legacy-verifier" }],
      milestones: [
        {
          id: "milestone-90",
          stage: "SURVIVAL_90D",
          status: "VERIFIED_FAKE",
          verifiedAt,
          verifications: [{ verifierId: "v2-verifier" }],
        },
      ],
      reports: [],
    });
    const result = await queryTreeForReport(db, "t1");
    expect(result).toMatchObject({
      latitude: publicLocation.latitude,
      longitude: publicLocation.longitude,
      h3Res9: publicLocation.h3Res9,
      zoneCode: publicLocation.zoneCode,
      isPublicExactPin: false,
      publicHexBoundary: publicLocation.hexBoundary,
    });
    expect(result?.verifications).toEqual([
      { verifierId: "legacy-verifier" },
      { verifierId: "v2-verifier" },
    ]);
    expect(result?.milestones).toEqual([
      {
        id: "milestone-90",
        stage: "SURVIVAL_90D",
        status: "VERIFIED_FAKE",
        verifiedAt,
        verifications: [{ verifierId: "v2-verifier" }],
      },
    ]);
    expect(lastArgs(db.tree.findUnique).select.milestones).toEqual({
      select: {
        id: true,
        stage: true,
        status: true,
        verifiedAt: true,
        verifications: { select: { verifierId: true } },
      },
    });
  });

  it("queryTreesAwaitingVerification filters archived and editable statuses, VERIFYING, FLAGGED, and active/failed ESTABLISHED trees", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);
    const now = new Date("2026-12-21T12:00:00.000Z");

    await queryTreesAwaitingVerification(db, "u1", now);
    const args = lastArgs(db.tree.findMany);

    expect(args.where).toMatchObject({
      planterId: "u1",
      archivedAt: null,
    });
    expect(args.where.OR).toEqual([
      { status: { in: [...EDITABLE_TREE_STATUSES] } },
      { status: "VERIFYING" },
      { status: "FLAGGED" },
      { status: "MATURED", isAuthentic: false },
      {
        status: "ESTABLISHED",
        milestones: {
          some: {
            OR: [
              {
                status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
                AND: [
                  {
                    OR: [
                      { windowOpensAt: null },
                      { windowOpensAt: { lte: now } },
                    ],
                  },
                  {
                    OR: [
                      { windowClosesAt: null },
                      { windowClosesAt: { gte: now } },
                    ],
                  },
                ],
              },
              {
                status: {
                  in: [
                    "AI_SCREENING",
                    "AI_PENDING_RETRY",
                    "OPEN_LOCAL",
                    "OPEN_JURY",
                  ],
                },
              },
            ],
          },
        },
      },
      {
        status: "ESTABLISHED",
        milestones: {
          some: { status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] } },
        },
      },
    ]);
    expect(args.select).toEqual({
      id: true,
      latitude: true,
      longitude: true,
      createdAt: true,
      status: true,
      isAuthentic: true,
      milestones: {
        where: { status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] } },
        orderBy: { createdAt: "asc" },
        select: { stage: true, status: true },
      },
    });
    expect(args.orderBy).toEqual({ updatedAt: "desc" });
  });

  it("queryTreesAwaitingVerification returns isAuthentic and derives failedMilestoneStage/failedMilestoneStatus without leaking milestone rows", async () => {
    const db = createFakeDb();
    const createdAt = new Date("2026-12-20T00:00:00.000Z");
    db.tree.findMany.mockResolvedValue([
      {
        id: "t-active",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [],
      },
      {
        id: "t-failed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [{ stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" }],
      },
      {
        id: "t-missed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [{ stage: "SURVIVAL_90D", status: "EXPIRED_DEAD" }],
      },
      {
        id: "t-year-missed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [
          { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
          { stage: "SURVIVAL_365D", status: "EXPIRED_DEAD" },
        ],
      },
      {
        id: "t-year-failed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [
          { stage: "SURVIVAL_365D", status: "VERIFIED_FAKE" },
          { stage: "SURVIVAL_90D", status: "EXPIRED_DEAD" },
        ],
      },
      {
        id: "t-same-stage-expired-first",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [
          { stage: "SURVIVAL_90D", status: "EXPIRED_DEAD" },
          { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
        ],
      },
      {
        id: "t-same-stage-fake-first",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [
          { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
          { stage: "SURVIVAL_90D", status: "EXPIRED_DEAD" },
        ],
      },
    ]);

    const result = await queryTreesAwaitingVerification(
      db,
      "u1",
      new Date("2026-12-21T12:00:00.000Z"),
    );

    expect(result).toEqual([
      {
        id: "t-active",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: null,
        failedMilestoneStatus: null,
      },
      {
        id: "t-failed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      },
      {
        id: "t-missed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "EXPIRED_DEAD",
      },
      {
        id: "t-year-missed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_365D",
        failedMilestoneStatus: "EXPIRED_DEAD",
      },
      {
        id: "t-year-failed",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_365D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      },
      {
        id: "t-same-stage-expired-first",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      },
      {
        id: "t-same-stage-fake-first",
        latitude: 1,
        longitude: 2,
        createdAt,
        status: "ESTABLISHED",
        isAuthentic: true,
        failedMilestoneStage: "SURVIVAL_90D",
        failedMilestoneStatus: "VERIFIED_FAKE",
      },
    ]);
    expect(result[0]).not.toHaveProperty("milestones");
  });

  it("queryTreeForReport filters matured trees, maps the pending report, and catches rejections", async () => {
    const db = createFakeDb();
    const latitude = 6.524379;
    const longitude = 3.379206;
    const publicLocation = getPublicLocation({
      latitude,
      longitude,
      isPublicExactPin: false,
    });
    db.tree.findUnique.mockResolvedValue({
      id: "t1",
      latitude,
      longitude,
      h3Res9: publicLocation.h3Res9,
      isPublicExactPin: false,
      reports: [],
    });

    await expect(queryTreeForReport(db, "t1")).resolves.toEqual({
      id: "t1",
      latitude: publicLocation.latitude,
      longitude: publicLocation.longitude,
      h3Res9: publicLocation.h3Res9,
      zoneCode: publicLocation.zoneCode,
      isPublicExactPin: false,
      publicHexBoundary: publicLocation.hexBoundary,
      report: null,
    });
    const args = lastArgs(db.tree.findUnique);
    expect(args.where).toEqual({
      id: "t1",
      archivedAt: null,
      status: { in: ["ESTABLISHED", "MATURED", "FLAGGED"] },
    });
    expect(args.select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });
    expect(args.select.reports).toEqual({
      where: { status: "PENDING" },
      select: { id: true },
      take: 1,
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findUnique.mockRejectedValue(new Error("boom"));
    expect(await queryTreeForReport(db, "t1")).toBeNull();
    errorSpy.mockRestore();
  });

  it("queryTreeCode returns null on empty input and filters by planter/archive", async () => {
    const db = createFakeDb();
    db.tree.findFirst.mockResolvedValue({ code: "abc" });

    expect(await queryTreeCode(db, "", "u1")).toBeNull();
    expect(db.tree.findFirst).not.toHaveBeenCalled();

    await expect(queryTreeCode(db, "t1", "u1")).resolves.toEqual({
      code: "abc",
    });
    expect(lastArgs(db.tree.findFirst)).toMatchObject({
      where: { id: "t1", planterId: "u1", archivedAt: null },
      select: { code: true },
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findFirst.mockRejectedValue(new Error("boom"));
    expect(await queryTreeCode(db, "t1", "u1")).toBeNull();
    errorSpy.mockRestore();
  });

  it("queryRecentVerifiedTrees fetches matured authentic trees with first image and falls back to []", async () => {
    const db = createFakeDb();
    const createdAt = new Date("2026-12-20T00:00:00.000Z");
    const latitude = 6.524379;
    const longitude = 3.379206;
    const publicLocation = getPublicLocation({
      latitude,
      longitude,
      isPublicExactPin: false,
    });
    const mediaEvidence = [
      { url: "https://res.cloudinary.com/demo/image/upload/v1/tree.jpg" },
    ];
    db.tree.findMany.mockResolvedValue([
      {
        id: "t-ver-1",
        latitude,
        longitude,
        h3Res9: publicLocation.h3Res9,
        isPublicExactPin: false,
        status: "ESTABLISHED",
        createdAt,
        planter: { username: "alice" },
        _count: { verifications: 2 },
        mediaEvidence,
        milestones: [],
      },
    ]);

    await expect(queryRecentVerifiedTrees(db, 4)).resolves.toEqual([
      {
        id: "t-ver-1",
        latitude: publicLocation.latitude,
        longitude: publicLocation.longitude,
        h3Res9: publicLocation.h3Res9,
        zoneCode: publicLocation.zoneCode,
        isPublicExactPin: false,
        createdAt,
        planter: { username: "alice" },
        _count: { verifications: 2 },
        mediaEvidence,
        verificationBadge: null,
      },
    ]);
    const args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      status: { in: ["ESTABLISHED", "MATURED"] },
      isAuthentic: true,
    });
    expect(args.orderBy).toEqual({ createdAt: "desc" });
    expect(args.take).toBe(4);
    expect(args.select).toMatchObject({
      id: true,
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      createdAt: true,
      planter: { select: { username: true } },
      _count: { select: { verifications: true } },
      mediaEvidence: {
        where: { type: "IMAGE" },
        select: { url: true },
        take: 1,
      },
      milestones: {
        where: {
          status: {
            in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE", "EXPIRED_DEAD"],
          },
        },
        orderBy: { createdAt: "asc" },
        select: { stage: true, status: true, legacyGrandfathered: true },
      },
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findMany.mockRejectedValue(new Error("db down"));
    await expect(queryRecentVerifiedTrees(db, 4)).resolves.toEqual([]);
    errorSpy.mockRestore();
  });

  it("queryPublicTreeSitemapItems fetches public statuses up to limit and falls back to []", async () => {
    const db = createFakeDb();
    const updatedAt = new Date("2026-12-20T00:00:00.000Z");
    db.tree.findMany.mockResolvedValue([{ id: "t1", updatedAt }]);

    await expect(queryPublicTreeSitemapItems(db, 200)).resolves.toEqual([
      { id: "t1", updatedAt },
    ]);
    const args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      OR: [
        { status: { in: ["LISTED", "VERIFYING"] } },
        { status: { in: ["ESTABLISHED", "MATURED"] }, isAuthentic: true },
      ],
    });
    expect(args.orderBy).toEqual({ updatedAt: "desc" });
    expect(args.take).toBe(200);
    expect(args.select).toEqual({ id: true, updatedAt: true });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findMany.mockRejectedValue(new Error("db down"));
    await expect(queryPublicTreeSitemapItems(db, 200)).resolves.toEqual([]);
    errorSpy.mockRestore();
  });
});

describe("bounty queries", () => {
  it("queryActiveContest uses findFirst with the active window predicate", async () => {
    const db = createFakeDb();
    const now = new Date("2026-12-21T00:00:00.000Z");
    db.localBounty.findFirst.mockResolvedValue({ id: "b1" });

    await queryActiveContest(db, "b1", now);
    expect(lastArgs(db.localBounty.findFirst).where).toEqual({
      id: "b1",
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    });
  });

  it("queryActiveBountyContests, queryOpenBountyContests, and queryBountiesByCreator share the card select", async () => {
    const db = createFakeDb();
    const now = new Date("2026-12-21T00:00:00.000Z");
    db.localBounty.findMany.mockResolvedValue([]);

    await queryActiveBountyContests(db, now);
    let args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    });
    expect(args.orderBy).toEqual({ endDate: "asc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);

    await queryOpenBountyContests(db, now);
    args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      paymentId: { not: null },
      endDate: { gte: now },
    });
    expect(args.orderBy).toEqual({ endDate: "asc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);

    await queryBountiesByCreator(db, "c1");
    args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      creatorId: "c1",
      paymentId: { not: null },
    });
    expect(args.orderBy).toEqual({ createdAt: "desc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);
  });

  it("queryDraftBountiesByCreator returns only unfunded drafts with the card select", async () => {
    const db = createFakeDb();
    db.localBounty.findMany.mockResolvedValue([]);

    await queryDraftBountiesByCreator(db, "c1");
    const args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({ creatorId: "c1", paymentId: null });
    expect(args.orderBy).toEqual({ createdAt: "desc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);
  });

  it("queryBountyHuntById returns the enriched detail projection", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValue({ id: "b1" });

    const result = await queryBountyHuntById(db, "b1");
    const args = lastArgs(db.localBounty.findUnique);
    expect(args.where).toEqual({ id: "b1" });
    expect(args.select).toMatchObject({
      creator: { select: { username: true, id: true } },
      trees: {
        where: { archivedAt: null },
        select: { isAuthentic: true, status: true },
      },
      mode: true,
      bountyClaimed: true,
      survival90SweptAt: true,
      survival365SweptAt: true,
      participantRewards: { select: { userId: true } },
      trancheRewards: {
        select: {
          userId: true,
          stage: true,
          treesPlanted: true,
          treesVerified: true,
          isClaimed: true,
        },
      },
      _count: { select: { participantRewards: true } },
    });
    expect(lastArgs(db.payment.findFirst)).toEqual({
      where: {
        type: "LOCAL_BOUNTY",
        purposeId: "b1",
        status: { not: "CANCELLED" },
      },
      select: { paymentId: true },
    });
    expect(result?.hasPendingDeposit).toBe(false);
    expect(result?.participantCount).toBe(0);
  });

  it("queryBountyHuntById counts distinct SURVIVAL_ESCROW tranche participants and detects pending deposits", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValue({
      id: "b1",
      mode: "SURVIVAL_ESCROW",
      participantRewards: [],
      trancheRewards: [
        { userId: "u1", stage: "PLANTING" },
        { userId: "u1", stage: "SURVIVAL_90D" },
        { userId: "u2", stage: "PLANTING" },
      ],
      _count: { participantRewards: 0 },
    });
    db.payment.findFirst.mockResolvedValue({ paymentId: "pay-pending" });

    const result = await queryBountyHuntById(db, "b1");

    expect(result?.participantCount).toBe(2);
    expect(result?.hasPendingDeposit).toBe(true);
  });

  it("queryBountyHuntById counts distinct QUICK_PLANTING participant rewards and falls back to _count", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValueOnce({
      id: "b-quick",
      mode: "QUICK_PLANTING",
      participantRewards: [{ userId: "u1" }, { userId: "u2" }],
      trancheRewards: [],
      _count: { participantRewards: 9 },
    });
    const quick = await queryBountyHuntById(db, "b-quick");
    expect(quick?.participantCount).toBe(2);

    db.localBounty.findUnique.mockResolvedValueOnce({
      id: "b-fallback",
      mode: "QUICK_PLANTING",
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 4 },
    });
    const fallback = await queryBountyHuntById(db, "b-fallback");
    expect(fallback?.participantCount).toBe(4);
  });

  it("queryBountyHuntById strips participantRewards and private tranche reward fields from the result", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValue({
      id: "b1",
      mode: "SURVIVAL_ESCROW",
      participantRewards: [{ userId: "u1" }, { userId: "u2" }],
      trancheRewards: [
        {
          userId: "u1",
          stage: "PLANTING",
          treesPlanted: 2,
          treesVerified: 1,
          isClaimed: false,
          claimedAmount: null,
        },
        {
          userId: "u2",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 0.5,
        },
      ],
      _count: { participantRewards: 2 },
    });

    const result = await queryBountyHuntById(db, "b1");

    expect(result).not.toHaveProperty("participantRewards");
    expect(result?.trancheRewards).toEqual([
      {
        stage: "PLANTING",
        treesPlanted: 2,
        treesVerified: 1,
        isClaimed: false,
      },
      {
        stage: "PLANTING",
        treesPlanted: 1,
        treesVerified: 0,
        isClaimed: true,
      },
    ]);
    for (const reward of result?.trancheRewards ?? []) {
      expect(reward).not.toHaveProperty("id");
      expect(reward).not.toHaveProperty("userId");
      expect(reward).not.toHaveProperty("claimedAmount");
    }
    expect(result?.participantCount).toBe(2);
    expect(
      lastArgs(db.localBounty.findUnique).select.trancheRewards.select,
    ).not.toHaveProperty("id");
    expect(
      lastArgs(db.localBounty.findUnique).select.trancheRewards.select,
    ).not.toHaveProperty("claimedAmount");
  });

  it("queryBountyHuntById omits participantRewards for QUICK_PLANTING bounties too", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValue({
      id: "b-quick",
      mode: "QUICK_PLANTING",
      participantRewards: [{ userId: "u1" }],
      trancheRewards: [],
      _count: { participantRewards: 1 },
    });

    const result = await queryBountyHuntById(db, "b-quick");

    expect(result).not.toHaveProperty("participantRewards");
    expect(result?.trancheRewards).toEqual([]);
    expect(result?.participantCount).toBe(1);
  });

  it("queryBountyHuntById computes pendingStageTrees for unlocked, unswept SURVIVAL_ESCROW stages", async () => {
    const db = createFakeDb();
    const endDate = new Date("2026-01-01T00:00:00.000Z");
    const now = new Date("2026-06-01T00:00:00.000Z");
    db.localBounty.findUnique.mockResolvedValue({
      id: "b1",
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
      endDate,
      survival90SweptAt: null,
      survival365SweptAt: null,
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 0 },
    });
    db.tree.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);

    const result = await queryBountyHuntById(db, "b1", now);

    expect(result?.pendingStageTrees).toEqual({
      PLANTING: 3,
      SURVIVAL_90D: 1,
    });
    expect(db.tree.count).toHaveBeenCalledTimes(2);
    expect(db.tree.count).toHaveBeenNthCalledWith(1, {
      where: buildPendingBountyStageTreesWhere("b1", "PLANTING", now),
    });
    expect(db.tree.count).toHaveBeenNthCalledWith(2, {
      where: buildPendingBountyStageTreesWhere("b1", "SURVIVAL_90D", now),
    });
  });

  it("queryBountyHuntById skips locked and swept SURVIVAL_ESCROW stages", async () => {
    const db = createFakeDb();
    const endDate = new Date("2026-01-01T00:00:00.000Z");
    const now = new Date("2028-06-01T00:00:00.000Z");
    db.tree.count.mockResolvedValue(2);

    db.localBounty.findUnique.mockResolvedValueOnce({
      id: "b1",
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
      endDate,
      survival90SweptAt: new Date("2026-05-02T00:00:00.000Z"),
      survival365SweptAt: null,
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 0 },
    });
    const swept90 = await queryBountyHuntById(db, "b1", now);
    expect(swept90?.pendingStageTrees).toEqual({
      PLANTING: 2,
      SURVIVAL_365D: 2,
    });
    expect(db.tree.count).toHaveBeenCalledTimes(2);
    expect(db.tree.count).toHaveBeenNthCalledWith(1, {
      where: buildPendingBountyStageTreesWhere("b1", "PLANTING", now),
    });
    expect(db.tree.count).toHaveBeenNthCalledWith(2, {
      where: buildPendingBountyStageTreesWhere("b1", "SURVIVAL_365D", now),
    });

    db.tree.count.mockClear();
    db.localBounty.findUnique.mockResolvedValueOnce({
      id: "b1",
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
      endDate,
      survival90SweptAt: null,
      survival365SweptAt: new Date("2027-02-16T00:00:00.000Z"),
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 0 },
    });
    const swept365 = await queryBountyHuntById(db, "b1", now);
    expect(swept365?.pendingStageTrees).toEqual({
      PLANTING: 2,
      SURVIVAL_90D: 2,
    });
    expect(db.tree.count).toHaveBeenCalledTimes(2);
    expect(db.tree.count).toHaveBeenNthCalledWith(1, {
      where: buildPendingBountyStageTreesWhere("b1", "PLANTING", now),
    });
    expect(db.tree.count).toHaveBeenNthCalledWith(2, {
      where: buildPendingBountyStageTreesWhere("b1", "SURVIVAL_90D", now),
    });
  });

  it("queryBountyHuntById skips pendingStageTrees for drafts, QUICK_PLANTING, and partial rows", async () => {
    const db = createFakeDb();
    const endDate = new Date("2026-01-01T00:00:00.000Z");
    const now = new Date("2026-06-01T00:00:00.000Z");
    const baseRow = {
      id: "b1",
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 0 },
    };

    db.localBounty.findUnique.mockResolvedValueOnce({
      ...baseRow,
      paymentId: null,
      mode: "SURVIVAL_ESCROW",
      endDate,
    });
    const draft = await queryBountyHuntById(db, "b1", now);
    expect(draft).not.toHaveProperty("pendingStageTrees");

    db.localBounty.findUnique.mockResolvedValueOnce({
      ...baseRow,
      paymentId: "pay-1",
      mode: "QUICK_PLANTING",
      endDate,
    });
    const quick = await queryBountyHuntById(db, "b1", now);
    expect(quick).not.toHaveProperty("pendingStageTrees");

    db.localBounty.findUnique.mockResolvedValueOnce({
      ...baseRow,
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
    });
    const missingEndDate = await queryBountyHuntById(db, "b1", now);
    expect(missingEndDate).not.toHaveProperty("pendingStageTrees");

    db.localBounty.findUnique.mockResolvedValueOnce({
      ...baseRow,
      mode: "SURVIVAL_ESCROW",
      endDate,
    });
    const missingPaymentId = await queryBountyHuntById(db, "b1", now);
    expect(missingPaymentId).not.toHaveProperty("pendingStageTrees");

    db.localBounty.findUnique.mockResolvedValueOnce({
      ...baseRow,
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
      endDate: "not-a-date",
    });
    const invalidEndDate = await queryBountyHuntById(db, "b1", now);
    expect(invalidEndDate).not.toHaveProperty("pendingStageTrees");

    expect(db.tree.count).not.toHaveBeenCalled();
  });

  it("queryBountyHuntById omits pendingStageTrees when the db lacks tree.count", async () => {
    const db = createFakeDb();
    const dbWithoutTree = {
      localBounty: db.localBounty,
      payment: db.payment,
    };
    dbWithoutTree.localBounty.findUnique.mockResolvedValue({
      id: "b1",
      paymentId: "pay-1",
      mode: "SURVIVAL_ESCROW",
      endDate: new Date("2026-01-01T00:00:00.000Z"),
      participantRewards: [],
      trancheRewards: [],
      _count: { participantRewards: 0 },
    });
    dbWithoutTree.payment.findFirst.mockResolvedValue(null);

    const result = await queryBountyHuntById(
      dbWithoutTree,
      "b1",
      new Date("2026-06-01T00:00:00.000Z"),
    );

    expect(result).not.toHaveProperty("pendingStageTrees");
  });

  it("BOUNTY_CARD_SELECT includes paymentId and mode", () => {
    expect(BOUNTY_CARD_SELECT).toMatchObject({
      paymentId: true,
      mode: true,
    });
  });

  it("LOCAL_BOUNTY_SUMMARY_SELECT includes creatorId", () => {
    expect(LOCAL_BOUNTY_SUMMARY_SELECT).toMatchObject({
      creatorId: true,
    });
  });
});
