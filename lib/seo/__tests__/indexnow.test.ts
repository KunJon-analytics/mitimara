import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  isProductionCanonicalHost,
  mapChangedFilesToUrls,
  submitIndexNowUrls,
} from "../indexnow";

const BASE = "https://www.mitimara.com";

describe("isProductionCanonicalHost", () => {
  it.each(["www.mitimara.com", "mitimara.com", "WWW.MITIMARA.COM"])(
    "accepts production canonical host %s",
    (host) => {
      expect(isProductionCanonicalHost(host)).toBe(true);
    },
  );

  it.each([
    "testnet.mitimara.com",
    "localhost:3000",
    "greenpi-abc.vercel.app",
    "www.mitimara.com.evil.com",
    "evilmitimara.com",
    "",
  ])("rejects non-production host %s", (host) => {
    expect(isProductionCanonicalHost(host)).toBe(false);
  });
});

describe("mapChangedFilesToUrls", () => {
  it("maps docs, blog, legal, and top-level content MDX files", () => {
    expect(
      mapChangedFilesToUrls(
        [
          "content/docs/getting-started.mdx",
          "content/blog/hello-world.mdx",
          "content/legal/terms.mdx",
          "content/about.mdx",
          "content/roadmap.mdx",
        ],
        BASE,
      ),
    ).toEqual(
      [
        `${BASE}/docs/getting-started`,
        `${BASE}/docs`,
        `${BASE}/blog/hello-world`,
        `${BASE}/blog`,
        `${BASE}/legal/terms`,
        `${BASE}/about`,
        `${BASE}/roadmap`,
      ].sort(),
    );
  });

  it("maps marketing pages, homepage components, and llms.txt sources", () => {
    expect(
      mapChangedFilesToUrls(
        [
          "app/(marketing)/page.tsx",
          "components/marketing/home/hero.tsx",
          "app/(marketing)/donate/page.tsx",
          "app/(marketing)/revenue-pots/page.tsx",
          "app/(marketing)/trees/page.tsx",
          "lib/seo/llms-txt.ts",
          "app/llms.txt/route.ts",
        ],
        `${BASE}/`,
      ),
    ).toEqual(
      [
        `${BASE}/`,
        `${BASE}/donate`,
        `${BASE}/revenue-pots`,
        `${BASE}/trees`,
        `${BASE}/llms.txt`,
      ].sort(),
    );
  });

  it("ignores test files, docs, superpowers, scratch, workflows, and scripts", () => {
    expect(
      mapChangedFilesToUrls(
        [
          "lib/__tests__/foo.test.ts",
          "content/docs/__tests__/hidden.mdx",
          "content/blog/post.test.mdx",
          "README.md",
          "docs/superpowers/plans/2026-12-31-plan.md",
          ".scratch/killer-app-roadmap/README.md",
          ".github/workflows/reindex.yml",
          "scripts/notify-indexnow.ts",
          "package.json",
          "pnpm-lock.yaml",
          "app/(marketing)/trees/[treeId]/page.tsx",
        ],
        BASE,
      ),
    ).toEqual([]);
  });

  it("deduplicates URLs and sorts deterministically", () => {
    expect(
      mapChangedFilesToUrls(
        [
          "content/docs/foo.mdx",
          "content/docs/foo.mdx",
          "content/docs/bar.mdx",
          "components/marketing/home/stats.tsx",
          "app/(marketing)/page.tsx",
          "lib/seo/llms-txt.ts",
          "app/llms.txt/route.ts",
        ],
        BASE,
      ),
    ).toEqual(
      [
        `${BASE}/docs`,
        `${BASE}/docs/bar`,
        `${BASE}/docs/foo`,
        `${BASE}/`,
        `${BASE}/llms.txt`,
      ].sort(),
    );
  });

  it("normalizes Windows separators", () => {
    expect(
      mapChangedFilesToUrls(["content\\blog\\windows-post.mdx"], BASE),
    ).toEqual([`${BASE}/blog`, `${BASE}/blog/windows-post`].sort());
  });
});

describe("submitIndexNowUrls", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("skips when the key is missing", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await submitIndexNowUrls({
      urls: [`${BASE}/blog/hello`],
      key: undefined,
      host: "www.mitimara.com",
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl,
    });

    expect(result).toEqual({ skipped: true, reason: "missing_key", count: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    "testnet.mitimara.com",
    "localhost:3000",
    "greenpi-abc.vercel.app",
  ])("skips non-production host %s", async (host) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await submitIndexNowUrls({
      urls: [`https://${host}/blog/hello`],
      key: "test-key-123",
      host,
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl,
    });

    expect(result).toEqual({
      skipped: true,
      reason: "non_production_host",
      count: 0,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips when there are no URLs", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await submitIndexNowUrls({
      urls: [],
      key: "test-key-123",
      host: "www.mitimara.com",
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl,
    });

    expect(result).toEqual({ skipped: true, reason: "no_urls", count: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("filters out mismatched and non-production URLs before submitting", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    const result = await submitIndexNowUrls({
      urls: [
        `${BASE}/blog/ok`,
        "https://testnet.mitimara.com/blog/nope",
        "https://evil.example/blog/nope",
        "http://www.mitimara.com/blog/insecure",
        "https://mitimara.com/blog/other-host",
        `${BASE}/blog/ok`,
      ],
      key: "test-key-123",
      host: "www.mitimara.com",
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ skipped: false, status: 200, count: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toMatchObject({
      urlList: [`${BASE}/blog/ok`],
    });
  });

  it("posts the exact payload to the IndexNow endpoint for www.mitimara.com", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    const urls = [`${BASE}/blog/hello`, `${BASE}/docs/guide`];
    const result = await submitIndexNowUrls({
      urls,
      key: "test-key-123",
      host: "www.mitimara.com",
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ skipped: false, status: 200, count: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "application/json; charset=utf-8",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      host: "www.mitimara.com",
      key: "test-key-123",
      keyLocation: `${BASE}/indexnow-key.txt`,
      urlList: urls,
    });
  });

  it("batches submissions in groups of up to 10,000 URLs", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 202 }));
    const urls = Array.from(
      { length: 10_005 },
      (_, index) => `${BASE}/trees/${index}`,
    );

    const result = await submitIndexNowUrls({
      urls,
      key: "test-key-123",
      host: "www.mitimara.com",
      keyLocation: `${BASE}/indexnow-key.txt`,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ skipped: false, status: 202, count: 10_005 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(
      String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    ) as { urlList: string[] };
    const secondBody = JSON.parse(
      String((fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    ) as { urlList: string[] };
    expect(firstBody.urlList).toHaveLength(10_000);
    expect(secondBody.urlList).toHaveLength(5);
  });
});

const routeMocks = vi.hoisted(() => ({
  env: { INDEXNOW_API_KEY: undefined as string | undefined },
  isStagingRuntime: vi.fn(() => false),
}));

vi.mock("@/env.mjs", () => ({ env: routeMocks.env }));
vi.mock("@/lib/seo/environment", () => ({
  isStagingRuntime: routeMocks.isStagingRuntime,
}));

import { GET } from "@/app/indexnow-key.txt/route";

describe("GET /indexnow-key.txt", () => {
  beforeEach(() => {
    routeMocks.env.INDEXNOW_API_KEY = undefined;
    routeMocks.isStagingRuntime.mockReturnValue(false);
  });

  it("returns 404 on staging even when the key is set", async () => {
    routeMocks.env.INDEXNOW_API_KEY = "test-key-123";
    routeMocks.isStagingRuntime.mockReturnValue(true);

    const response = await GET();

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  it("returns 404 when INDEXNOW_API_KEY is unset", async () => {
    const response = await GET();

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  it("returns 200 text/plain with the key on production", async () => {
    routeMocks.env.INDEXNOW_API_KEY = "test-key-123";

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
    expect(await response.text()).toBe("test-key-123");
  });
});
