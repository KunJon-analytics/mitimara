import { describe, expect, it, vi } from "vitest";

import {
  adRewardConfig,
  adoptionConfig,
  groveConfig,
  operationalPointsConfig,
} from "@/config/rules";
import {
  buildGrovesDirectoryJsonLd,
  buildGroveJsonLd,
} from "@/lib/seo/json-ld";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";

const BASE = "https://mitimara.com";

const queryMocks = vi.hoisted(() => ({
  getPublicTreeSitemapItems: vi.fn(async () => []),
  getPublicGroveSitemapItems: vi.fn(async () => [] as Array<{
    slug: string;
    updatedAt: string;
  }>),
}));

vi.mock("@/env.mjs", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://mitimara.com" },
}));

vi.mock("@/lib/content/utils", () => ({
  getBlogPosts: () => [],
  getLegalPosts: () => [],
  getContentPosts: () => [],
  getDocPosts: () => [],
}));

vi.mock("@/lib/queries", () => ({
  getPublicTreeSitemapItems: queryMocks.getPublicTreeSitemapItems,
  getPublicGroveSitemapItems: queryMocks.getPublicGroveSitemapItems,
}));

import sitemap from "@/app/sitemap";

describe("buildGroveJsonLd", () => {
  const grove = {
    slug: "lagos-canopy",
    name: "Lagos Canopy",
    orgName: "Canopy Friends",
    description: "Urban canopy restoration in Lagos.",
    plantingTarget: 100,
    centerLatitude: 6.5244,
    centerLongitude: 3.3792,
    h3Coverage: ["882a100d29fffff", "882a100d2bfffff"],
    metrics: {
      submittedTrees: 12,
      verifiedPlantings: 9,
      survived90Days: 6,
      survived365Days: 3,
      activeParticipants: 4,
      linkedBountiesCount: 2,
      rolloverBountiesCount: 1,
      h3CellCount: 2,
    },
    // Extra private fields that must never leak into structured data.
    sponsorUserId: "sponsor-secret-id",
    trees: [
      {
        id: "tree-secret-id",
        latitude: 6.52441234,
        longitude: 3.37921234,
        h3Res9: "89589c98413ffff",
        isPublicExactPin: false,
      },
    ],
  };

  it("emits a CollectionPage with metrics, exact public center when opted in, and breadcrumbs", () => {
    const doc = buildGroveJsonLd(
      { ...grove, isPublicExactPin: true },
      `${BASE}/`,
    );
    expect(doc["@context"]).toBe("https://schema.org");

    const page = doc["@graph"][0] as Record<string, unknown>;
    expect(page["@type"]).toBe("CollectionPage");
    expect(page.name).toBe("Lagos Canopy");
    expect(page.url).toBe(`${BASE}/groves/lagos-canopy`);
    expect(page.description).toContain("Urban canopy restoration in Lagos.");
    expect(page.description).toContain("not certified carbon credits");
    expect(page.description).toContain("not legal land or tree ownership");
    expect(page.publisher).toEqual({
      "@type": "Organization",
      name: "Canopy Friends",
    });
    expect(page.spatialCoverage).toEqual({
      "@type": "Place",
      name: "Lagos Canopy territory center",
      geo: {
        "@type": "GeoCoordinates",
        latitude: 6.5244,
        longitude: 3.3792,
      },
    });

    const metrics = page.additionalProperty as Array<
      Record<string, unknown>
    >;
    const byName = new Map(metrics.map((entry) => [entry.name, entry.value]));
    expect(byName.get("Verified plantings")).toBe(9);
    expect(byName.get("90-day survivors")).toBe(6);
    expect(byName.get("1-year matured Trees")).toBe(3);
    expect(byName.get("Planting target")).toBe(100);
    expect(byName.get("Linked Local Bounties")).toBe(2);
    expect(byName.get("Active participants")).toBe(4);

    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, name: "Home", item: BASE }),
        expect.objectContaining({
          position: 2,
          name: "Sponsor Groves",
          item: `${BASE}/groves`,
        }),
        expect.objectContaining({
          position: 3,
          name: "Lagos Canopy",
          item: `${BASE}/groves/lagos-canopy`,
        }),
      ],
    });
  });

  it("never exposes private tree coordinates, tree ids, or sponsor Pi identifiers", () => {
    const serialized = JSON.stringify(buildGroveJsonLd(grove, BASE));

    expect(serialized).not.toContain("6.52441234");
    expect(serialized).not.toContain("3.37921234");
    expect(serialized).not.toContain("tree-secret-id");
    expect(serialized).not.toContain("sponsor-secret-id");
    expect(serialized).not.toContain("89589c98413ffff");
  });

  it("withholds exact Grove center coordinates and emits only Res-8 approximate territory metadata unless isPublicExactPin is true", () => {
    const doc = buildGroveJsonLd(grove, BASE);
    const page = doc["@graph"][0] as Record<string, unknown>;
    const spatialCoverage = page.spatialCoverage as Record<string, unknown>;

    expect(spatialCoverage["@type"]).toBe("Place");
    expect(spatialCoverage.name).toBe(
      "Lagos Canopy approximate H3 Res-8 territory",
    );
    expect(spatialCoverage).not.toHaveProperty("geo");
    expect(spatialCoverage.description).toContain("H3 resolution-8");
    expect(spatialCoverage.description).toContain("exact Grove coordinates are withheld");

    const serialized = JSON.stringify(doc);
    expect(serialized).not.toContain("6.5244");
    expect(serialized).not.toContain("3.3792");
  });

  it("omits spatialCoverage when no finite public center is supplied", () => {
    const doc = buildGroveJsonLd(
      {
        ...grove,
        centerLatitude: Number.NaN,
        centerLongitude: Number.NaN,
        h3Coverage: [],
        isPublicExactPin: true,
        orgName: null,
      },
      BASE,
    );
    const page = doc["@graph"][0] as Record<string, unknown>;
    expect(page).not.toHaveProperty("spatialCoverage");
    expect(page).not.toHaveProperty("publisher");
  });
});

describe("buildGrovesDirectoryJsonLd", () => {
  it("emits a CollectionPage plus BreadcrumbList for /groves", () => {
    const doc = buildGrovesDirectoryJsonLd(BASE);
    expect(doc["@context"]).toBe("https://schema.org");
    expect(doc["@graph"][0]).toMatchObject({
      "@type": "CollectionPage",
      url: `${BASE}/groves`,
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, name: "Home", item: BASE }),
        expect.objectContaining({
          position: 2,
          name: "Sponsor Groves",
          item: `${BASE}/groves`,
        }),
      ],
    });
  });

  it("records the Grove count when supplied", () => {
    const doc = buildGrovesDirectoryJsonLd(`${BASE}/`, 4);
    expect(doc["@graph"][0]).toMatchObject({
      "@type": "CollectionPage",
      url: `${BASE}/groves`,
      numberOfItems: 4,
    });
  });
});

describe("buildLlmsTxt Phase 5 rules", () => {
  const text = buildLlmsTxt({
    baseUrl: `${BASE}/`,
    posts: [],
    docs: [
      {
        slug: "groves-and-adoption",
        title: "Groves and Adoption",
        summary: "Adopt-a-Tree, Adopt-a-Hex, Sponsor Groves, audit pack, and embed widget.",
      },
    ],
  });

  it("links /groves and /docs/groves-and-adoption", () => {
    expect(text).toContain(`[Sponsor Groves](${BASE}/groves)`);
    expect(text).toContain(`[Groves and Adoption](${BASE}/docs/groves-and-adoption)`);
    expect(text).toContain(`/docs/groves-and-adoption`);
  });

  it("interpolates adoption, grove, and ad reward rules from config/rules.ts", () => {
    const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
    const treeEscrowPct = 100 - treePotPct;
    const hexPotPct = Math.round(adoptionConfig.hexPotFraction * 100);

    expect(text).toContain(
      `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`,
    );
    expect(text).toContain(`${treePotPct}%`);
    expect(text).toContain(`${treeEscrowPct}%`);
    expect(text).toContain(
      `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`,
    );
    expect(text).toContain(`${hexPotPct}%`);
    expect(text).toContain(
      `Trust Score >= ${groveConfig.minCreatorTrustScore}`,
    );
    expect(text).toContain(`${groveConfig.creationFeePi} Pi`);
    expect(text).toContain("Res-9");
    expect(text).toContain("Verified Impact Widget");
    expect(text).toContain("not certified carbon credits");
    expect(text).toContain("not legal land or tree ownership");

    expect(text).toContain(
      `+${adRewardConfig.pointsPerRewardedAd} operational Ecosystem Points`,
    );
    expect(text).toContain(
      `up to the ${operationalPointsConfig.activitySoftCap}-point soft cap`,
    );
    expect(text).toContain(
      `+${adRewardConfig.freeAiRecsPerRewardedAd} free AI Tree Recommendation`,
    );
    expect(text).toContain(
      `${adRewardConfig.maxRewardedAdsPerUtcDay} per UTC day`,
    );
    expect(text).toContain(`${adRewardConfig.epochSharesGranted} Epoch Shares`);
    expect(text).toContain(
      `${adRewardConfig.policingPointsGranted} Policing Points`,
    );
  });

  it("keeps the KYC guardrail and roadmap boundary alongside Release 3 rules", () => {
    expect(text).toContain(
      "Pi KYC proves personhood, not honesty or proximity",
    );
    expect(text).toContain("Planned roadmap (not live yet)");
    expect(text).toContain("waste, water, and cleanup");
  });

  it("flags Pi.Ads as feature-flagged and pending Pi Core Team approval", () => {
    expect(text).toContain("PI_ADS_ENABLED");
    expect(text).toContain("NEXT_PUBLIC_PI_ADS_ENABLED");
    expect(text).toContain("feature flag");
    expect(text).toContain("pending Pi Core Team approval");
    expect(text).toContain("GET /v2/ads_network/status/{adId}");
    expect(text).toContain('mediator_ack_status === "granted"');
    expect(text).toMatch(/not active until Pi Core Team/i);
  });
});

describe("sitemap grove entries", () => {
  it("adds /groves plus capped public grove entries deduped by URL", async () => {
    queryMocks.getPublicGroveSitemapItems.mockResolvedValue([
      { slug: "lagos-canopy", updatedAt: "2027-01-02T00:00:00.000Z" },
      { slug: "lagos-canopy", updatedAt: "2027-01-02T00:00:00.000Z" },
      { slug: "accra-grove", updatedAt: "2027-01-01T00:00:00.000Z" },
    ]);

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(queryMocks.getPublicGroveSitemapItems).toHaveBeenCalledWith(200);
    expect(entries).toContainEqual({ url: `${BASE}/groves` });
    expect(entries).toContainEqual({
      url: `${BASE}/groves/lagos-canopy`,
      lastModified: "2027-01-02T00:00:00.000Z",
    });
    expect(entries).toContainEqual({
      url: `${BASE}/groves/accra-grove`,
      lastModified: "2027-01-01T00:00:00.000Z",
    });
    expect(new Set(urls).size).toBe(urls.length);
  });
});
