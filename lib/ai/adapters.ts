import { assembleRetrievedContext, DEFAULT_MARA_POLICY } from "./rules";
import {
  AiPortError,
  type AiPortName,
  type AiStepPort,
  type ClimateResolver,
  type KnowledgeRecord,
  type KnowledgeRetriever,
  type KnowledgeWriter,
  type MaraPolicy,
  type PassageEmbedder,
  type SiteFetcher,
  type SpeciesImageFinder,
  type TreeRecommendationCompleteResult,
  type TreeRecommendationCreateResult,
  type TreeRecommendationEvent,
  type TreeRecommendationEvents,
  type TreeRecommendationFailResult,
  type TreeRecommendationRow,
  type TreeRecommendationStatus,
  type TreeRecommendationStore,
  type VectorMatch,
} from "./types";

const EMBEDDING_MODEL = "multilingual-e5-large";
const DEFAULT_HTTP_TIMEOUT_MS = 8_000;

type FetchLike = typeof fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractNumericValues(value: unknown): number[] | null {
  if (!isRecord(value)) return null;
  const values = value.values;
  if (!Array.isArray(values) || values.length === 0) return null;
  const numbers: number[] = [];
  for (const entry of values) {
    if (typeof entry !== "number" || !Number.isFinite(entry)) return null;
    numbers.push(entry);
  }
  return numbers;
}

function toPortError(
  port: AiPortName,
  error: unknown,
  fallbackMessage: string,
): AiPortError {
  if (error instanceof AiPortError) return error;
  const message =
    error instanceof Error && error.message.length > 0
      ? error.message
      : fallbackMessage;
  return new AiPortError(port, "unavailable", message);
}

function resolveFetch(fetchImpl?: FetchLike): FetchLike {
  return fetchImpl ?? ((input, init) => fetch(input, init));
}

type PineconeInferenceLike = Readonly<{
  embed(
    model: string,
    inputs: string[],
    params: Record<string, string>,
  ): Promise<Readonly<{ data: readonly unknown[] }>>;
}>;

type PineconeQueryMatchLike = Readonly<{
  score?: number;
  metadata?: Readonly<Record<string, unknown>>;
}>;

type PineconeQueryNamespaceLike = Readonly<{
  query(options: Readonly<{
    vector: number[];
    topK: number;
    includeMetadata: boolean;
  }>): Promise<Readonly<{ matches?: readonly PineconeQueryMatchLike[] }>>;
}>;

type PineconeRetrieverIndexLike = Readonly<{
  namespace(namespace: string): PineconeQueryNamespaceLike;
}>;

export function createPineconeRetriever(deps: {
  inference: PineconeInferenceLike;
  index: PineconeRetrieverIndexLike;
  namespace: string;
  topK?: number;
  scoreThreshold?: number;
  maxContextChars?: number;
}): KnowledgeRetriever {
  const topK = deps.topK ?? DEFAULT_MARA_POLICY.retrievalTopK;
  const policyOverrides: Partial<MaraPolicy> = {
    retrievalScoreThreshold:
      deps.scoreThreshold ?? DEFAULT_MARA_POLICY.retrievalScoreThreshold,
    maxContextChars:
      deps.maxContextChars ?? DEFAULT_MARA_POLICY.maxContextChars,
  };

  return {
    async retrieve(query: string): Promise<readonly VectorMatch[]> {
      try {
        const embedding = await deps.inference.embed(
          EMBEDDING_MODEL,
          [query],
          { inputType: "query", truncate: "END" },
        );
        const vector = extractNumericValues(embedding.data[0]);
        if (vector === null) {
          throw new Error("Pinecone returned no query embedding");
        }

        const response = await deps.index
          .namespace(deps.namespace)
          .query({ vector, topK, includeMetadata: true });

        const matches: VectorMatch[] = (response.matches ?? []).map(
          (match) => ({
            score: typeof match.score === "number" ? match.score : 0,
            text:
              typeof match.metadata?.text === "string"
                ? match.metadata.text
                : "",
          }),
        );

        const context = assembleRetrievedContext(matches, policyOverrides);
        return context.length > 0 ? [{ score: 1, text: context }] : [];
      } catch (error) {
        throw toPortError(
          "retriever",
          error,
          "Knowledge retrieval is unavailable",
        );
      }
    },
  };
}

export function createPineconePassageEmbedder(
  inference: PineconeInferenceLike,
): PassageEmbedder {
  return {
    async embedPassages(
      texts: readonly string[],
    ): Promise<readonly (readonly number[])[]> {
      if (texts.length === 0) return [];
      try {
        const response = await inference.embed(
          EMBEDDING_MODEL,
          [...texts],
          { inputType: "passage", truncate: "END" },
        );
        const data = response.data;
        if (!Array.isArray(data) || data.length !== texts.length) {
          throw new Error(
            `Embedder returned ${Array.isArray(data) ? data.length : 0} vectors for ${texts.length} passages`,
          );
        }

        const vectors: number[][] = [];
        for (const item of data) {
          const values = extractNumericValues(item);
          if (values === null) {
            throw new Error(
              "Embedder returned an embedding without numeric values",
            );
          }
          vectors.push(values);
        }
        return vectors;
      } catch (error) {
        throw toPortError(
          "embedder",
          error,
          "Passage embedding is unavailable",
        );
      }
    },
  };
}

type PineconeWriterRecord = {
  id: string;
  values: number[];
  metadata: { text: string; source: string };
};

type PineconeWriterNamespaceLike = Readonly<{
  deleteAll(): Promise<void>;
  upsert(records: PineconeWriterRecord[]): Promise<void>;
}>;

type PineconeWriterIndexLike = Readonly<{
  namespace(namespace: string): PineconeWriterNamespaceLike;
}>;

export function createPineconeKnowledgeWriter(
  index: PineconeWriterIndexLike,
  namespace: string,
): KnowledgeWriter {
  const target = index.namespace(namespace);

  return {
    async deleteAll(): Promise<void> {
      try {
        await target.deleteAll();
      } catch (error) {
        throw toPortError("writer", error, "Pinecone deleteAll failed");
      }
    },
    async upsert(records: readonly KnowledgeRecord[]): Promise<void> {
      try {
        await target.upsert(
          records.map((record) => ({
            id: record.id,
            values: [...record.values],
            metadata: {
              text: record.metadata.text,
              source: record.metadata.source,
            },
          })),
        );
      } catch (error) {
        throw toPortError("writer", error, "Pinecone upsert failed");
      }
    },
  };
}

export function createClimateZoneResolver(
  options: Readonly<{ fetchImpl?: FetchLike; timeoutMs?: number }> = {},
): ClimateResolver {
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;

  return {
    async resolve(latitude: number, longitude: number): Promise<string | null> {
      const url = `https://climateapi.scottpinkelman.com/api/v1/location/${latitude}/${longitude}`;
      try {
        const response = await fetchImpl(url, {
          method: "GET",
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return null;

        const payload: unknown = await response.json();
        if (!isRecord(payload) || !Array.isArray(payload.return_values)) {
          return null;
        }
        const first = payload.return_values[0];
        if (!isRecord(first)) return null;
        const zone = first.zone_description;
        return typeof zone === "string" && zone.trim().length > 0
          ? zone
          : null;
      } catch {
        return null;
      }
    },
  };
}

export function createUnsplashSpeciesImageFinder(
  options: Readonly<{
    accessKey: string;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
  }>,
): SpeciesImageFinder {
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;

  return {
    async find(commonName: string): Promise<string | null> {
      const query = encodeURIComponent(`${commonName} tree`);
      const url = `https://api.unsplash.com/search/photos?query=${query}&per_page=1`;
      try {
        const response = await fetchImpl(url, {
          method: "GET",
          headers: { Authorization: `Client-ID ${options.accessKey}` },
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return null;

        const payload: unknown = await response.json();
        if (!isRecord(payload) || !Array.isArray(payload.results)) {
          return null;
        }
        const first = payload.results[0];
        if (!isRecord(first) || !isRecord(first.urls)) return null;
        const regular = first.urls.regular;
        return typeof regular === "string" && regular.length > 0
          ? regular
          : null;
      } catch {
        return null;
      }
    },
  };
}

export function createSiteFetcher(
  options: Readonly<{ fetchImpl?: FetchLike; timeoutMs?: number }> = {},
): SiteFetcher {
  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;

  return {
    async fetchText(url: string): Promise<string> {
      try {
        const response = await fetchImpl(url, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          throw new AiPortError(
            "site",
            "unavailable",
            `Site fetch failed with status ${response.status}`,
          );
        }
        return await response.text();
      } catch (error) {
        throw toPortError("site", error, "Site fetch failed");
      }
    },
  };
}

type PrismaTransactionClientLike = Readonly<{
  user: Readonly<{
    update(args: unknown): Promise<unknown>;
  }>;
  treeRecommendation: Readonly<{
    create(args: unknown): Promise<unknown>;
    updateMany(args: unknown): Promise<unknown>;
    findUnique(args: unknown): Promise<unknown>;
  }>;
}>;

type PrismaTreeRecommendationStoreClientLike = Readonly<{
  treeRecommendation: Readonly<{
    findUnique(args: unknown): Promise<unknown>;
  }>;
  $transaction<T>(
    fn: (tx: PrismaTransactionClientLike) => Promise<T>,
  ): Promise<T>;
}>;

function isPrismaNotFoundError(error: unknown): boolean {
  return isRecord(error) && error.code === "P2025";
}

function isTreeRecommendationStatus(
  value: unknown,
): value is TreeRecommendationStatus {
  return value === "PENDING" || value === "COMPLETED" || value === "FAILED";
}

function parseTreeRecommendationRow(
  value: unknown,
): TreeRecommendationRow | null {
  if (!isRecord(value)) return null;
  const { requestId, status, latitude, longitude, error } = value;
  if (
    typeof requestId !== "string" ||
    !isTreeRecommendationStatus(status) ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    (error !== null && typeof error !== "string")
  ) {
    return null;
  }
  return { requestId, status, latitude, longitude, error };
}

function assertNonEmptyRequestId(
  requestId: unknown,
): asserts requestId is string {
  if (typeof requestId !== "string" || requestId.trim().length === 0) {
    throw new AiPortError(
      "store",
      "rejected",
      "requestId must be a non-empty string",
    );
  }
}

export function createPrismaTreeRecommendationStore(
  prisma: PrismaTreeRecommendationStoreClientLike,
): TreeRecommendationStore {
  return {
    async getByRequestId(
      requestId: string,
    ): Promise<TreeRecommendationRow | null> {
      assertNonEmptyRequestId(requestId);
      const row = await prisma.treeRecommendation.findUnique({
        where: { requestId },
        select: {
          requestId: true,
          status: true,
          latitude: true,
          longitude: true,
          error: true,
        },
      });
      return parseTreeRecommendationRow(row);
    },

    async createPendingWithDebit(input): Promise<TreeRecommendationCreateResult> {
      assertNonEmptyRequestId(input.requestId);
      try {
        await prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: input.userId, points: { gte: input.cost } },
            data: { points: { decrement: input.cost } },
          });
          await tx.treeRecommendation.create({
            data: {
              userId: input.userId,
              requestId: input.requestId,
              status: "PENDING",
              latitude: input.latitude,
              longitude: input.longitude,
            },
          });
        });
        return { outcome: "created", requestId: input.requestId };
      } catch (error) {
        if (isPrismaNotFoundError(error)) {
          return { outcome: "insufficient_points" };
        }
        throw error;
      }
    },

    async complete(input): Promise<TreeRecommendationCompleteResult> {
      assertNonEmptyRequestId(input.requestId);
      return prisma.$transaction(async (tx) => {
        const updated = await tx.treeRecommendation.updateMany({
          where: { requestId: input.requestId, status: "PENDING" },
          data: {
            status: "COMPLETED",
            ...input.fields,
            imageUrl: input.imageUrl,
          },
        });
        if (!isRecord(updated) || updated.count !== 1) {
          return { outcome: "not_pending" as const };
        }
        const row = await tx.treeRecommendation.findUnique({
          where: { requestId: input.requestId },
          select: { id: true },
        });
        if (!isRecord(row) || typeof row.id !== "string") {
          return { outcome: "not_pending" as const };
        }
        return { outcome: "completed" as const, id: row.id };
      });
    },

    async failAndRefund(input): Promise<TreeRecommendationFailResult> {
      assertNonEmptyRequestId(input.requestId);
      return prisma.$transaction(async (tx) => {
        const updated = await tx.treeRecommendation.updateMany({
          where: { requestId: input.requestId, status: "PENDING" },
          data: { status: "FAILED", error: input.error },
        });
        if (!isRecord(updated) || updated.count !== 1) {
          return { outcome: "not_pending" as const };
        }
        const row = await tx.treeRecommendation.findUnique({
          where: { requestId: input.requestId },
          select: { userId: true },
        });
        if (!isRecord(row) || typeof row.userId !== "string") {
          return { outcome: "not_pending" as const };
        }
        await tx.user.update({
          where: { id: row.userId },
          data: { points: { increment: input.refund } },
        });
        return { outcome: "failed" as const, refunded: input.refund };
      });
    },
  };
}

export function createInngestTreeRecommendationEvents(
  send: (event: TreeRecommendationEvent) => Promise<unknown>,
): TreeRecommendationEvents {
  return {
    async send(event: TreeRecommendationEvent): Promise<void> {
      await send({ id: event.id, name: event.name, data: event.data });
    },
  };
}

export function createInngestAiStepPort(step: AiStepPort): AiStepPort {
  return {
    run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return step.run(id, fn);
    },
  };
}
