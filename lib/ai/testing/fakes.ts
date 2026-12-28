import type {
  AiStepPort,
  ClimateResolver,
  KnowledgeDocument,
  KnowledgeRecord,
  KnowledgeRetriever,
  KnowledgeSource,
  KnowledgeWriter,
  PassageEmbedder,
  SiteFetcher,
  SpeciesImageFinder,
  TreeRecommendationEvent,
  TreeRecommendationEvents,
  VectorMatch,
} from "../types";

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

export type ScriptedKnowledgeSource = KnowledgeSource & {
  documents: KnowledgeDocument[];
  loadCount: number;
  setDocuments(documents: readonly KnowledgeDocument[]): void;
  failNext(error?: unknown): void;
};

export function createScriptedKnowledgeSource(
  options: Readonly<{
    documents?: readonly KnowledgeDocument[];
    timeline?: string[];
  }> = {},
): ScriptedKnowledgeSource {
  const failures: unknown[] = [];

  const source: ScriptedKnowledgeSource = {
    documents: [...(options.documents ?? [])],
    loadCount: 0,
    setDocuments(documents) {
      source.documents = [...documents];
    },
    failNext(error) {
      failures.push(error ?? new Error("Knowledge source failed"));
    },
    async loadDocuments() {
      options.timeline?.push("source:loadDocuments");
      source.loadCount += 1;
      if (failures.length > 0) {
        throw failures.shift();
      }
      return source.documents.map((doc) => ({ ...doc }));
    },
  };
  return source;
}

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
