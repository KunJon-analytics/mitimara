import { cellToLatLng, latLngToCell } from "h3-js";
import { describe, expect, it, vi } from "vitest";

import {
  queryGroveAccessBySlug,
  queryGroveAuditPackBySlug,
  queryPublicGroveBySlug,
  queryPublicGroves,
  queryPublicGroveSitemapItems,
  querySponsorGroveDashboard,
  queryUserGroves,
} from "@/lib/queries/groves";
import { buildPublicListingOrFilter } from "@/lib/queries/trees/shared";

const CREATED = new Date("2027-01-01T00:00:00.000Z");
const UPDATED = new Date("2027-01-02T00:00:00.000Z");
const PRIVATE_LAT = 6.52441234;
const PRIVATE_LNG = 3.37921234;
const PRIVATE_RES9 = latLngToCell(PRIVATE_LAT, PRIVATE_LNG, 9);

function rawGrove(overrides: Record<string, unknown> = {}) {
  return {
    id: "grove-1",
    slug: "lagos-canopy",
    name: "Lagos Canopy",
    orgName: "Canopy Friends",
    description: "Urban canopy",
    sponsorUserId: "sponsor-1",
    h3Coverage: ["882a100d29fffff", "882a100d2bfffff"],
    boundaryGeoJson: null,
    centerLatitude: 6.5244,
    centerLongitude: 3.3792,
    plantingTarget: 100,
    isPublicExactPin: true,
    isPublic: true,
    createdAt: CREATED,
    updatedAt: UPDATED,
    sponsorUser: { username: "sponsor" },
    trees: [
      {
        id: "tree-private",
        latitude: PRIVATE_LAT,
        longitude: PRIVATE_LNG,
        h3Res9: PRIVATE_RES9,
        isPublicExactPin: false,
        speciesName: "Mahogany",
        status: "ESTABLISHED",
        isAuthentic: true,
        planterId: "planter-1",
        createdAt: CREATED,
        dateVerified: null,
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: UPDATED,
            media: [{ url: "https://cdn.example.com/evidence.jpg" }],
          },
        ],
      },
    ],
    bounties: [
      {
        id: "bounty-1",
        title: "Lagos Round 1",
        mode: "SURVIVAL_ESCROW",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        startDate: CREATED,
        endDate: UPDATED,
        rolloverCycle: 0,
        maxRolloverCycles: 2,
        rolledFromBountyId: null,
        rolledFromStage: null,
        createdAt: CREATED,
      },
      {
        id: "bounty-2",
        title: "Lagos Round 1 (Replant #1)",
        mode: "SURVIVAL_ESCROW",
        totalBounty: 35,
        bountyClaimed: 0,
        paymentId: "rollover:bounty-1:SURVIVAL_90D",
        startDate: UPDATED,
        endDate: UPDATED,
        rolloverCycle: 1,
        maxRolloverCycles: 2,
        rolledFromBountyId: "bounty-1",
        rolledFromStage: "SURVIVAL_90D",
        createdAt: UPDATED,
      },
    ],
    ...overrides,
  };
}

function createDb(row: unknown) {
  return {
    grove: {
      findUnique: vi.fn(async () => row),
      findMany: vi.fn(async () => (Array.isArray(row) ? row : [row])),
    },
  };
}

describe("Grove queries", () => {
  it("lists public Groves with live metrics", async () => {
    const db = createDb(rawGrove());
    const groves = await queryPublicGroves(db);

    expect(db.grove.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isPublic: true },
      }),
    );
    expect(groves).toHaveLength(1);
    expect(groves[0]).toMatchObject({
      slug: "lagos-canopy",
      metrics: {
        submittedTrees: 1,
        verifiedPlantings: 1,
        survived90Days: 0,
        survived365Days: 0,
        activeParticipants: 1,
        linkedBountiesCount: 2,
        rolloverBountiesCount: 1,
        h3CellCount: 2,
      },
    });
    expect(groves[0]?.createdAt).toBe(CREATED.toISOString());
  });

  it("deduplicates repeated rollover bounty rows so rollover metrics and lists are not double-counted", async () => {
    const raw = rawGrove();
    const duplicateRollover = { ...raw.bounties[1], id: "bounty-2" };
    const db = createDb(
      rawGrove({
        bounties: [
          ...raw.bounties,
          duplicateRollover,
          { ...duplicateRollover },
        ],
      }),
    );

    const grove = await queryPublicGroveBySlug(db, "lagos-canopy");
    expect(grove).not.toBeNull();
    expect(grove!.linkedBounties.map((bounty) => bounty.id)).toEqual([
      "bounty-1",
      "bounty-2",
    ]);
    expect(grove!.rolloverBounties.map((bounty) => bounty.id)).toEqual([
      "bounty-2",
    ]);
    expect(grove!.metrics.linkedBountiesCount).toBe(2);
    expect(grove!.metrics.rolloverBountiesCount).toBe(1);
  });

  it("stamps testnet audit pack metadata when requested by the route", async () => {
    const db = createDb(rawGrove());
    const testnet = await queryGroveAuditPackBySlug(
      db,
      "lagos-canopy",
      CREATED,
      { isTestnet: true },
    );
    expect(testnet).not.toBeNull();
    expect(testnet!.pack.network).toBe("testnet");
    expect(testnet!.pack.isTestnet).toBe(true);

    const mainnet = await queryGroveAuditPackBySlug(
      db,
      "lagos-canopy",
      CREATED,
      { isTestnet: false },
    );
    expect(mainnet).not.toBeNull();
    expect(mainnet!.pack.network).toBe("mainnet");
    expect(mainnet!.pack.isTestnet).toBe(false);
  });

  it("returns privacy-safe Tree items for public Grove detail even when Grove.isPublicExactPin is true", async () => {
    const db = createDb(rawGrove());
    const grove = await queryPublicGroveBySlug(db, "lagos-canopy");

    expect(grove).not.toBeNull();
    expect(grove!.trees).toHaveLength(1);
    const tree = grove!.trees[0]!;
    expect(tree.coordinatePrecision).toBe("h3_res9_approximate");
    expect(tree.zoneCode).toMatch(/^H3-/);
    expect(tree.latitude).not.toBe(PRIVATE_LAT);
    expect(tree.longitude).not.toBe(PRIVATE_LNG);
    expect(JSON.stringify(grove)).not.toContain(String(PRIVATE_LAT));
    expect(JSON.stringify(grove)).not.toContain(String(PRIVATE_LNG));
    expect(grove!.linkedBounties).toHaveLength(2);
    expect(grove!.rolloverBounties).toHaveLength(1);
    expect(grove!.rolloverBounties[0]).toMatchObject({
      id: "bounty-2",
      isRollover: true,
      rolloverCycle: 1,
    });
  });

  it("returns null for private Groves in public queries", async () => {
    const db = createDb(rawGrove({ isPublic: false }));
    await expect(
      queryPublicGroveBySlug(db, "lagos-canopy"),
    ).resolves.toBeNull();
    const list = await queryPublicGroves(db);
    expect(list).toEqual([]);
  });

  it("enforces owner or ADMIN access for sponsor dashboards", async () => {
    const db = createDb(rawGrove());
    await expect(
      querySponsorGroveDashboard(db, "lagos-canopy", {
        id: "sponsor-1",
      }),
    ).resolves.toMatchObject({ id: "grove-1" });
    await expect(
      querySponsorGroveDashboard(db, "lagos-canopy", {
        id: "other-user",
      }),
    ).resolves.toBeNull();
    await expect(
      querySponsorGroveDashboard(db, "lagos-canopy", {
        id: "other-user",
        role: "ADMIN",
      }),
    ).resolves.toMatchObject({ id: "grove-1" });
    const userGroves = await queryUserGroves(db, "sponsor-1");
    expect(userGroves).toHaveLength(1);
    expect(db.grove.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { sponsorUserId: "sponsor-1" } }),
    );
  });

  it("builds a privacy-safe audit pack and sitemap items", async () => {
    const db = createDb(rawGrove());
    const result = await queryGroveAuditPackBySlug(db, "lagos-canopy");
    expect(result).not.toBeNull();
    expect(result!.isPublic).toBe(true);
    expect("sponsorUserId" in result!).toBe(false);
    expect(result!.pack.geojson.features).toHaveLength(1);
    expect(
      result!.pack.geojson.features[0]!.properties.coordinatePrecision,
    ).toBe("h3_res9_approximate");
    expect(JSON.stringify(result!.pack)).not.toContain(String(PRIVATE_LAT));

    const sitemapDb = createDb(null);
    sitemapDb.grove.findMany = vi.fn(async () => [
      { slug: "lagos-canopy", updatedAt: UPDATED },
    ]);
    await expect(queryPublicGroveSitemapItems(sitemapDb, 25)).resolves.toEqual(
      [{ slug: "lagos-canopy", updatedAt: UPDATED.toISOString() }],
    );
    expect(sitemapDb.grove.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 25, where: { isPublic: true } }),
    );
  });

  it("filters public Grove Trees with the public listing visibility predicate and hides draft PLANTED Trees", async () => {
    const draftTree = {
      ...rawGrove().trees[0],
      id: "tree-draft",
      status: "PLANTED",
      isAuthentic: false,
    };
    const flaggedTree = {
      ...rawGrove().trees[0],
      id: "tree-flagged",
      status: "FLAGGED",
      isAuthentic: false,
    };
    const db = createDb(
      rawGrove({ trees: [rawGrove().trees[0], draftTree, flaggedTree] }),
    );

    const detail = await queryPublicGroveBySlug(db, "lagos-canopy");
    expect(detail).not.toBeNull();
    expect(detail!.trees.map((tree) => tree.id)).toEqual(["tree-private"]);
    expect(detail!.metrics.submittedTrees).toBe(1);
    expect(db.grove.findUnique).toHaveBeenCalledWith({
      where: { slug: "lagos-canopy" },
      select: expect.objectContaining({
        trees: expect.objectContaining({
          where: { archivedAt: null, OR: buildPublicListingOrFilter() },
        }),
      }),
    });

    const summaryDb = createDb(
      rawGrove({ trees: [rawGrove().trees[0], draftTree] }),
    );
    const summaries = await queryPublicGroves(summaryDb);
    expect(summaries[0]!.metrics.submittedTrees).toBe(1);
    expect(summaryDb.grove.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          trees: expect.objectContaining({
            where: { archivedAt: null, OR: buildPublicListingOrFilter() },
          }),
        }),
      }),
    );

    const audit = await queryGroveAuditPackBySlug(db, "lagos-canopy");
    expect(audit!.pack.geojson.features.map((f) => f.properties.treeId)).toEqual(
      ["tree-private"],
    );

    const dashboardDb = createDb(
      rawGrove({ trees: [rawGrove().trees[0], draftTree] }),
    );
    const dashboard = await querySponsorGroveDashboard(
      dashboardDb,
      "lagos-canopy",
      { id: "sponsor-1" },
    );
    expect(dashboard!.trees.map((tree) => tree.id)).toEqual([
      "tree-private",
      "tree-draft",
    ]);
    expect(dashboardDb.grove.findUnique).toHaveBeenCalledWith({
      where: { slug: "lagos-canopy" },
      select: expect.objectContaining({
        trees: expect.objectContaining({
          where: { archivedAt: null },
        }),
      }),
    });
  });

  it("derives approximate Res-8 Grove centers when isPublicExactPin is false and omits sponsorUserId from public props", async () => {
    const rawLat = 10.123456;
    const rawLng = 20.654321;
    const [centroidLat, centroidLng] = cellToLatLng("882a100d29fffff");
    const db = createDb(
      rawGrove({
        isPublicExactPin: false,
        centerLatitude: rawLat,
        centerLongitude: rawLng,
      }),
    );

    const grove = await queryPublicGroveBySlug(db, "lagos-canopy");
    expect(grove).not.toBeNull();
    expect(grove!.centerPrecision).toBe("h3_res8_approximate");
    expect(grove!.centerLatitude).toBeCloseTo(centroidLat, 10);
    expect(grove!.centerLongitude).toBeCloseTo(centroidLng, 10);
    expect(JSON.stringify(grove)).not.toContain(String(rawLat));
    expect(JSON.stringify(grove)).not.toContain(String(rawLng));
    expect("sponsorUserId" in grove!).toBe(false);

    const summaries = await queryPublicGroves(db);
    expect(summaries[0]!.centerPrecision).toBe("h3_res8_approximate");
    expect("sponsorUserId" in summaries[0]!).toBe(false);
    expect(JSON.stringify(summaries)).not.toContain("sponsor-1");

    const audit = await queryGroveAuditPackBySlug(db, "lagos-canopy");
    expect(audit!.pack.grove.centerPrecision).toBe("h3_res8_approximate");
    expect(audit!.pack.grove.centerLatitude).toBeCloseTo(centroidLat, 10);
    expect(audit!.pack.grove.centerLongitude).toBeCloseTo(centroidLng, 10);
    expect(JSON.stringify(audit!.pack)).not.toContain(String(rawLat));
    expect(JSON.stringify(audit!.pack)).not.toContain(String(rawLng));
  });

  it("loads lightweight Grove access metadata for authz before building an audit pack", async () => {
    const db = createDb(rawGrove());
    await expect(queryGroveAccessBySlug(db, "lagos-canopy")).resolves.toEqual({
      isPublic: true,
      sponsorUserId: "sponsor-1",
    });
    expect(db.grove.findUnique).toHaveBeenCalledWith({
      where: { slug: "lagos-canopy" },
      select: { isPublic: true, sponsorUserId: true },
    });

    const missing = createDb(null);
    await expect(
      queryGroveAccessBySlug(missing, "missing"),
    ).resolves.toBeNull();
  });
});
