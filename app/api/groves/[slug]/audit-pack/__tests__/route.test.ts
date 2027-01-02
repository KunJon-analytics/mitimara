import { latLngToCell } from "h3-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  isStagingRuntime: vi.fn(() => false),
  extractBearerToken: vi.fn((request: Request) => {
    const header = request.headers.get("authorization");
    if (!header) return null;
    return header.replace(/^Bearer\s+/i, "");
  }),
  db: {
    grove: {
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  extractBearerToken: mocks.extractBearerToken,
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/seo/environment", () => ({
  isStagingRuntime: mocks.isStagingRuntime,
}));

vi.mock("@/lib/queries", async () => {
  const { queryGroveAccessBySlug, queryGroveAuditPackBySlug } = await import(
    "@/lib/queries/groves"
  );
  return {
    getGroveAccessBySlug: (slug: string) =>
      queryGroveAccessBySlug(mocks.db, slug),
    getGroveAuditPackBySlug: (slug: string, isTestnet = false) =>
      queryGroveAuditPackBySlug(
        mocks.db,
        slug,
        new Date("2027-01-02T12:00:00.000Z"),
        { isTestnet },
      ),
  };
});

import { GET } from "../route";

const PRIVATE_TREE_LAT = 6.50123456;
const PRIVATE_TREE_LNG = 3.40123456;
const PRIVATE_TREE_RES9 = latLngToCell(PRIVATE_TREE_LAT, PRIVATE_TREE_LNG, 9);
const RAW_GROVE_LAT = 6.52441234;
const RAW_GROVE_LNG = 3.37921234;

function makeGroveRow(overrides: Record<string, unknown> = {}) {
  const createdAt = new Date("2027-01-01T00:00:00.000Z");
  const updatedAt = new Date("2027-01-02T00:00:00.000Z");
  return {
    id: "grove-1",
    slug: "lagos-canopy",
    name: "Lagos Canopy",
    orgName: "Canopy Friends",
    description: "Urban canopy",
    sponsorUserId: "sponsor-1",
    h3Coverage: ["882a100d29fffff", "882a100d2bfffff"],
    boundaryGeoJson: null,
    centerLatitude: RAW_GROVE_LAT,
    centerLongitude: RAW_GROVE_LNG,
    plantingTarget: 100,
    isPublicExactPin: false,
    isPublic: true,
    createdAt,
    updatedAt,
    sponsorUser: { username: "sponsor" },
    trees: [
      {
        id: "tree-public-private-pin",
        latitude: PRIVATE_TREE_LAT,
        longitude: PRIVATE_TREE_LNG,
        h3Res9: PRIVATE_TREE_RES9,
        isPublicExactPin: false,
        speciesName: "Mahogany",
        status: "ESTABLISHED",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        createdAt,
        dateVerified: null,
        milestones: [],
      },
      {
        id: "tree-draft-planted",
        latitude: 6.51,
        longitude: 3.41,
        h3Res9: null,
        isPublicExactPin: true,
        speciesName: "Draft Tree",
        status: "PLANTED",
        isAuthentic: false,
        archivedAt: null,
        planterId: "planter-2",
        createdAt,
        dateVerified: null,
        milestones: [],
      },
    ],
    bounties: [],
    ...overrides,
  };
}

function callGet(slug = "lagos-canopy", token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const request = new Request(
    `https://app.example/api/groves/${slug}/audit-pack`,
    { headers },
  );
  return GET(request, { params: Promise.resolve({ slug }) });
}

describe("GET /api/groves/[slug]/audit-pack", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isStagingRuntime.mockReturnValue(false);
  });

  it("returns a mainnet public Grove audit pack with network metadata, no-store, draft PLANTED exclusion, and pin privacy", async () => {
    mocks.db.grove.findUnique.mockResolvedValue(makeGroveRow());

    const response = await callGet();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-MitiMara-Network")).toBe("mainnet");
    expect(response.headers.get("Content-Disposition")).toContain(
      "lagos-canopy-audit-pack.geojson",
    );
    const body = await response.text();
    const pack = JSON.parse(body) as {
      network: string;
      isTestnet: boolean;
      networkNotice: string;
      grove: {
        centerPrecision: string;
        centerLatitude: number;
        centerLongitude: number;
      };
      metrics: { submittedTrees: number };
      geojson: {
        features: Array<{
          properties: {
            treeId: string;
            coordinatePrecision: string;
            latitude: number;
            longitude: number;
          };
        }>;
      };
    };

    expect(pack.network).toBe("mainnet");
    expect(pack.isTestnet).toBe(false);
    expect(pack.networkNotice).toBe(
      "Verified MitiMara Pi Mainnet reforestation ledger export (not certified carbon credits or legal land ownership).",
    );
    expect(pack.metrics.submittedTrees).toBe(1);
    expect(pack.geojson.features).toHaveLength(1);
    expect(pack.geojson.features[0]!.properties.treeId).toBe(
      "tree-public-private-pin",
    );
    expect(pack.geojson.features[0]!.properties.coordinatePrecision).toBe(
      "h3_res9_approximate",
    );
    expect(pack.grove.centerPrecision).toBe("h3_res8_approximate");
    expect(
      body.includes("tree-draft-planted") ||
        body.includes("Draft Tree"),
    ).toBe(false);
    expect(body).not.toContain(String(PRIVATE_TREE_LAT));
    expect(body).not.toContain(String(PRIVATE_TREE_LNG));
    expect(body).not.toContain(String(RAW_GROVE_LAT));
    expect(body).not.toContain(String(RAW_GROVE_LNG));
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(2);
    expect(mocks.requireCaller).not.toHaveBeenCalled();
  });

  it("stamps testnet metadata, filename, and network header when the staging runtime is active", async () => {
    mocks.isStagingRuntime.mockReturnValue(true);
    mocks.db.grove.findUnique.mockResolvedValue(makeGroveRow());

    const response = await callGet();

    expect(response.status).toBe(200);
    expect(response.headers.get("X-MitiMara-Network")).toBe("testnet");
    expect(response.headers.get("Content-Disposition")).toContain(
      "lagos-canopy-testnet-audit-pack.geojson",
    );
    const pack = (await response.json()) as {
      network: string;
      isTestnet: boolean;
      networkNotice: string;
    };
    expect(pack.network).toBe("testnet");
    expect(pack.isTestnet).toBe(true);
    expect(pack.networkNotice).toBe(
      "TESTNET PREVIEW: Generated from MitiMara Testnet staging data. Not verified Pi Mainnet reforestation impact.",
    );
  });

  it("returns 404 and never builds the audit pack for an unauthorized private Grove (no slug oracle)", async () => {
    mocks.db.grove.findUnique.mockResolvedValue(
      makeGroveRow({ isPublic: false }),
    );
    mocks.requireCaller.mockResolvedValue({
      ok: false,
      result: { status: 401, error: "Authentication required" },
    });

    const response = await callGet("lagos-canopy");

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Grove not found" });
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(1);

    mocks.db.grove.findUnique.mockClear();
    mocks.requireCaller.mockResolvedValue({
      ok: true,
      caller: { id: "other-user", isAdmin: false },
    });
    const forbidden = await callGet("lagos-canopy", "tok");
    expect(forbidden.status).toBe(404);
    await expect(forbidden.json()).resolves.toEqual({ error: "Grove not found" });
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(1);
  });

  it("returns 404 for a missing Grove without calling auth or loading the pack", async () => {
    mocks.db.grove.findUnique.mockResolvedValueOnce(null);

    const response = await callGet("missing");

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Grove not found" });
    expect(mocks.requireCaller).not.toHaveBeenCalled();
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(1);
  });

  it("allows the sponsor owner to download a private Grove audit pack with no-store", async () => {
    mocks.db.grove.findUnique.mockResolvedValue(
      makeGroveRow({ isPublic: false }),
    );
    mocks.requireCaller.mockResolvedValue({
      ok: true,
      caller: { id: "sponsor-1", isAdmin: false },
    });

    const response = await callGet("lagos-canopy", "owner-token");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.requireCaller).toHaveBeenCalledWith("owner-token");
    const pack = (await response.json()) as {
      grove: { isPublic: boolean };
      metrics: { submittedTrees: number };
    };
    expect(pack.grove.isPublic).toBe(false);
    expect(pack.metrics.submittedTrees).toBe(1);
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(2);
  });

  it("allows an Admin to download a private Grove audit pack with no-store", async () => {
    mocks.db.grove.findUnique.mockResolvedValue(
      makeGroveRow({ isPublic: false }),
    );
    mocks.requireCaller.mockResolvedValue({
      ok: true,
      caller: { id: "admin-1", isAdmin: true },
    });

    const response = await callGet("lagos-canopy", "admin-token");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.db.grove.findUnique).toHaveBeenCalledTimes(2);
  });
});
