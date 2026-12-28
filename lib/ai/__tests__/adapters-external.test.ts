import { describe, expect, it, vi } from "vitest";

import {
  createClimateZoneResolver,
  createPineconeKnowledgeWriter,
  createPineconePassageEmbedder,
  createPineconeRetriever,
  createSiteFetcher,
  createUnsplashSpeciesImageFinder,
} from "@/lib/ai/adapters";
import type { KnowledgeRecord } from "@/lib/ai/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createPineconeRetriever", () => {
  it("embeds the query and returns structured matches preserving score and metadata", async () => {
    const embed = vi.fn(
      async (
        model: string,
        inputs: string[],
        params: Record<string, string>,
      ) => {
        void model;
        void params;
        return {
          data: inputs.map(() => ({ values: [0.2, 0.3] })),
        };
      },
    );
    const query = vi.fn(async () => ({
      matches: [
        {
          score: 0.9,
          metadata: {
            text: "Oak prefers sun",
            source: "/blog/oak",
            title: "Oak Guide",
            section: "Planting",
            layer: "plain",
          },
        },
        { score: 0.38, metadata: { text: "Boundary score excluded" } },
        { score: 0.8, metadata: { text: "Pine tolerates frost", source: "/docs/pine" } },
        { score: 0.95, metadata: {} },
        { score: 0.7, metadata: { text: "   " } },
        {
          score: 0.75,
          metadata: { text: "Unknown layer", layer: "internal" },
        },
      ],
    }));
    const namespace = vi.fn((name: string) => {
      void name;
      return { query };
    });

    const retriever = createPineconeRetriever({
      inference: { embed },
      index: { namespace },
      namespace: "mitimura-testnet",
    });

    const result = await retriever.retrieve("Which tree?");

    expect(embed).toHaveBeenCalledWith(
      "multilingual-e5-large",
      ["Which tree?"],
      { inputType: "query", truncate: "END" },
    );
    expect(namespace).toHaveBeenCalledWith("mitimura-testnet");
    expect(query).toHaveBeenCalledWith({
      vector: [0.2, 0.3],
      topK: 6,
      includeMetadata: true,
    });
    expect(result).toEqual([
      {
        score: 0.9,
        text: "Oak prefers sun",
        source: "/blog/oak",
        title: "Oak Guide",
        section: "Planting",
        layer: "plain",
      },
      {
        score: 0.8,
        text: "Pine tolerates frost",
        source: "/docs/pine",
      },
      { score: 0.75, text: "Unknown layer" },
    ]);
  });

  it("applies topK and scoreThreshold overrides without collapsing source metadata", async () => {
    const embed = vi.fn(async () => ({
      data: [{ values: [0.5, 0.5] }],
    }));
    const query = vi.fn(async () => ({
      matches: [
        { score: 0.55, metadata: { text: "Oak prefers sun" } },
        {
          score: 0.7,
          metadata: { text: "Pine tolerates frost", source: "/docs/pine" },
        },
      ],
    }));
    const namespace = vi.fn(() => ({ query }));

    const retriever = createPineconeRetriever({
      inference: { embed },
      index: { namespace },
      namespace: "ns",
      topK: 2,
      scoreThreshold: 0.6,
      maxContextChars: 6,
    });

    const result = await retriever.retrieve("Which tree?");

    expect(query).toHaveBeenCalledWith({
      vector: [0.5, 0.5],
      topK: 2,
      includeMetadata: true,
    });
    expect(result).toEqual([
      { score: 0.7, text: "Pine tolerates frost", source: "/docs/pine" },
    ]);
  });

  it("wraps embedding failures in AiPortError retriever unavailable", async () => {
    const embed = vi.fn(async () => {
      throw new Error("Pinecone inference down");
    });
    const namespace = vi.fn(() => ({
      query: vi.fn(async () => ({ matches: [] })),
    }));

    const retriever = createPineconeRetriever({
      inference: { embed },
      index: { namespace },
      namespace: "ns",
    });

    await expect(retriever.retrieve("oak")).rejects.toMatchObject({
      name: "AiPortError",
      port: "retriever",
      reason: "unavailable",
      retryable: true,
    });
  });

  it("wraps query failures in AiPortError retriever unavailable", async () => {
    const embed = vi.fn(async () => ({
      data: [{ values: [0.1] }],
    }));
    const query = vi.fn(async () => {
      throw new Error("Pinecone query timeout");
    });
    const namespace = vi.fn(() => ({ query }));

    const retriever = createPineconeRetriever({
      inference: { embed },
      index: { namespace },
      namespace: "ns",
    });

    await expect(retriever.retrieve("oak")).rejects.toMatchObject({
      name: "AiPortError",
      port: "retriever",
      reason: "unavailable",
    });
  });
});

describe("createPineconePassageEmbedder", () => {
  it("embeds passages with inputType passage and truncate END", async () => {
    const embed = vi.fn(
      async (
        model: string,
        inputs: string[],
        params: Record<string, string>,
      ) => {
        void model;
        void params;
        return {
          data: inputs.map((_input, index) => ({
            values: index === 0 ? [0.1, 0.2] : [0.3, 0.4],
          })),
        };
      },
    );
    const embedder = createPineconePassageEmbedder({ embed });

    const result = await embedder.embedPassages(["first", "second"]);

    expect(embed).toHaveBeenCalledWith(
      "multilingual-e5-large",
      ["first", "second"],
      { inputType: "passage", truncate: "END" },
    );
    expect(result).toEqual([
      [0.1, 0.2],
      [0.3, 0.4],
    ]);
  });

  it("throws when the returned vector count does not match the input count", async () => {
    const embed = vi.fn(async () => ({
      data: [{ values: [0.1, 0.2] }],
    }));
    const embedder = createPineconePassageEmbedder({ embed });

    await expect(
      embedder.embedPassages(["first", "second"]),
    ).rejects.toMatchObject({
      name: "AiPortError",
      port: "embedder",
      reason: "unavailable",
    });
  });

  it("throws when a returned item does not contain numeric values", async () => {
    const embed = vi.fn(async () => ({
      data: [{ values: [0.1, 0.2] }, { values: ["bad", 0.3] }],
    }));
    const embedder = createPineconePassageEmbedder({ embed });

    await expect(
      embedder.embedPassages(["first", "second"]),
    ).rejects.toMatchObject({
      name: "AiPortError",
      port: "embedder",
      reason: "unavailable",
    });
  });
});

describe("createPineconeKnowledgeWriter", () => {
  it("delegates deleteAll and upsert to the configured namespace with optional metadata only when defined", async () => {
    const deleteAll = vi.fn(async () => {});
    const upsert = vi.fn(
      async (
        records: Array<{
          id: string;
          values: number[];
          metadata: {
            text: string;
            source: string;
            title?: string;
            section?: string;
            layer?: string;
          };
        }>,
      ) => {
        void records;
      },
    );
    const namespace = vi.fn((name: string) => {
      void name;
      return { deleteAll, upsert };
    });

    const writer = createPineconeKnowledgeWriter({ namespace }, "mitimura-testnet");
    const records: readonly KnowledgeRecord[] = [
      {
        id: "chunk-1",
        values: [0.1, 0.2],
        metadata: { text: "hello", source: "https://example.com" },
      },
      {
        id: "chunk-2",
        values: [0.3, 0.4],
        metadata: {
          text: "planting steps",
          source: "/blog/how-to-plant-a-tree",
          title: "How to Plant a Tree",
          section: "Step by Step",
          layer: "plain",
        },
      },
    ];

    await writer.deleteAll();
    await writer.upsert(records);

    expect(namespace).toHaveBeenCalledWith("mitimura-testnet");
    expect(deleteAll).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([
      {
        id: "chunk-1",
        values: [0.1, 0.2],
        metadata: { text: "hello", source: "https://example.com" },
      },
      {
        id: "chunk-2",
        values: [0.3, 0.4],
        metadata: {
          text: "planting steps",
          source: "/blog/how-to-plant-a-tree",
          title: "How to Plant a Tree",
          section: "Step by Step",
          layer: "plain",
        },
      },
    ]);
    const writtenRecords = upsert.mock.calls[0]?.[0] ?? [];
    expect(Object.keys(writtenRecords[0]?.metadata ?? {})).toEqual([
      "text",
      "source",
    ]);
  });
});

describe("createClimateZoneResolver", () => {
  it("calls the HTTPS endpoint with a timeout signal and redirect error", async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        void init;
        return jsonResponse({
          return_values: [{ zone_description: "Tropical" }],
        });
      },
    );
    const resolver = createClimateZoneResolver({ fetchImpl });

    const result = await resolver.resolve(6.5, 3.4);

    expect(result).toBe("Tropical");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(
      "https://climateapi.scottpinkelman.com/api/v1/location/6.5/3.4",
    );
    expect(String(url).startsWith("http://")).toBe(false);
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null on non-OK responses, empty return_values, invalid JSON, and throws", async () => {
    const cases = [
      vi.fn(async () => jsonResponse({ return_values: [] }, 200)),
      vi.fn(async () => jsonResponse({ error: "down" }, 500)),
      vi.fn(async () => jsonResponse({ return_values: [] })),
      vi.fn(async () => new Response("not json", { status: 200 })),
      vi.fn(async () => {
        throw new Error("network failure");
      }),
    ];

    for (const fetchImpl of cases) {
      const resolver = createClimateZoneResolver({ fetchImpl });
      await expect(resolver.resolve(1, 2)).resolves.toBeNull();
    }
  });

  it("returns null when the timeout signal aborts the request", async () => {
    const fetchImpl = vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        });
      },
    );
    const resolver = createClimateZoneResolver({
      fetchImpl,
      timeoutMs: 10,
    });

    await expect(resolver.resolve(1, 2)).resolves.toBeNull();
  });
});

describe("createUnsplashSpeciesImageFinder", () => {
  it("sends the Client-ID authorization header without a client_id query param", async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        void init;
        return jsonResponse({
          results: [{ urls: { regular: "https://images.unsplash.com/photo" } }],
        });
      },
    );
    const finder = createUnsplashSpeciesImageFinder({
      accessKey: "unsplash-secret",
      fetchImpl,
    });

    const result = await finder.find("Mango");

    expect(result).toBe("https://images.unsplash.com/photo");
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const urlString = String(url);
    expect(urlString.startsWith("https://api.unsplash.com/search/photos?")).toBe(
      true,
    );
    expect(urlString).toContain("query=Mango%20tree");
    expect(urlString).toContain("per_page=1");
    expect(urlString).not.toContain("client_id");
    expect(urlString).not.toContain("unsplash-secret");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Client-ID unsplash-secret");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null on empty results, missing URL, non-OK responses, and throws", async () => {
    const cases = [
      vi.fn(async () => jsonResponse({ results: [] })),
      vi.fn(async () => jsonResponse({ results: [{}] })),
      vi.fn(async () => jsonResponse({ error: "rate limited" }, 429)),
      vi.fn(async () => {
        throw new Error("network failure");
      }),
    ];

    for (const fetchImpl of cases) {
      const finder = createUnsplashSpeciesImageFinder({
        accessKey: "key",
        fetchImpl,
      });
      await expect(finder.find("Mango")).resolves.toBeNull();
    }
  });
});

describe("createSiteFetcher", () => {
  it("fetches text with a timeout signal and redirect follow", async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        void input;
        void init;
        return new Response("<html>home</html>", { status: 200 });
      },
    );
    const fetcher = createSiteFetcher({ fetchImpl });

    await expect(fetcher.fetchText("https://example.com/sitemap.xml")).resolves.toBe(
      "<html>home</html>",
    );
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example.com/sitemap.xml");
    expect(init.redirect).toBe("follow");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("wraps non-OK responses and network failures in AiPortError site unavailable", async () => {
    const nonOk = vi.fn(async () => new Response("nope", { status: 404 }));
    const failing = vi.fn(async () => {
      throw new Error("offline");
    });

    await expect(
      createSiteFetcher({ fetchImpl: nonOk }).fetchText(
        "https://example.com/missing",
      ),
    ).rejects.toMatchObject({
      name: "AiPortError",
      port: "site",
      reason: "unavailable",
    });
    await expect(
      createSiteFetcher({ fetchImpl: failing }).fetchText(
        "https://example.com/offline",
      ),
    ).rejects.toMatchObject({
      name: "AiPortError",
      port: "site",
      reason: "unavailable",
    });
  });
});
