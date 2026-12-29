import { describe, expect, it } from "vitest";

import {
  buildChunkId,
  buildRecommendationPrompt,
  buildTreeRecommendationEventId,
  chunkMarkdownDocument,
  chunkText,
  climateZoneFallback,
  httpsUrlOrNull,
  parseSitemapUrls,
  recommendationSchema,
  stripHtmlToText,
  DEFAULT_MARKDOWN_CHUNK_OVERLAP,
  DEFAULT_MARKDOWN_CHUNK_SIZE,
  DEFAULT_REINDEX_CHUNK_OVERLAP,
  DEFAULT_REINDEX_CHUNK_SIZE,
} from "@/lib/ai/rules";
import type {
  KnowledgeDocument,
  TreeRecommendationFields,
} from "@/lib/ai/types";

const validRecommendation: TreeRecommendationFields = {
  commonName: "Mango",
  scientificName: "Mangifera indica",
  description: "A tropical fruit tree.",
  plantingSeason: "Rainy season",
  plantingDepth: "50 cm",
  spacing: "8 meters",
  wateringNeeds: "Regular watering while young",
  sunlightNeeds: "Full sun",
  soilRequirements: "Well-drained loam",
  growthRate: "Fast",
  matureHeight: "20 meters",
  matureWidth: "15 meters",
  recommendedClimate: "Tropical",
  nativeToRegion: true,
  indigenousUses: "Fruit and shade",
  carbonSequestration: "High",
  wildlifeValue: "Birds and insects",
  otherBenefits: "Food security",
  recommendationReason: "Thrives in the local climate.",
};

const SHORT_RECOMMENDATION_FIELDS = [
  "commonName",
  "scientificName",
  "plantingSeason",
  "plantingDepth",
  "spacing",
  "growthRate",
  "matureHeight",
  "matureWidth",
  "recommendedClimate",
] as const;

const MEDIUM_RECOMMENDATION_FIELDS = [
  "wateringNeeds",
  "sunlightNeeds",
  "soilRequirements",
  "carbonSequestration",
  "wildlifeValue",
] as const;

const LONG_RECOMMENDATION_FIELDS = [
  "description",
  "otherBenefits",
  "recommendationReason",
] as const;

const REQUIRED_RECOMMENDATION_STRING_FIELDS = [
  ...SHORT_RECOMMENDATION_FIELDS,
  ...MEDIUM_RECOMMENDATION_FIELDS,
  ...LONG_RECOMMENDATION_FIELDS,
] as const;

describe("recommendation rules", () => {
  it("validates all 19 fields with recommendationSchema", () => {
    const shape = (
      recommendationSchema as unknown as {
        shape: Record<string, unknown>;
      }
    ).shape;
    expect(Object.keys(shape)).toHaveLength(19);
    expect(Object.keys(shape).sort()).toEqual(
      Object.keys(validRecommendation).sort(),
    );

    const parsed = recommendationSchema.safeParse(validRecommendation);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual(validRecommendation);
    }

    expect(
      recommendationSchema.safeParse({
        ...validRecommendation,
        nativeToRegion: "yes",
      }).success,
    ).toBe(false);
    const missing = { ...validRecommendation } as Record<string, unknown>;
    delete missing.commonName;
    expect(recommendationSchema.safeParse(missing).success).toBe(false);
  });

  it("trims every string field and allows an empty indigenousUses value", () => {
    const padded: Record<string, unknown> = { ...validRecommendation };
    for (const field of [
      ...REQUIRED_RECOMMENDATION_STRING_FIELDS,
      "indigenousUses",
    ] as const) {
      padded[field] = `  ${validRecommendation[field]}  `;
    }

    const parsed = recommendationSchema.safeParse(padded);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual(validRecommendation);
    }

    for (const empty of ["", "   ", "\t\n"]) {
      const withEmptyUses = recommendationSchema.safeParse({
        ...validRecommendation,
        indigenousUses: empty,
      });
      expect(withEmptyUses.success).toBe(true);
      if (withEmptyUses.success) {
        expect(withEmptyUses.data.indigenousUses).toBe("");
      }
    }
  });

  it("rejects blank or whitespace-only required strings but not nativeToRegion", () => {
    for (const field of REQUIRED_RECOMMENDATION_STRING_FIELDS) {
      for (const blank of ["", "   ", "\t\n"]) {
        expect(
          recommendationSchema.safeParse({
            ...validRecommendation,
            [field]: blank,
          }).success,
          field,
        ).toBe(false);
      }
    }

    expect(
      recommendationSchema.safeParse({
        ...validRecommendation,
        nativeToRegion: false,
      }).success,
    ).toBe(true);
  });

  it("bounds string lengths at 120, 300, and 1000 characters (indigenousUses max 1000)", () => {
    for (const field of SHORT_RECOMMENDATION_FIELDS) {
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(120),
        }).success,
        `${field} 120`,
      ).toBe(true);
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(121),
        }).success,
        `${field} 121`,
      ).toBe(false);
    }

    for (const field of MEDIUM_RECOMMENDATION_FIELDS) {
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(300),
        }).success,
        `${field} 300`,
      ).toBe(true);
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(301),
        }).success,
        `${field} 301`,
      ).toBe(false);
    }

    for (const field of LONG_RECOMMENDATION_FIELDS) {
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(1000),
        }).success,
        `${field} 1000`,
      ).toBe(true);
      expect(
        recommendationSchema.safeParse({
          ...validRecommendation,
          [field]: "a".repeat(1001),
        }).success,
        `${field} 1001`,
      ).toBe(false);
    }

    expect(
      recommendationSchema.safeParse({
        ...validRecommendation,
        indigenousUses: "a".repeat(1000),
      }).success,
    ).toBe(true);
    expect(
      recommendationSchema.safeParse({
        ...validRecommendation,
        indigenousUses: "a".repeat(1001),
      }).success,
    ).toBe(false);
  });

  it("builds a recommendation prompt containing only location and climate values", () => {
    const prompt = buildRecommendationPrompt({
      latitude: 12.34,
      longitude: -56.78,
      climateZone: "Tropical",
    });
    expect(prompt).toContain("12.34");
    expect(prompt).toContain("-56.78");
    expect(prompt).toContain("Tropical");
    expect(prompt).not.toMatch(/soil/i);
    expect(prompt).not.toContain("undefined");
  });

  it("covers every latitude band in climateZoneFallback", () => {
    expect(climateZoneFallback(66.6)).toBe("Arctic");
    expect(climateZoneFallback(66.5)).toBe("Boreal");
    expect(climateZoneFallback(50.1)).toBe("Boreal");
    expect(climateZoneFallback(50)).toBe("Temperate");
    expect(climateZoneFallback(40.1)).toBe("Temperate");
    expect(climateZoneFallback(40)).toBe("Subtropical");
    expect(climateZoneFallback(23.6)).toBe("Subtropical");
    expect(climateZoneFallback(23.5)).toBe("Tropical");
    expect(climateZoneFallback(0)).toBe("Tropical");
    expect(climateZoneFallback(-23.5)).toBe("Subtropical");
    expect(climateZoneFallback(-39.9)).toBe("Subtropical");
    expect(climateZoneFallback(-40)).toBe("Temperate");
    expect(climateZoneFallback(-49.9)).toBe("Temperate");
    expect(climateZoneFallback(-50)).toBe("Subpolar");
    expect(climateZoneFallback(-80)).toBe("Subpolar");
  });
});

describe("httpsUrlOrNull", () => {
  it("accepts https image URLs and rejects insecure, credentialed, malformed, and blank values", () => {
    expect(
      httpsUrlOrNull("https://images.unsplash.com/photo-123?ixid=abc&w=800"),
    ).toBe("https://images.unsplash.com/photo-123?ixid=abc&w=800");
    expect(httpsUrlOrNull("http://images.unsplash.com/photo-123")).toBeNull();
    expect(httpsUrlOrNull("javascript:alert(1)")).toBeNull();
    expect(
      httpsUrlOrNull("https://user:pass@images.unsplash.com/photo-123"),
    ).toBeNull();
    expect(
      httpsUrlOrNull("https://user@images.unsplash.com/photo-123"),
    ).toBeNull();
    expect(httpsUrlOrNull("not a url")).toBeNull();
    expect(httpsUrlOrNull("https://")).toBeNull();
    expect(httpsUrlOrNull("")).toBeNull();
    expect(httpsUrlOrNull("   ")).toBeNull();
  });
});

describe("event IDs", () => {
  it("builds the deterministic tree recommendation event ID", () => {
    expect(buildTreeRecommendationEventId("req-1")).toBe(
      "ai:tree-recommendation:req-1",
    );
  });
});

describe("parseSitemapUrls", () => {
  it("extracts and deduplicates same-origin URLs while dropping cross-origin and non-http(s) entries", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://example.com/a</loc></url>
        <url><loc><![CDATA[https://example.com/b]]></loc></url>
        <url><loc>https://example.com/a</loc></url>
        <url><loc>https://other.example.com/x</loc></url>
        <url><loc>http://example.com/old</loc></url>
        <url><loc>ftp://example.com/file</loc></url>
        <url><loc>javascript:alert(1)</loc></url>
      </urlset>`;

    expect(parseSitemapUrls(xml, "https://example.com/sitemap.xml")).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
  });
});

describe("stripHtmlToText", () => {
  it("removes script/style/noscript and tags, decodes entities, and normalizes whitespace", () => {
    const html = `<!DOCTYPE html>
      <html>
        <head>
          <style>.hidden { color: red; }</style>
          <script>alert("danger")</script>
          <noscript>Enable JavaScript</noscript>
        </head>
        <body>
          <h1>Hello&nbsp;&amp; Welcome</h1>
          <p>Line &lt;one&gt; &quot;quoted&quot; &#39;single&#39;</p>
        </body>
      </html>`;

    const text = stripHtmlToText(html);
    expect(text).toBe(
      `Hello & Welcome Line <one> "quoted" 'single'`,
    );
    expect(text).not.toContain("alert");
    expect(text).not.toContain(".hidden");
    expect(text).not.toContain("Enable JavaScript");
  });
});

describe("chunkText", () => {
  it("returns no chunks for blank text and rejects invalid overlap", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\t ")).toEqual([]);
    expect(() => chunkText("abcdef", 10, 10)).toThrow();
    expect(() => chunkText("abcdef", 10, 12)).toThrow();
    expect(() => chunkText("abcdef", 0, 0)).toThrow();
  });

  it("produces 600/20 overlapping chunks advancing by 580", () => {
    const text = "abcdefghij".repeat(130);
    const chunks = chunkText(text);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toBe(text.slice(0, 600));
    expect(chunks[1]).toBe(text.slice(580, 1_180));
    expect(chunks[2]).toBe(text.slice(1_160));
    expect(chunks[0]?.slice(-20)).toBe(chunks[1]?.slice(0, 20));
    expect(chunks).toHaveLength(
      chunkText(text, DEFAULT_REINDEX_CHUNK_SIZE, DEFAULT_REINDEX_CHUNK_OVERLAP)
        .length,
    );
    expect(chunkText("short text")).toEqual(["short text"]);
  });
});

describe("chunkMarkdownDocument", () => {
  const doc: KnowledgeDocument = {
    source: "/docs/example",
    title: "Example Guide",
    layer: "technical",
    content: `# Example Guide

Intro paragraph.

## Planting

Plant the tree carefully.

### Checking

Check the tree within two days.

## Empty

## Rewards

${"reward ".repeat(220)}`,
  };

  it("uses 1,100/120 markdown defaults and prefixes each chunk with title and section", () => {
    expect(DEFAULT_MARKDOWN_CHUNK_SIZE).toBe(1_100);
    expect(DEFAULT_MARKDOWN_CHUNK_OVERLAP).toBe(120);

    const chunks = chunkMarkdownDocument(doc);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(1_100);
      expect(chunk.text.startsWith(`[Example Guide — ${chunk.section}]\n`)).toBe(
        true,
      );
    }
    expect(chunks.some((chunk) => chunk.section === "Overview")).toBe(true);
    expect(chunks.some((chunk) => chunk.section === "Planting")).toBe(true);
    expect(chunks.some((chunk) => chunk.section === "Checking")).toBe(true);
    expect(chunks.some((chunk) => chunk.section === "Empty")).toBe(false);
    expect(
      chunks.filter((chunk) => chunk.section === "Rewards").length,
    ).toBeGreaterThan(1);
    expect(
      chunks
        .map((chunk) => chunk.text)
        .join("\n")
        .includes("Intro paragraph."),
    ).toBe(true);
  });

  it("keeps reduced body chunks under custom limits and validates arguments", () => {
    const chunks = chunkMarkdownDocument(doc, 200, 20);
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(200);
      expect(chunk.text).toContain(`[Example Guide — ${chunk.section}]\n`);
    }
    expect(() => chunkMarkdownDocument(doc, 10, 10)).toThrow();
    expect(() => chunkMarkdownDocument(doc, 0, 0)).toThrow();
  });
});

describe("buildChunkId", () => {
  it("returns a deterministic SHA-256-based ID for identical source, index, and text", () => {
    const id = buildChunkId("https://example.com/a", 0, "some chunk text");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(buildChunkId("https://example.com/a", 0, "some chunk text")).toBe(
      id,
    );
    expect(buildChunkId("https://example.com/b", 0, "some chunk text")).not.toBe(
      id,
    );
    expect(buildChunkId("https://example.com/a", 1, "some chunk text")).not.toBe(
      id,
    );
    expect(buildChunkId("https://example.com/a", 0, "other text")).not.toBe(id);
  });
});
