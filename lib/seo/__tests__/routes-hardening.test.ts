import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBlogPosts: vi.fn(() => []),
  getLegalPosts: vi.fn(() => []),
  getContentPosts: vi.fn(() => []),
  getDocPosts: vi.fn(() => []),
  getPublicTreeSitemapItems: vi.fn(async () => []),
  getPublicGroveSitemapItems: vi.fn(async () => []),
  getSiteStats: vi.fn(async () => ({ activeCountries: 3 })),
  getPublicGroveBySlug: vi.fn(async () => null),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/env.mjs", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://www.mitimara.com/" },
}));

vi.mock("@/lib/content/utils", () => ({
  getBlogPosts: mocks.getBlogPosts,
  getLegalPosts: mocks.getLegalPosts,
  getContentPosts: mocks.getContentPosts,
  getDocPosts: mocks.getDocPosts,
}));

vi.mock("@/lib/queries", () => ({
  getPublicTreeSitemapItems: mocks.getPublicTreeSitemapItems,
  getPublicGroveSitemapItems: mocks.getPublicGroveSitemapItems,
  getSiteStats: mocks.getSiteStats,
  getPublicGroveBySlug: mocks.getPublicGroveBySlug,
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

import { GET as getFeed } from "@/app/(marketing)/blog/feed.xml/route";
import EmbedGrovePage from "@/app/embed/groves/[slug]/page";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import robots from "@/app/robots";
import { ogMetadata, twitterMetadata } from "@/app/shared-metadata";
import sitemap from "@/app/sitemap";

const ORIGINAL_ENV = {
  VERCEL_URL: process.env.VERCEL_URL,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_SITE_ENV: process.env.NEXT_PUBLIC_SITE_ENV,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getBlogPosts.mockReturnValue([]);
  mocks.getLegalPosts.mockReturnValue([]);
  mocks.getContentPosts.mockReturnValue([]);
  mocks.getDocPosts.mockReturnValue([]);
  mocks.getPublicTreeSitemapItems.mockResolvedValue([]);
  mocks.getPublicGroveSitemapItems.mockResolvedValue([]);
  mocks.getSiteStats.mockResolvedValue({ activeCountries: 3 });
  mocks.getPublicGroveBySlug.mockResolvedValue(null);
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SITE_ENV = "production";
  delete process.env.VERCEL_URL;
});

afterEach(() => {
  restoreEnv();
});

describe("sitemap hardening", () => {
  it("returns valid URLs without throwing when grove lookup fails and excludes /llms.txt", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.getPublicGroveSitemapItems.mockRejectedValueOnce(
        new Error("database offline"),
      );

      const entries = await sitemap();
      const urls = entries.map((entry) => entry.url);

      expect(mocks.getPublicGroveSitemapItems).toHaveBeenCalledWith(200);
      expect(urls).toContain("https://www.mitimara.com/groves");
      expect(urls).not.toContain("https://www.mitimara.com/llms.txt");
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url.startsWith("https://www.mitimara.com")).toBe(true);
        expect(url.replace(/^https:\/\//, "")).not.toContain("//");
      }
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("GET /llms.txt", () => {
  it("returns 200 and omits the country line when getSiteStats rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.getSiteStats.mockRejectedValueOnce(new Error("database offline"));

      const response = await getLlmsTxt();
      const text = await response.text();

      expect(response.status).toBe(200);
      expect(text).toContain("# MitiMara");
      expect(text).toContain("Live on Pi Mainnet.");
      expect(text).not.toContain("countries");
      expect(text).not.toContain("undefined");
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("embed grove page", () => {
  it("calls notFound() when the grove lookup returns null", async () => {
    mocks.getPublicGroveBySlug.mockResolvedValueOnce(null);

    await expect(
      EmbedGrovePage({
        params: Promise.resolve({ slug: "missing-grove" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mocks.getPublicGroveBySlug).toHaveBeenCalledWith("missing-grove");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });
});

describe("robots", () => {
  it("trims a trailing slash from NEXT_PUBLIC_APP_URL in the sitemap URL", () => {
    const result = robots();

    expect(result.sitemap).toBe("https://www.mitimara.com/sitemap.xml");
    expect(result.sitemap).not.toContain("//sitemap.xml");
  });
});

describe("GET /blog/feed.xml", () => {
  it("uses NEXT_PUBLIC_APP_URL instead of preview VERCEL_URL and has no stray quote in description", async () => {
    process.env.VERCEL_URL = "preview-abc.vercel.app";

    const response = await getFeed();
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml).toContain("https://www.mitimara.com/blog/feed.xml");
    expect(xml).toContain("<link>https://www.mitimara.com</link>");
    expect(xml).not.toContain("preview-abc.vercel.app");
    expect(xml).toContain("<![CDATA[MitiMara blog feed]]>");
    expect(xml).not.toContain('blog feed"');
  });
});

describe("shared metadata", () => {
  it("sets Twitter site and creator plus 1200x630 OG and Twitter image descriptors", () => {
    expect(twitterMetadata).toMatchObject({
      site: "@MitimaraPi",
      creator: "@MitimaraPi",
    });
    expect(twitterMetadata?.images).toEqual([
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        alt: expect.any(String),
      },
    ]);
    expect(ogMetadata?.images).toEqual([
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        alt: expect.any(String),
      },
    ]);
  });
});
