import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

import { createKnowledgeIndexer } from "./reindex";
import { createMaraAssistant } from "./mara";
import { createTreeRecommender } from "./recommender";
import { createTreeRecommendationWorkers } from "./workers";
import type {
  AiStepPort,
  ClimateResolver,
  KnowledgeIndexer,
  KnowledgeRecord,
  KnowledgeRetriever,
  KnowledgeWriter,
  MaraAssistant,
  MaraPolicy,
  PassageEmbedder,
  SiteFetcher,
  SpeciesImageFinder,
  TreeRecommendationEvent,
  TreeRecommendationEvents,
  TreeRecommendationFields,
  TreeRecommendationRow,
  TreeRecommendationStatus,
  TreeRecommendationStore,
  TreeRecommendationWorkers,
  TreeRecommender,
  VectorMatch,
} from "./types";

export const DEFAULT_TEST_RECOMMENDATION: TreeRecommendationFields = {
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

const MOCK_USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 20,
    text: 20,
    reasoning: undefined,
  },
};

const TEXT_PART_ID = "text-1";

export function createMockStreamingTextModel(
  text: string | readonly string[],
): MockLanguageModelV4 {
  const deltas = typeof text === "string" ? [text] : [...text];

  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: TEXT_PART_ID },
          ...deltas.map((delta) => ({
            type: "text-delta" as const,
            id: TEXT_PART_ID,
            delta,
          })),
          { type: "text-end", id: TEXT_PART_ID },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            logprobs: undefined,
            usage: MOCK_USAGE,
          },
        ],
      }),
    }),
  });
}

export function createMockStructuredOutputModel(
  output: unknown,
): MockLanguageModelV4 {
  const text =
    typeof output === "string" ? output : JSON.stringify(output);

  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });
}

export function createMockFailingModel(
  error: unknown = new Error("Mock model failure"),
): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => {
      throw error;
    },
    doStream: async () => {
      throw error;
    },
  });
}

export type InMemoryTreeRecommendationRow = {
  id: string;
  requestId: string;
  userId: string;
  status: TreeRecommendationStatus;
  latitude: number;
  longitude: number;
  error: string | null;
  fields: TreeRecommendationFields | null;
  imageUrl: string | null;
};

export type InMemoryTreeStoreMethod =
  | "getByRequestId"
  | "createPendingWithDebit"
  | "complete"
  | "failAndRefund";

type FailNextFn = {
  (method: InMemoryTreeStoreMethod, error?: unknown): void;
  (error?: unknown): void;
};

export type InMemoryTreeRecommendationStore = TreeRecommendationStore & {
  readonly balances: Map<string, number>;
  readonly rows: Map<string, InMemoryTreeRecommendationRow>;
  debitCount: number;
  insufficientDebitCount: number;
  completeCount: number;
  failRefundCount: number;
  refundedTotal: number;
  failNext: FailNextFn;
  setBalance(userId: string, points: number): void;
  getBalance(userId: string): number;
  seedRow(
    input: Readonly<{
      requestId: string;
      status: TreeRecommendationStatus;
      latitude: number;
      longitude: number;
      userId?: string;
      error?: string | null;
      id?: string;
      fields?: TreeRecommendationFields | null;
      imageUrl?: string | null;
    }>,
  ): InMemoryTreeRecommendationRow;
  seedPending(
    input: Readonly<{
      requestId: string;
      userId: string;
      latitude: number;
      longitude: number;
    }>,
  ): InMemoryTreeRecommendationRow;
};

const TREE_STORE_METHODS = new Set<string>([
  "getByRequestId",
  "createPendingWithDebit",
  "complete",
  "failAndRefund",
]);

function isTreeStoreMethod(value: unknown): value is InMemoryTreeStoreMethod {
  return typeof value === "string" && TREE_STORE_METHODS.has(value);
}

export function createInMemoryTreeRecommendationStore(
  options: Readonly<{ timeline?: string[] }> = {},
): InMemoryTreeRecommendationStore {
  const timeline = options.timeline;
  const balances = new Map<string, number>();
  const rows = new Map<string, InMemoryTreeRecommendationRow>();
  const failuresByMethod = new Map<InMemoryTreeStoreMethod, unknown[]>();
  const anyFailures: unknown[] = [];
  let rowSequence = 0;

  function pushFailure(method: InMemoryTreeStoreMethod, error: unknown) {
    const queue = failuresByMethod.get(method) ?? [];
    queue.push(error ?? new Error(`Tree recommendation store ${method} failed`));
    failuresByMethod.set(method, queue);
  }

  function maybeThrow(method: InMemoryTreeStoreMethod): void {
    const queue = failuresByMethod.get(method);
    if (queue && queue.length > 0) {
      throw queue.shift();
    }
    if (anyFailures.length > 0) {
      throw anyFailures.shift();
    }
  }

  function nextRowId(requestId: string): string {
    rowSequence += 1;
    return `tree-recommendation-${rowSequence}-${requestId}`;
  }

  const failNext: FailNextFn = ((
    methodOrError?: unknown,
    maybeError?: unknown,
  ) => {
    if (isTreeStoreMethod(methodOrError)) {
      pushFailure(methodOrError, maybeError);
      return;
    }
    anyFailures.push(
      methodOrError ?? maybeError ?? new Error("Tree recommendation store failed"),
    );
  }) as FailNextFn;

  const store: InMemoryTreeRecommendationStore = {
    balances,
    rows,
    debitCount: 0,
    insufficientDebitCount: 0,
    completeCount: 0,
    failRefundCount: 0,
    refundedTotal: 0,
    failNext,
    setBalance(userId, points) {
      balances.set(userId, points);
    },
    getBalance(userId) {
      return balances.get(userId) ?? 0;
    },
    seedRow(input) {
      const row: InMemoryTreeRecommendationRow = {
        id: input.id ?? nextRowId(input.requestId),
        requestId: input.requestId,
        userId: input.userId ?? "user-1",
        status: input.status,
        latitude: input.latitude,
        longitude: input.longitude,
        error: input.error ?? null,
        fields: input.fields ?? null,
        imageUrl: input.imageUrl ?? null,
      };
      rows.set(input.requestId, row);
      return row;
    },
    seedPending(input) {
      return store.seedRow({
        requestId: input.requestId,
        userId: input.userId,
        status: "PENDING",
        latitude: input.latitude,
        longitude: input.longitude,
      });
    },
    async getByRequestId(requestId) {
      timeline?.push("store:getByRequestId");
      maybeThrow("getByRequestId");
      const row = rows.get(requestId);
      if (!row) return null;
      const snapshot: TreeRecommendationRow = {
        requestId: row.requestId,
        status: row.status,
        latitude: row.latitude,
        longitude: row.longitude,
        error: row.error,
      };
      return snapshot;
    },
    async createPendingWithDebit(input) {
      timeline?.push("store:createPendingWithDebit");
      maybeThrow("createPendingWithDebit");
      const balance = balances.get(input.userId) ?? 0;
      if (balance < input.cost) {
        store.insufficientDebitCount += 1;
        return { outcome: "insufficient_points" };
      }
      balances.set(input.userId, balance - input.cost);
      store.debitCount += 1;
      rows.set(input.requestId, {
        id: nextRowId(input.requestId),
        requestId: input.requestId,
        userId: input.userId,
        status: "PENDING",
        latitude: input.latitude,
        longitude: input.longitude,
        error: null,
        fields: null,
        imageUrl: null,
      });
      return { outcome: "created", requestId: input.requestId };
    },
    async complete(input) {
      timeline?.push("store:complete");
      maybeThrow("complete");
      const row = rows.get(input.requestId);
      if (!row || row.status !== "PENDING") {
        return { outcome: "not_pending" };
      }
      row.status = "COMPLETED";
      row.fields = input.fields;
      row.imageUrl = input.imageUrl;
      store.completeCount += 1;
      return { outcome: "completed", id: row.id };
    },
    async failAndRefund(input) {
      timeline?.push("store:failAndRefund");
      maybeThrow("failAndRefund");
      const row = rows.get(input.requestId);
      if (!row || row.status !== "PENDING") {
        return { outcome: "not_pending" };
      }
      row.status = "FAILED";
      row.error = input.error;
      balances.set(row.userId, (balances.get(row.userId) ?? 0) + input.refund);
      store.failRefundCount += 1;
      store.refundedTotal += input.refund;
      return { outcome: "failed", refunded: input.refund };
    },
  };

  return store;
}

export type RecordingTreeRecommendationEvents = TreeRecommendationEvents & {
  readonly events: TreeRecommendationEvent[];
  attempts: number;
  failNext(error?: unknown): void;
};

export function createRecordingTreeRecommendationEvents(
  options: Readonly<{ timeline?: string[] }> = {},
): RecordingTreeRecommendationEvents {
  const events: TreeRecommendationEvent[] = [];
  const failures: unknown[] = [];

  const dispatcher: RecordingTreeRecommendationEvents = {
    events,
    attempts: 0,
    failNext(error) {
      failures.push(error ?? new Error("Event dispatch failed"));
    },
    async send(event) {
      dispatcher.attempts += 1;
      options.timeline?.push("events:send");
      if (failures.length > 0) {
        throw failures.shift();
      }
      events.push(event);
    },
  };
  return dispatcher;
}

export type SimulatedAiStepPort = AiStepPort & {
  readonly stepIds: string[];
  readonly runCounts: Record<string, number>;
  readonly runAttempts: Record<string, number>;
};

export function createSimulatedAiStepPort(): SimulatedAiStepPort {
  const memo = new Map<string, unknown>();
  const stepIds: string[] = [];
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};

  return {
    stepIds,
    runCounts,
    runAttempts,
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      stepIds.push(id);
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      if (memo.has(id)) {
        return memo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      memo.set(id, result);
      return result;
    },
  };
}

export type ScriptedKnowledgeRetriever = KnowledgeRetriever & {
  readonly queries: string[];
  matches: VectorMatch[];
  setMatches(matches: readonly VectorMatch[]): void;
  failNext(error?: unknown): void;
};

export function createScriptedKnowledgeRetriever(
  options: Readonly<{
    matches?: readonly VectorMatch[];
    timeline?: string[];
  }> = {},
): ScriptedKnowledgeRetriever {
  const queries: string[] = [];
  const failures: unknown[] = [];
  const retriever: ScriptedKnowledgeRetriever = {
    queries,
    matches: [...(options.matches ?? [])],
    setMatches(matches) {
      retriever.matches = [...matches];
    },
    failNext(error) {
      failures.push(error ?? new Error("Knowledge retrieval failed"));
    },
    async retrieve(query) {
      options.timeline?.push("retriever:retrieve");
      queries.push(query);
      if (failures.length > 0) {
        throw failures.shift();
      }
      return retriever.matches.map((match) => ({ ...match }));
    },
  };
  return retriever;
}

export type ScriptedPassageEmbedder = PassageEmbedder & {
  readonly batches: string[][];
  readonly calls: string[][];
  attempts: number;
  failNext(error?: unknown): void;
  failOnCall(callNumber: number, error?: unknown): void;
};

export function createScriptedPassageEmbedder(
  options: Readonly<{ timeline?: string[] }> = {},
): ScriptedPassageEmbedder {
  const batches: string[][] = [];
  const calls: string[][] = [];
  const failures: unknown[] = [];
  const failuresByCall = new Map<number, unknown>();

  const embedder: ScriptedPassageEmbedder = {
    batches,
    calls,
    attempts: 0,
    failNext(error) {
      failures.push(error ?? new Error("Embedding failed"));
    },
    failOnCall(callNumber, error) {
      failuresByCall.set(
        callNumber,
        error ?? new Error(`Embedding failed on call ${callNumber}`),
      );
    },
    async embedPassages(texts) {
      embedder.attempts += 1;
      const callNumber = embedder.attempts;
      const copy = [...texts];
      calls.push(copy);
      options.timeline?.push(`embedder:embedPassages:${copy.length}`);

      const callFailure = failuresByCall.get(callNumber);
      if (callFailure !== undefined) {
        failuresByCall.delete(callNumber);
        throw callFailure;
      }
      if (failures.length > 0) {
        throw failures.shift();
      }

      batches.push(copy);
      return copy.map((text) => [text.length, 1] as const);
    },
  };
  return embedder;
}

export type ScriptedKnowledgeWriter = KnowledgeWriter & {
  deleteAllCount: number;
  readonly calls: string[];
  readonly upserts: KnowledgeRecord[][];
  failNext(
    methodOrError?: "deleteAll" | "upsert" | unknown,
    error?: unknown,
  ): void;
};

export function createScriptedKnowledgeWriter(
  options: Readonly<{ timeline?: string[] }> = {},
): ScriptedKnowledgeWriter {
  const calls: string[] = [];
  const upserts: KnowledgeRecord[][] = [];
  const failuresByMethod = new Map<string, unknown[]>();
  const anyFailures: unknown[] = [];

  const writer: ScriptedKnowledgeWriter = {
    deleteAllCount: 0,
    calls,
    upserts,
    failNext(methodOrError, error) {
      if (methodOrError === "deleteAll" || methodOrError === "upsert") {
        const queue = failuresByMethod.get(methodOrError) ?? [];
        queue.push(
          error ?? new Error(`Knowledge writer ${methodOrError} failed`),
        );
        failuresByMethod.set(methodOrError, queue);
        return;
      }
      anyFailures.push(
        methodOrError ??
          error ??
          new Error("Knowledge writer operation failed"),
      );
    },
    async deleteAll() {
      options.timeline?.push("writer:deleteAll");
      maybeThrowWriter("deleteAll");
      calls.push("deleteAll");
      writer.deleteAllCount += 1;
    },
    async upsert(records) {
      options.timeline?.push(`writer:upsert:${records.length}`);
      maybeThrowWriter("upsert");
      const copy = records.map((record) => ({
        id: record.id,
        values: [...record.values],
        metadata: { ...record.metadata },
      }));
      upserts.push(copy);
      calls.push(`upsert:${copy.length}`);
    },
  };

  function maybeThrowWriter(method: "deleteAll" | "upsert"): void {
    const queue = failuresByMethod.get(method);
    if (queue && queue.length > 0) {
      throw queue.shift();
    }
    if (anyFailures.length > 0) {
      throw anyFailures.shift();
    }
  }

  return writer;
}

export type ScriptedClimateResolver = ClimateResolver & {
  readonly calls: Array<{ latitude: number; longitude: number }>;
  failNext(error?: unknown): void;
  setResult(result: string | null): void;
};

export function createScriptedClimateResolver(
  options: Readonly<{ result?: string | null; timeline?: string[] }> = {},
): ScriptedClimateResolver {
  const calls: Array<{ latitude: number; longitude: number }> = [];
  const failures: unknown[] = [];
  let currentResult: string | null = options.result ?? null;

  const resolver: ScriptedClimateResolver = {
    calls,
    failNext(error) {
      failures.push(error ?? new Error("Climate lookup failed"));
    },
    setResult(result) {
      currentResult = result;
    },
    async resolve(latitude, longitude) {
      options.timeline?.push("climate:resolve");
      calls.push({ latitude, longitude });
      if (failures.length > 0) {
        throw failures.shift();
      }
      return currentResult;
    },
  };
  return resolver;
}

export type ScriptedSpeciesImageFinder = SpeciesImageFinder & {
  readonly calls: string[];
  failNext(error?: unknown): void;
  setResult(result: string | null): void;
};

export function createScriptedSpeciesImageFinder(
  options: Readonly<{ result?: string | null; timeline?: string[] }> = {},
): ScriptedSpeciesImageFinder {
  const calls: string[] = [];
  const failures: unknown[] = [];
  let currentResult: string | null = options.result ?? null;

  const finder: ScriptedSpeciesImageFinder = {
    calls,
    failNext(error) {
      failures.push(error ?? new Error("Species image lookup failed"));
    },
    setResult(result) {
      currentResult = result;
    },
    async find(commonName) {
      options.timeline?.push("images:find");
      calls.push(commonName);
      if (failures.length > 0) {
        throw failures.shift();
      }
      return currentResult;
    },
  };
  return finder;
}

export type ScriptedSiteFetcher = SiteFetcher & {
  readonly pages: Map<string, string>;
  readonly calls: string[];
  setPage(url: string, text: string): void;
  setPages(pages: Readonly<Record<string, string>>): void;
  failNext(error?: unknown): void;
  failOn(url: string, error?: unknown): void;
};

export function createScriptedSiteFetcher(
  options: Readonly<{
    pages?: Readonly<Record<string, string>>;
    timeline?: string[];
  }> = {},
): ScriptedSiteFetcher {
  const pages = new Map<string, string>(Object.entries(options.pages ?? {}));
  const calls: string[] = [];
  const anyFailures: unknown[] = [];
  const failuresByUrl = new Map<string, unknown[]>();

  const fetcher: ScriptedSiteFetcher = {
    pages,
    calls,
    setPage(url, text) {
      pages.set(url, text);
    },
    setPages(next) {
      for (const [url, text] of Object.entries(next)) {
        pages.set(url, text);
      }
    },
    failNext(error) {
      anyFailures.push(error ?? new Error("Site fetch failed"));
    },
    failOn(url, error) {
      const queue = failuresByUrl.get(url) ?? [];
      queue.push(error ?? new Error(`Site fetch failed for ${url}`));
      failuresByUrl.set(url, queue);
    },
    async fetchText(url) {
      calls.push(url);
      options.timeline?.push(`site:fetch:${url}`);
      const urlQueue = failuresByUrl.get(url);
      if (urlQueue && urlQueue.length > 0) {
        throw urlQueue.shift();
      }
      if (anyFailures.length > 0) {
        throw anyFailures.shift();
      }
      const page = pages.get(url);
      if (page === undefined) {
        throw new Error(`No scripted page response for ${url}`);
      }
      return page;
    },
  };
  return fetcher;
}

export type TestAiHarnessOverrides = Readonly<{
  cost?: number;
  policy?: Partial<MaraPolicy>;
  newRequestId?: () => string;
  maraModel?: MockLanguageModelV4;
  recommendationModel?: MockLanguageModelV4;
  retriever?: ScriptedKnowledgeRetriever;
  store?: InMemoryTreeRecommendationStore;
  events?: RecordingTreeRecommendationEvents;
  climate?: ScriptedClimateResolver;
  images?: ScriptedSpeciesImageFinder;
  fetcher?: ScriptedSiteFetcher;
  embedder?: ScriptedPassageEmbedder;
  writer?: ScriptedKnowledgeWriter;
  reindex?: Readonly<{
    chunkSize?: number;
    chunkOverlap?: number;
    batchSize?: number;
  }>;
  timeline?: string[];
}>;

export function createTestAiHarness(overrides: TestAiHarnessOverrides = {}) {
  const timeline = overrides.timeline ?? [];
  let requestSequence = 0;

  const maraModel =
    overrides.maraModel ??
    createMockStreamingTextModel("Hello from Mara.");
  const recommendationModel =
    overrides.recommendationModel ??
    createMockStructuredOutputModel(DEFAULT_TEST_RECOMMENDATION);
  const retriever =
    overrides.retriever ??
    createScriptedKnowledgeRetriever({ timeline });
  const store =
    overrides.store ??
    createInMemoryTreeRecommendationStore({ timeline });
  const events =
    overrides.events ??
    createRecordingTreeRecommendationEvents({ timeline });
  const climate =
    overrides.climate ??
    createScriptedClimateResolver({ timeline });
  const images =
    overrides.images ??
    createScriptedSpeciesImageFinder({ timeline });
  const fetcher =
    overrides.fetcher ??
    createScriptedSiteFetcher({ timeline });
  const embedder =
    overrides.embedder ??
    createScriptedPassageEmbedder({ timeline });
  const writer =
    overrides.writer ??
    createScriptedKnowledgeWriter({ timeline });

  const cost = overrides.cost ?? 2;
  const newRequestId =
    overrides.newRequestId ??
    (() => {
      requestSequence += 1;
      return `req-${requestSequence}`;
    });

  const mara: MaraAssistant = createMaraAssistant({
    model: maraModel,
    retriever,
    policy: overrides.policy,
  });
  const recommender: TreeRecommender = createTreeRecommender({
    store,
    events,
    cost,
    newRequestId,
  });
  const workers: TreeRecommendationWorkers =
    createTreeRecommendationWorkers({
      store,
      model: recommendationModel,
      climate,
      images,
      cost,
    });
  const indexer: KnowledgeIndexer = createKnowledgeIndexer({
    fetcher,
    embedder,
    writer,
    chunkSize: overrides.reindex?.chunkSize,
    chunkOverlap: overrides.reindex?.chunkOverlap,
    batchSize: overrides.reindex?.batchSize,
  });

  return {
    timeline,
    cost,
    maraModel,
    recommendationModel,
    mara,
    recommender,
    workers,
    indexer,
    retriever,
    store,
    events,
    climate,
    images,
    fetcher,
    embedder,
    writer,
    stepPort: createSimulatedAiStepPort(),
    createStepPort: createSimulatedAiStepPort,
    streamingModel: createMockStreamingTextModel,
    structuredModel: createMockStructuredOutputModel,
    failingModel: createMockFailingModel,
  };
}

export type TestAiHarness = ReturnType<typeof createTestAiHarness>;
