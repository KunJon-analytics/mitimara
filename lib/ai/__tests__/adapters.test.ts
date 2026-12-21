import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  createClimateZoneResolver,
  createInngestAiStepPort,
  createInngestTreeRecommendationEvents,
  createPineconeKnowledgeWriter,
  createPineconePassageEmbedder,
  createPineconeRetriever,
  createPrismaTreeRecommendationStore,
  createSiteFetcher,
  createUnsplashSpeciesImageFinder,
} from "@/lib/ai/adapters";
import { DEFAULT_TEST_RECOMMENDATION } from "@/lib/ai/testing";
import {
  AiPortError,
  type KnowledgeRecord,
  type TreeRecommendationEvent,
  type TreeRecommendationFields,
} from "@/lib/ai/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function prismaNotFoundError(): Error & { code: string } {
  return Object.assign(new Error("Record not found"), { code: "P2025" });
}

type TreeStorePrisma = Parameters<
  typeof createPrismaTreeRecommendationStore
>[0];
type TreeStoreTx = Parameters<
  Parameters<TreeStorePrisma["$transaction"]>[0]
>[0];

function createTx(
  overrides: Readonly<{
    update?: TreeStoreTx["user"]["update"];
    create?: TreeStoreTx["treeRecommendation"]["create"];
    updateMany?: TreeStoreTx["treeRecommendation"]["updateMany"];
    findUnique?: TreeStoreTx["treeRecommendation"]["findUnique"];
  }> = {},
): TreeStoreTx {
  return {
    user: {
      update: overrides.update ?? vi.fn(async () => ({ id: "user-1" })),
    },
    treeRecommendation: {
      create: overrides.create ?? vi.fn(async () => ({ id: "row-1" })),
      updateMany: overrides.updateMany ?? vi.fn(async () => ({ count: 0 })),
      findUnique: overrides.findUnique ?? vi.fn(async () => null),
    },
  };
}

function createStorePrisma(
  tx: TreeStoreTx,
  findUnique?: TreeStorePrisma["treeRecommendation"]["findUnique"],
) {
  const transactionCalls = vi.fn();
  async function transaction<T>(
    fn: (client: TreeStoreTx) => Promise<T>,
  ): Promise<T> {
    transactionCalls();
    return fn(tx);
  }
  const prisma: TreeStorePrisma = {
    $transaction: transaction,
    treeRecommendation: {
      findUnique: findUnique ?? vi.fn(async () => null),
    },
  };
  return { prisma, $transaction: transactionCalls };
}

describe("createPineconeRetriever", () => {
  it("embeds the query, queries the namespace, and extracts metadata.text through assembleRetrievedContext", async () => {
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
        { score: 0.9, metadata: { text: "Oak prefers sun" } },
        { score: 0.4, metadata: { text: "Boundary score excluded" } },
        { score: 0.8, metadata: { text: "Pine tolerates frost" } },
        { score: 0.95, metadata: {} },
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
      topK: 5,
      includeMetadata: true,
    });
    expect(result).toEqual([
      { score: 1, text: "Oak prefers sun\nPine tolerates frost" },
    ]);
  });

  it("applies topK, scoreThreshold, and maxContextChars overrides", async () => {
    const embed = vi.fn(async () => ({
      data: [{ values: [0.5, 0.5] }],
    }));
    const query = vi.fn(async () => ({
      matches: [
        { score: 0.55, metadata: { text: "Oak prefers sun" } },
        { score: 0.7, metadata: { text: "Pine tolerates frost" } },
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
    expect(result).toEqual([{ score: 1, text: "Pine t" }]);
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
  it("delegates deleteAll and upsert to the configured namespace", async () => {
    const deleteAll = vi.fn(async () => {});
    const upsert = vi.fn(
      async (
        records: Array<{
          id: string;
          values: number[];
          metadata: { text: string; source: string };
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

describe("createPrismaTreeRecommendationStore", () => {
  it("debits conditionally and creates a PENDING row inside one transaction", async () => {
    const update = vi.fn(async () => ({ id: "user-1" }));
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ update, create });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 6.5,
      longitude: 3.4,
      cost: 2,
    });

    expect(result).toEqual({ outcome: "created", requestId: "req-1" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1", points: { gte: 2 } },
      data: { points: { decrement: 2 } },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        requestId: "req-1",
        status: "PENDING",
        latitude: 6.5,
        longitude: 3.4,
      },
    });
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("maps P2025 from the conditional debit to insufficient_points without creating a row", async () => {
    const update = vi.fn(async () => {
      throw prismaNotFoundError();
    });
    const create = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ update, create });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    const result = await store.createPendingWithDebit({
      userId: "user-1",
      requestId: "req-1",
      latitude: 0,
      longitude: 0,
      cost: 2,
    });

    expect(result).toEqual({ outcome: "insufficient_points" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it("rethrows non-P2025 debit errors", async () => {
    const update = vi.fn(async () => {
      throw new Error("connection lost");
    });
    const tx = createTx({ update });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);

    await expect(
      store.createPendingWithDebit({
        userId: "user-1",
        requestId: "req-1",
        latitude: 0,
        longitude: 0,
        cost: 2,
      }),
    ).rejects.toThrow("connection lost");
  });

  it("reads rows by requestId with the authoritative row projection", async () => {
    const findUnique = vi.fn(async () => ({
      requestId: "req-1",
      status: "PENDING",
      latitude: 6.5,
      longitude: 3.4,
      error: null,
    }));
    const { prisma } = createStorePrisma(createTx(), findUnique);

    const store = createPrismaTreeRecommendationStore(prisma);
    const row = await store.getByRequestId("req-1");

    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: {
        requestId: true,
        status: true,
        latitude: true,
        longitude: true,
        error: true,
      },
    });
    expect(row).toEqual({
      requestId: "req-1",
      status: "PENDING",
      latitude: 6.5,
      longitude: 3.4,
      error: null,
    });
  });

  it("completes a PENDING row inside one transaction and returns its id", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ updateMany, findUnique });
    const { prisma, $transaction } = createStorePrisma(tx);
    const fields: TreeRecommendationFields = {
      ...DEFAULT_TEST_RECOMMENDATION,
      commonName: "Oak",
    };

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.complete({
      requestId: "req-1",
      fields,
      imageUrl: "https://images.unsplash.com/oak",
    });

    expect(result).toEqual({ outcome: "completed", id: "row-1" });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { requestId: "req-1", status: "PENDING" },
      data: {
        status: "COMPLETED",
        ...fields,
        imageUrl: "https://images.unsplash.com/oak",
      },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: { id: true },
    });
  });

  it("returns not_pending from complete when updateMany matches zero rows", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const findUnique = vi.fn(async () => ({ id: "row-1" }));
    const tx = createTx({ updateMany, findUnique });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.complete({
      requestId: "req-1",
      fields: DEFAULT_TEST_RECOMMENDATION,
      imageUrl: null,
    });

    expect(result).toEqual({ outcome: "not_pending" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("marks FAILED and refunds only when updateMany matches exactly one PENDING row", async () => {
    const updateMany = vi.fn(async () => ({ count: 1 }));
    const findUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({
      updateMany,
      findUnique,
      update: userUpdate,
    });
    const { prisma, $transaction } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
    });

    expect(result).toEqual({ outcome: "failed", refunded: 2 });
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: { requestId: "req-1", status: "PENDING" },
      data: { status: "FAILED", error: "safe message" },
    });
    expect(findUnique).toHaveBeenCalledWith({
      where: { requestId: "req-1" },
      select: { userId: true },
    });
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: { increment: 2 } },
    });
  });

  it("does not increment points when failAndRefund matches zero PENDING rows", async () => {
    const updateMany = vi.fn(async () => ({ count: 0 }));
    const findUnique = vi.fn(async () => ({ userId: "user-1" }));
    const userUpdate = vi.fn(async () => ({ id: "user-1" }));
    const tx = createTx({
      updateMany,
      findUnique,
      update: userUpdate,
    });
    const { prisma } = createStorePrisma(tx);

    const store = createPrismaTreeRecommendationStore(prisma);
    const result = await store.failAndRefund({
      requestId: "req-1",
      error: "safe message",
      refund: 2,
    });

    expect(result).toEqual({ outcome: "not_pending" });
    expect(findUnique).not.toHaveBeenCalled();
    expect(userUpdate).not.toHaveBeenCalled();
  });

  const invalidRequestIds: ReadonlyArray<readonly [string, string | undefined]> =
    [
      ["empty", ""],
      ["whitespace", "   "],
      ["undefined", undefined],
    ];

  async function expectRejectedRequestId(
    promise: Promise<unknown>,
  ): Promise<void> {
    const error = await promise.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiPortError);
    expect(error).toMatchObject({
      port: "store",
      reason: "rejected",
      message: "requestId must be a non-empty string",
    });
  }

  it.each(invalidRequestIds)(
    "rejects %s requestId in all four methods before touching Prisma",
    async (_label, invalidRequestId) => {
      const update = vi.fn(async () => ({ id: "user-1" }));
      const create = vi.fn(async () => ({ id: "row-1" }));
      const updateMany = vi.fn(async () => ({ count: 1 }));
      const txFindUnique = vi.fn(async () => ({ id: "row-1" }));
      const tx = createTx({
        update,
        create,
        updateMany,
        findUnique: txFindUnique,
      });
      const rootFindUnique = vi.fn(async () => null);
      const { prisma, $transaction } = createStorePrisma(tx, rootFindUnique);
      const store = createPrismaTreeRecommendationStore(prisma);
      const requestId = invalidRequestId as string;

      await expectRejectedRequestId(store.getByRequestId(requestId));
      await expectRejectedRequestId(
        store.createPendingWithDebit({
          userId: "user-1",
          requestId,
          latitude: 6.5,
          longitude: 3.4,
          cost: 2,
        }),
      );
      await expectRejectedRequestId(
        store.complete({
          requestId,
          fields: DEFAULT_TEST_RECOMMENDATION,
          imageUrl: null,
        }),
      );
      await expectRejectedRequestId(
        store.failAndRefund({
          requestId,
          error: "safe message",
          refund: 2,
        }),
      );

      expect($transaction).not.toHaveBeenCalled();
      expect(rootFindUnique).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
      expect(txFindUnique).not.toHaveBeenCalled();
    },
  );
});

describe("createInngestTreeRecommendationEvents", () => {
  it("forwards only id, name, and data to send", async () => {
    const send = vi.fn(async () => ({ ids: ["event-1"] }));
    const events = createInngestTreeRecommendationEvents(send);
    const event: TreeRecommendationEvent = {
      id: "ai:tree-recommendation:req-1",
      name: "tree.recommendation.requested",
      data: { requestId: "req-1", latitude: 6.5, longitude: 3.4 },
    };

    await events.send({ ...event, extra: "ignored" } as TreeRecommendationEvent);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      id: "ai:tree-recommendation:req-1",
      name: "tree.recommendation.requested",
      data: { requestId: "req-1", latitude: 6.5, longitude: 3.4 },
    });
  });
});

describe("createInngestAiStepPort", () => {
  it("delegates run(id, fn) to the Inngest step", async () => {
    const recorded = vi.fn();
    const step = {
      async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
        recorded(id, fn);
        return fn();
      },
    };
    const port = createInngestAiStepPort(step);

    const result = await port.run("ai.recommend:load", async () => ({
      outcome: "loaded" as const,
    }));

    expect(result).toEqual({ outcome: "loaded" });
    expect(recorded).toHaveBeenCalledTimes(1);
    const [id, fn] = recorded.mock.calls[0] as [string, () => Promise<unknown>];
    expect(id).toBe("ai.recommend:load");
    expect(typeof fn).toBe("function");
  });
});

describe("zero-env isolation for lib/ai seam", () => {
  const ROOT = process.cwd();
  const ZERO_ENV_FILES = [
    "lib/ai/types.ts",
    "lib/ai/rules.ts",
    "lib/ai/mara.ts",
    "lib/ai/recommender.ts",
    "lib/ai/workers.ts",
    "lib/ai/reindex.ts",
    "lib/ai/adapters.ts",
    "lib/ai/testing.ts",
  ];
  const FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
    /^@\/env\.mjs$/,
    /^@\/lib\/prisma$/,
    /^@\/inngest\/client$/,
    /^inngest(?:\/|$)/,
    /^@pinecone-database\/pinecone(?:\/|$)/,
    /^@openrouter\/ai-sdk-provider(?:\/|$)/,
    /^next(?:\/|$)/,
    /^\.\/index$/,
  ];

  function isClauseTypeOnly(clause: string): boolean {
    const match = clause.match(/^\{\s*([\s\S]*)\s*\}$/);
    if (!match) return false;
    const specifiers = match[1]
      .split(",")
      .map((specifier) => specifier.trim())
      .filter(Boolean);
    return (
      specifiers.length > 0 &&
      specifiers.every((specifier) => /^type\s+/.test(specifier))
    );
  }

  function collectStaticRuntimeImports(source: string): string[] {
    const imports: string[] = [];
    const staticImportRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = staticImportRe.exec(source)) !== null) {
      const [, typeKeyword, clause, moduleSource] = match;
      if (typeKeyword) continue;
      if (clause && isClauseTypeOnly(clause)) continue;
      imports.push(moduleSource);
    }
    return imports;
  }

  function collectRuntimeImports(source: string): string[] {
    const imports = collectStaticRuntimeImports(source);
    const dynamicImportRe = /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
    let match: RegExpExecArray | null;
    while ((match = dynamicImportRe.exec(source)) !== null) {
      imports.push(match[1]);
    }
    return imports;
  }

  it.each(ZERO_ENV_FILES)(
    "%s has zero forbidden runtime imports",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );
      expect(forbidden).toEqual([]);
    },
  );

  it("dynamically imports all eight env-free AI modules without .env", async () => {
    const modules = await Promise.all([
      import("@/lib/ai/types"),
      import("@/lib/ai/rules"),
      import("@/lib/ai/mara"),
      import("@/lib/ai/recommender"),
      import("@/lib/ai/workers"),
      import("@/lib/ai/reindex"),
      import("@/lib/ai/adapters"),
      import("@/lib/ai/testing"),
    ]);

    expect(modules).toHaveLength(8);
    const adapters = modules[6] as Record<string, unknown>;
    for (const name of [
      "createPineconeRetriever",
      "createPineconePassageEmbedder",
      "createPineconeKnowledgeWriter",
      "createClimateZoneResolver",
      "createUnsplashSpeciesImageFinder",
      "createSiteFetcher",
      "createPrismaTreeRecommendationStore",
      "createInngestTreeRecommendationEvents",
      "createInngestAiStepPort",
    ]) {
      expect(typeof adapters[name], name).toBe("function");
    }
  });

  it("keeps the composition root immutable-imported lazily with per-facet getters", () => {
    const source = readFileSync(join(ROOT, "lib/ai/index.ts"), "utf8");
    const staticImports = collectStaticRuntimeImports(source);
    const forbiddenStatic = staticImports.filter((moduleSource) =>
      FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
        pattern.test(moduleSource),
      ),
    );
    expect(forbiddenStatic).toEqual([]);

    for (const getter of [
      "getOpenRouter",
      "getPinecone",
      "getPineconeNamespace",
      "getMaraAssistant",
      "getTreeRecommender",
      "getTreeRecommendationWorkers",
      "getKnowledgeIndexer",
    ]) {
      expect(source, getter).toMatch(
        new RegExp(`(?:async\\s+)?function\\s+${getter}\\b`),
      );
    }

    for (const moduleSource of [
      "@/env.mjs",
      "@/lib/prisma",
      "@/inngest/client",
      "@pinecone-database/pinecone",
      "@openrouter/ai-sdk-provider",
    ]) {
      expect(source, moduleSource).toContain(`import("${moduleSource}")`);
    }
  });
});
