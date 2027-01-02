import { cellToLatLng, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  GROVE_AUDIT_PACK_MAINNET_NOTICE,
  GROVE_AUDIT_PACK_NETWORK_HEADER,
  GROVE_AUDIT_PACK_TESTNET_NOTICE,
  buildGroveAuditPack,
  getGroveAuditPackFilename,
  getGroveAuditPackNetwork,
  getGroveAuditPackNetworkNotice,
} from "@/lib/groves/audit-pack";
import { tryGetPublicLocation } from "@/lib/geo/h3";

const GENERATED_AT = new Date("2027-01-02T12:00:00.000Z");
const PRIVATE_LAT = 6.52441234;
const PRIVATE_LNG = 3.37921234;
const PRIVATE_RES9 = latLngToCell(PRIVATE_LAT, PRIVATE_LNG, 9);
const EXACT_LAT = 6.6001;
const EXACT_LNG = 3.4001;

const GROVE = {
  id: "grove-1",
  slug: "lagos-canopy",
  name: "Lagos Canopy",
  orgName: "Canopy Friends",
  description: "Restoring urban canopy.",
  h3Coverage: ["882a100d29fffff", "882a100d2bfffff", "882a100d29fffff"],
  boundaryGeoJson: null,
  centerLatitude: 6.5244,
  centerLongitude: 3.3792,
  plantingTarget: 1000,
  // Grove-level opt-in must NEVER override individual Tree privacy.
  isPublicExactPin: true,
  isPublic: true,
  createdAt: new Date("2027-01-01T00:00:00.000Z"),
  updatedAt: new Date("2027-01-01T06:00:00.000Z"),
};

const TREES = [
  {
    id: "tree-private",
    latitude: PRIVATE_LAT,
    longitude: PRIVATE_LNG,
    h3Res9: PRIVATE_RES9,
    isPublicExactPin: false,
    speciesName: "Mahogany",
    status: "ESTABLISHED",
    isAuthentic: true,
    planterId: "planter-a",
    createdAt: new Date("2027-01-01T08:00:00.000Z"),
    milestones: [
      {
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: new Date("2027-01-01T09:00:00.000Z"),
        media: [{ url: "https://cdn.example.com/private-planting.jpg" }],
      },
      {
        stage: "SURVIVAL_90D",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: new Date("2027-01-01T10:00:00.000Z"),
        media: [{ url: "https://cdn.example.com/private-90d.jpg" }],
      },
    ],
  },
  {
    id: "tree-exact",
    latitude: EXACT_LAT,
    longitude: EXACT_LNG,
    h3Res9: null,
    isPublicExactPin: true,
    speciesName: "Iroko",
    status: "MATURED",
    isAuthentic: true,
    planterId: "planter-b",
    createdAt: new Date("2027-01-01T08:30:00.000Z"),
    milestones: [
      {
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: new Date("2027-01-01T09:30:00.000Z"),
        media: [],
      },
      {
        stage: "SURVIVAL_365D",
        status: "VERIFIED_AUTHENTIC",
        verifiedAt: new Date("2027-01-01T11:00:00.000Z"),
        media: [{ url: "https://cdn.example.com/exact-365d.jpg" }],
      },
    ],
  },
  {
    id: "tree-flagged",
    latitude: 6.55,
    longitude: 3.39,
    h3Res9: null,
    isPublicExactPin: false,
    speciesName: "Unknown",
    status: "FLAGGED",
    isAuthentic: false,
    planterId: "planter-a",
    createdAt: new Date("2027-01-01T08:45:00.000Z"),
    milestones: [],
  },
  {
    id: "tree-invalid",
    latitude: Number.NaN,
    longitude: Number.NaN,
    h3Res9: null,
    isPublicExactPin: false,
    speciesName: null,
    status: "LISTED",
    isAuthentic: false,
    planterId: "planter-c",
    createdAt: new Date("2027-01-01T08:50:00.000Z"),
    milestones: [],
  },
];

const BOUNTIES = [
  {
    id: "bounty-1",
    title: "Lagos Round 1",
    mode: "SURVIVAL_ESCROW",
    totalBounty: 100,
    bountyClaimed: 10,
    paymentId: "pay-1",
    startDate: new Date("2027-01-01T00:00:00.000Z"),
    endDate: new Date("2027-02-01T00:00:00.000Z"),
    rolloverCycle: 0,
    rolledFromBountyId: null,
    rolledFromStage: null,
  },
  {
    id: "bounty-2",
    title: "Lagos Round 1 (Replant #1)",
    mode: "SURVIVAL_ESCROW",
    totalBounty: 35,
    bountyClaimed: 0,
    paymentId: "rollover:bounty-1:SURVIVAL_90D",
    startDate: new Date("2027-02-01T00:00:00.000Z"),
    endDate: new Date("2027-03-01T00:00:00.000Z"),
    rolloverCycle: 1,
    rolledFromBountyId: "bounty-1",
    rolledFromStage: "SURVIVAL_90D",
  },
];

describe("buildGroveAuditPack", () => {
  it("builds schema 1.0 metadata, verified metrics, and RFC 7946 features", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    expect(pack.schemaVersion).toBe("1.0");
    expect(pack.generatedAt).toBe(GENERATED_AT.toISOString());
    expect(pack.disclaimer).toBe(
      "MitiMara verified reforestation ledger. Does not represent certified carbon credits or legal land ownership.",
    );
    expect(pack.grove).toMatchObject({
      id: "grove-1",
      slug: "lagos-canopy",
      name: "Lagos Canopy",
      orgName: "Canopy Friends",
      description: "Restoring urban canopy.",
      centerLatitude: 6.5244,
      centerLongitude: 3.3792,
      plantingTarget: 1000,
      isPublicExactPin: true,
      isPublic: true,
      centerPrecision: "exact_public_pin",
      h3CellCount: 2,
    });
    expect(pack.metrics).toEqual({
      submittedTrees: 4,
      verifiedPlantings: 2,
      survived90Days: 1,
      survived365Days: 1,
      activeParticipants: 3,
      linkedBountiesCount: 2,
      rolloverBountiesCount: 1,
      h3CellCount: 2,
    });

    expect(pack.geojson.type).toBe("FeatureCollection");
    expect(pack.geojson.features).toHaveLength(3);
    for (const feature of pack.geojson.features) {
      expect(feature.type).toBe("Feature");
      expect(feature.properties.zoneCode).toMatch(/^H3-/);
    }
  });

  it("never leaks exact coordinates of a private Tree even when Grove.isPublicExactPin is true", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    const expected = tryGetPublicLocation({
      latitude: PRIVATE_LAT,
      longitude: PRIVATE_LNG,
      h3Res9: PRIVATE_RES9,
      isPublicExactPin: false,
    });
    expect(expected).not.toBeNull();

    const privateFeature = pack.geojson.features.find(
      (feature) => feature.properties.treeId === "tree-private",
    );
    expect(privateFeature).toBeDefined();
    expect(privateFeature!.properties.coordinatePrecision).toBe(
      "h3_res9_approximate",
    );
    expect(privateFeature!.properties.zoneCode).toBe(expected!.zoneCode);
    expect(privateFeature!.geometry.type).toBe("Polygon");
    expect(privateFeature!.properties.latitude).toBeCloseTo(
      expected!.latitude,
      12,
    );
    expect(privateFeature!.properties.longitude).toBeCloseTo(
      expected!.longitude,
      12,
    );
    expect(privateFeature!.properties.latitude).not.toBe(PRIVATE_LAT);
    expect(privateFeature!.properties.longitude).not.toBe(PRIVATE_LNG);

    const serialized = JSON.stringify(pack);
    expect(serialized).not.toContain(String(PRIVATE_LAT));
    expect(serialized).not.toContain(String(PRIVATE_LNG));

    const photoEntries = pack.photoManifest.filter(
      (entry) => entry.treeId === "tree-private",
    );
    expect(photoEntries).toHaveLength(2);
    for (const entry of photoEntries) {
      expect(entry.coordinatePrecision).toBe("h3_res9_approximate");
      expect(entry.zoneCode).toBe(expected!.zoneCode);
    }
  });

  it("emits exact point geometry only for Trees with isPublicExactPin === true", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });
    const exactFeature = pack.geojson.features.find(
      (feature) => feature.properties.treeId === "tree-exact",
    );
    expect(exactFeature).toBeDefined();
    expect(exactFeature!.properties.coordinatePrecision).toBe("exact");
    expect(exactFeature!.geometry).toEqual({
      type: "Point",
      coordinates: [EXACT_LNG, EXACT_LAT],
    });
  });

  it("builds a verified milestone photo manifest with no Pi UIDs", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: [
        ...TREES,
        {
          ...TREES[1]!,
          id: "tree-uid",
          // Ensure stray fields on input never flow into the pack.
          uid: "pi-uid-secret",
          accessToken: "secret-token",
        } as unknown as (typeof TREES)[number],
      ],
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    expect(pack.photoManifest).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          treeId: "tree-private",
          stage: "PLANTING",
          url: "https://cdn.example.com/private-planting.jpg",
          verifiedAt: "2027-01-01T09:00:00.000Z",
          coordinatePrecision: "h3_res9_approximate",
        }),
        expect.objectContaining({
          treeId: "tree-private",
          stage: "SURVIVAL_90D",
          url: "https://cdn.example.com/private-90d.jpg",
          coordinatePrecision: "h3_res9_approximate",
        }),
        expect.objectContaining({
          treeId: "tree-exact",
          stage: "SURVIVAL_365D",
          url: "https://cdn.example.com/exact-365d.jpg",
          coordinatePrecision: "exact",
        }),
      ]),
    );
    const serialized = JSON.stringify(pack);
    expect(serialized).not.toContain("pi-uid-secret");
    expect(serialized).not.toContain("secret-token");
    expect(serialized).not.toContain("planter-a");
    expect(serialized).not.toContain("planter-b");
  });

  it("filters out draft PLANTED and archived Trees from features, photos, and public metrics", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: [
        ...TREES,
        {
          ...TREES[1]!,
          id: "tree-draft",
          status: "PLANTED",
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              verifiedAt: new Date("2027-01-01T09:00:00.000Z"),
              media: [{ url: "https://cdn.example.com/draft.jpg" }],
            },
          ],
        },
        {
          ...TREES[1]!,
          id: "tree-archived",
          archivedAt: new Date("2027-01-01T09:00:00.000Z"),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              verifiedAt: new Date("2027-01-01T09:00:00.000Z"),
              media: [{ url: "https://cdn.example.com/archived.jpg" }],
            },
          ],
        },
      ],
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    expect(pack.metrics.submittedTrees).toBe(4);
    expect(pack.metrics.verifiedPlantings).toBe(2);
    const featureIds = pack.geojson.features.map((f) => f.properties.treeId);
    expect(featureIds).not.toContain("tree-draft");
    expect(featureIds).not.toContain("tree-archived");
    const photoUrls = pack.photoManifest.map((entry) => entry.url);
    expect(photoUrls).not.toContain("https://cdn.example.com/draft.jpg");
    expect(photoUrls).not.toContain("https://cdn.example.com/archived.jpg");
  });

  it("defaults audit pack network metadata to mainnet with the mainnet notice", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    expect(pack.network).toBe("mainnet");
    expect(pack.isTestnet).toBe(false);
    expect(pack.networkNotice).toBe(GROVE_AUDIT_PACK_MAINNET_NOTICE);
    expect(pack.networkNotice).toBe(
      "Verified MitiMara Pi Mainnet reforestation ledger export (not certified carbon credits or legal land ownership).",
    );
  });

  it("stamps testnet network metadata and an unmissable notice when isTestnet is true", () => {
    const pack = buildGroveAuditPack({
      grove: GROVE,
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
      isTestnet: true,
    });

    expect(pack.network).toBe("testnet");
    expect(pack.isTestnet).toBe(true);
    expect(pack.networkNotice).toBe(GROVE_AUDIT_PACK_TESTNET_NOTICE);
    expect(pack.networkNotice).toBe(
      "TESTNET PREVIEW: Generated from MitiMara Testnet staging data. Not verified Pi Mainnet reforestation impact.",
    );
    expect(pack.metrics.verifiedPlantings).toBe(2);
  });

  it("builds network-aware audit pack filenames and response header values", () => {
    expect(getGroveAuditPackFilename("lagos-canopy", true)).toBe(
      "lagos-canopy-testnet-audit-pack.geojson",
    );
    expect(getGroveAuditPackFilename("lagos-canopy", false)).toBe(
      "lagos-canopy-audit-pack.geojson",
    );
    expect(getGroveAuditPackFilename("Lagos Canopy!!", true)).toBe(
      "LagosCanopy-testnet-audit-pack.geojson",
    );

    expect(getGroveAuditPackNetwork(true)).toBe("testnet");
    expect(getGroveAuditPackNetwork(false)).toBe("mainnet");
    expect(getGroveAuditPackNetworkNotice(true)).toBe(
      GROVE_AUDIT_PACK_TESTNET_NOTICE,
    );
    expect(getGroveAuditPackNetworkNotice(false)).toBe(
      GROVE_AUDIT_PACK_MAINNET_NOTICE,
    );
    expect(GROVE_AUDIT_PACK_NETWORK_HEADER).toBe("X-MitiMara-Network");
  });

  it("derives the public Grove center from the Res-8 coverage centroid unless isPublicExactPin is true", () => {
    const [centroidLat, centroidLng] = cellToLatLng(GROVE.h3Coverage[0]!);
    const pack = buildGroveAuditPack({
      grove: { ...GROVE, isPublicExactPin: false },
      trees: TREES,
      bounties: BOUNTIES,
      generatedAt: GENERATED_AT,
    });

    expect(pack.grove.centerPrecision).toBe("h3_res8_approximate");
    expect(pack.grove.centerLatitude).toBeCloseTo(centroidLat, 10);
    expect(pack.grove.centerLongitude).toBeCloseTo(centroidLng, 10);
    expect(JSON.stringify(pack.grove)).not.toContain(String(GROVE.centerLatitude));
    expect(JSON.stringify(pack.grove)).not.toContain(String(GROVE.centerLongitude));
  });
});
