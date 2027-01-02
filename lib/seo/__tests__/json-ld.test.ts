import { describe, expect, it } from "vitest";

import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  buildDocArticleJsonLd,
  buildDocsDirectoryJsonLd,
  buildHomeJsonLd,
  buildTreeDetailJsonLd,
  buildTreesDirectoryJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";

const BASE = "https://mitimara.com";

describe("serializeJsonLd", () => {
  it("escapes HTML-breaking characters to prevent script breakout", () => {
    const output = serializeJsonLd({
      name: `</script><img src=x onerror="alert(1)"> & 'test'`,
    });

    expect(output).not.toContain("</script>");
    expect(output).toContain("\\u003c/script\\u003e");
    expect(output).toContain("\\u003e");
    expect(output).toContain("\\u0026");
    expect(JSON.parse(output).name).toBe(
      `</script><img src=x onerror="alert(1)"> & 'test'`,
    );
  });
});

describe("buildHomeJsonLd", () => {
  it("emits Organization, WebSite (no SearchAction), and SoftwareApplication", () => {
    const doc = buildHomeJsonLd(`${BASE}/`);
    expect(doc["@context"]).toBe("https://schema.org");

    const types = doc["@graph"].map((node) => node["@type"]);
    expect(types).toEqual([
      "Organization",
      "WebSite",
      "SoftwareApplication",
    ]);

    const org = doc["@graph"][0] as Record<string, unknown>;
    expect(org["@id"]).toBe(`${BASE}/#organization`);
    expect(org.url).toBe(BASE);
    expect(org.logo).toBe(`${BASE}/logo-green.png`);
    expect(Array.isArray(org.sameAs)).toBe(true);
    expect((org.sameAs as string[]).length).toBe(3);

    const website = doc["@graph"][1] as Record<string, unknown>;
    expect(website).not.toHaveProperty("potentialAction");

    const app = doc["@graph"][2] as Record<string, unknown>;
    expect(app.offers).toEqual({
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    });
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("builds 1-indexed absolute ListItem entries", () => {
    const doc = buildBreadcrumbJsonLd(BASE, [
      { name: "Home", path: "/" },
      { name: "Trees Map", path: "/trees" },
    ]);

    expect(doc["@context"]).toBe("https://schema.org");
    expect(doc["@type"]).toBe("BreadcrumbList");
    expect(doc.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: BASE,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Trees Map",
        item: `${BASE}/trees`,
      },
    ]);
  });
});

describe("buildTreesDirectoryJsonLd", () => {
  it("combines CollectionPage and BreadcrumbList", () => {
    const doc = buildTreesDirectoryJsonLd(BASE, 42);
    expect(doc["@graph"][0]).toMatchObject({
      "@type": "CollectionPage",
      url: `${BASE}/trees`,
      numberOfItems: 42,
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
    });
  });
});

describe("buildTreeDetailJsonLd", () => {
  it("includes Place with GeoCoordinates, optional image, and BreadcrumbList", () => {
    const doc = buildTreeDetailJsonLd(BASE, {
      id: "cm000abcdef",
      latitude: 6.5244,
      longitude: 3.3792,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      planterUsername: "alice",
      statusLabel: "Verified Authentic",
      verificationCount: 2,
      imageUrl: "https://res.cloudinary.com/demo/image/upload/tree.jpg",
    });

    const place = doc["@graph"][0] as Record<string, unknown>;
    expect(place["@type"]).toBe("Place");
    expect(place.name).toBe("Tree #abcdef");
    expect(place.url).toBe(`${BASE}/trees/cm000abcdef`);
    expect(place.image).toBe(
      "https://res.cloudinary.com/demo/image/upload/tree.jpg",
    );
    expect(place.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 6.5244,
      longitude: 3.3792,
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, name: "Home", item: BASE }),
        expect.objectContaining({
          position: 2,
          name: "Trees Map",
          item: `${BASE}/trees`,
        }),
        expect.objectContaining({
          position: 3,
          name: "Tree #abcdef",
          item: `${BASE}/trees/cm000abcdef`,
        }),
      ],
    });
  });

  it("notes the approximate privacy zone for shielded trees while keeping Res-9 GeoCoordinates valid", () => {
    const doc = buildTreeDetailJsonLd(BASE, {
      id: "shielded123456",
      latitude: 6.524725,
      longitude: 3.379636,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      planterUsername: "alice",
      statusLabel: "Confirmed Real",
      verificationCount: 1,
      isPublicExactPin: false,
      zoneCode: "H3-89589C984",
    });

    const place = doc["@graph"][0] as Record<string, unknown>;
    expect(place.description).toContain("Approximate privacy zone H3-89589C984");
    expect(place.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 6.524725287774964,
      longitude: 3.3796361463612112,
    });
  });

  it("masks raw coordinates through the Res-9 centroid when isPublicExactPin is false", () => {
    const doc = buildTreeDetailJsonLd(BASE, {
      id: "shielded123456",
      latitude: 6.524379,
      longitude: 3.379206,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      planterUsername: "alice",
      statusLabel: "Confirmed Real",
      verificationCount: 1,
      isPublicExactPin: false,
      zoneCode: "H3-89589C984",
    });

    const place = doc["@graph"][0] as Record<string, unknown>;
    expect(JSON.stringify(place)).not.toContain("6.524379");
    expect(JSON.stringify(place)).not.toContain("3.379206");
    expect(place.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 6.524725287774964,
      longitude: 3.3796361463612112,
    });
  });

  it("omits image when imageUrl is not supplied", () => {
    const doc = buildTreeDetailJsonLd(BASE, {
      id: "tree123456",
      latitude: 0,
      longitude: 0,
      createdAt: "2026-12-01T00:00:00.000Z",
      planterUsername: "bob",
      statusLabel: "Awaiting Verification",
      verificationCount: 0,
    });

    expect(doc["@graph"][0]).not.toHaveProperty("image");
  });
});

describe("buildBlogPostingJsonLd", () => {
  it("builds BlogPosting with fallback image and BreadcrumbList", () => {
    const doc = buildBlogPostingJsonLd(BASE, {
      slug: "how-to-plant-a-tree",
      title: "How to Plant a Tree",
      summary: "Step-by-step guide.",
      publishedAt: "2025-01-14",
    });

    expect(doc["@graph"][0]).toMatchObject({
      "@type": "BlogPosting",
      headline: "How to Plant a Tree",
      description: "Step-by-step guide.",
      datePublished: "2025-01-14",
      url: `${BASE}/blog/how-to-plant-a-tree`,
      image: `${BASE}/assets/og/blog/default.png`,
    });
    expect(doc["@graph"][0]).toMatchObject({
      author: {
        "@type": "Organization",
        "@id": `${BASE}/#organization`,
        name: "MitiMara",
        url: BASE,
      },
      publisher: {
        "@type": "Organization",
        "@id": `${BASE}/#organization`,
        name: "MitiMara",
        url: BASE,
        logo: {
          "@type": "ImageObject",
          url: `${BASE}/logo-green.png`,
          width: 640,
          height: 640,
        },
      },
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
    });
  });

  it("emits dateModified from updatedAt while preserving datePublished", () => {
    const doc = buildBlogPostingJsonLd(BASE, {
      slug: "how-to-plant-a-tree",
      title: "How to Plant a Tree",
      summary: "Step-by-step guide.",
      publishedAt: "2025-01-14",
      updatedAt: "2026-12-31",
    });

    expect(doc["@graph"][0]).toMatchObject({
      "@type": "BlogPosting",
      datePublished: "2025-01-14",
      dateModified: "2026-12-31",
    });
  });

  it("falls back to publishedAt for dateModified when updatedAt is omitted", () => {
    const doc = buildBlogPostingJsonLd(BASE, {
      slug: "how-to-plant-a-tree",
      title: "How to Plant a Tree",
      summary: "Step-by-step guide.",
      publishedAt: "2025-01-14",
    });

    expect(doc["@graph"][0]).toMatchObject({
      datePublished: "2025-01-14",
      dateModified: "2025-01-14",
    });
  });
});

describe("buildDocsDirectoryJsonLd", () => {
  it("combines CollectionPage and BreadcrumbList for /docs", () => {
    const doc = buildDocsDirectoryJsonLd(BASE, 5);
    expect(doc["@graph"][0]).toMatchObject({
      "@type": "CollectionPage",
      url: `${BASE}/docs`,
      numberOfItems: 5,
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, name: "Home", item: BASE }),
        expect.objectContaining({
          position: 2,
          name: "Docs",
          item: `${BASE}/docs`,
        }),
      ],
    });
  });
});

describe("buildDocArticleJsonLd", () => {
  it("builds TechArticle with fallback image, category, and BreadcrumbList", () => {
    const doc = buildDocArticleJsonLd(BASE, {
      slug: "verification-and-survival",
      title: "Verification and Survival Rules",
      summary: "Exact verification rules.",
      publishedAt: "2026-12-28",
      category: "Verification",
    });

    expect(doc["@graph"][0]).toMatchObject({
      "@type": "TechArticle",
      headline: "Verification and Survival Rules",
      description: "Exact verification rules.",
      datePublished: "2026-12-28",
      url: `${BASE}/docs/verification-and-survival`,
      image: `${BASE}/assets/og/blog/default.png`,
      articleSection: "Verification",
    });
    expect(doc["@graph"][0]).toMatchObject({
      author: {
        "@type": "Organization",
        "@id": `${BASE}/#organization`,
        name: "MitiMara",
        url: BASE,
      },
      publisher: {
        "@type": "Organization",
        "@id": `${BASE}/#organization`,
        name: "MitiMara",
        url: BASE,
        logo: {
          "@type": "ImageObject",
          url: `${BASE}/logo-green.png`,
          width: 640,
          height: 640,
        },
      },
    });
    expect(doc["@graph"][1]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, name: "Home", item: BASE }),
        expect.objectContaining({
          position: 2,
          name: "Docs",
          item: `${BASE}/docs`,
        }),
        expect.objectContaining({
          position: 3,
          name: "Verification and Survival Rules",
          item: `${BASE}/docs/verification-and-survival`,
        }),
      ],
    });
  });

  it("omits articleSection when category is not supplied", () => {
    const doc = buildDocArticleJsonLd(BASE, {
      slug: "points-and-rewards",
      title: "Points and Rewards",
      summary: "Exact economy rules.",
      publishedAt: "2026-12-28",
    });

    expect(doc["@graph"][0]).not.toHaveProperty("articleSection");
  });

  it("emits dateModified from updatedAt while preserving datePublished", () => {
    const doc = buildDocArticleJsonLd(BASE, {
      slug: "verification-and-survival",
      title: "Verification and Survival Rules",
      summary: "Exact verification rules.",
      publishedAt: "2025-01-14",
      updatedAt: "2026-12-31",
    });

    expect(doc["@graph"][0]).toMatchObject({
      "@type": "TechArticle",
      datePublished: "2025-01-14",
      dateModified: "2026-12-31",
    });
  });

  it("falls back to publishedAt for dateModified when updatedAt is omitted", () => {
    const doc = buildDocArticleJsonLd(BASE, {
      slug: "points-and-rewards",
      title: "Points and Rewards",
      summary: "Exact economy rules.",
      publishedAt: "2026-12-28",
    });

    expect(doc["@graph"][0]).toMatchObject({
      datePublished: "2026-12-28",
      dateModified: "2026-12-28",
    });
  });
});
