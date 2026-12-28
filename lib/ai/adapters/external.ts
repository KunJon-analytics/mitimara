import { isPlainRecord } from "@/lib/shared/guards";

import { DEFAULT_MARA_POLICY } from "../rules";
import {
  AiPortError,
  type AiPortName,
  type ClimateResolver,
  type KnowledgeLayer,
  type KnowledgeRecord,
  type KnowledgeRetriever,
  type KnowledgeWriter,
  type PassageEmbedder,
  type SiteFetcher,
  type SpeciesImageFinder,
  type VectorMatch,
} from "../types";

const EMBEDDING_MODEL = "multilingual-e5-large";
const DEFAULT_HTTP_TIMEOUT_MS = 8_000;

type FetchLike = typeof fetch;

function extractNumericValues(value: unknown): number[] | null {
  if (!isPlainRecord(value)) return null;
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

function optionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeLayer(value: unknown): KnowledgeLayer | undefined {
  return value === "plain" || value === "technical" || value === "app"
    ? value
    : undefined;
}

export function createPineconeRetriever(deps: {
  inference: PineconeInferenceLike;
  index: PineconeRetrieverIndexLike;
  namespace: string;
  topK?: number;
  scoreThreshold?: number;
  maxContextChars?: number;
}): KnowledgeRetriever {
  const topK = deps.topK ?? DEFAULT_MARA_POLICY.retrievalTopK;
  const scoreThreshold =
    deps.scoreThreshold ?? DEFAULT_MARA_POLICY.retrievalScoreThreshold;
  // Context length is applied by Mara's assembleRetrievedContext after
  // source/title metadata is preserved on each structured match.
  void deps.maxContextChars;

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

        const matches: VectorMatch[] = [];
        for (const match of response.matches ?? []) {
          const score = typeof match.score === "number" ? match.score : 0;
          if (!(score > scoreThreshold)) continue;
          const metadata = match.metadata;
          const text =
            typeof metadata?.text === "string" ? metadata.text : "";
          if (text.trim().length === 0) continue;

          const source = optionalString(metadata?.source);
          const title = optionalString(metadata?.title);
          const section = optionalString(metadata?.section);
          const layer = normalizeLayer(metadata?.layer);

          matches.push({
            score,
            text,
            ...(source !== undefined ? { source } : {}),
            ...(title !== undefined ? { title } : {}),
            ...(section !== undefined ? { section } : {}),
            ...(layer !== undefined ? { layer } : {}),
          });
        }
        return matches;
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

type PineconeWriterMetadata = {
  text: string;
  source: string;
  title?: string;
  section?: string;
  layer?: KnowledgeLayer;
};

type PineconeWriterRecord = {
  id: string;
  values: number[];
  metadata: PineconeWriterMetadata;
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
          records.map((record) => {
            const metadata: PineconeWriterMetadata = {
              text: record.metadata.text,
              source: record.metadata.source,
            };
            if (record.metadata.title !== undefined) {
              metadata.title = record.metadata.title;
            }
            if (record.metadata.section !== undefined) {
              metadata.section = record.metadata.section;
            }
            if (record.metadata.layer !== undefined) {
              metadata.layer = record.metadata.layer;
            }
            return {
              id: record.id,
              values: [...record.values],
              metadata,
            };
          }),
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
        if (!isPlainRecord(payload) || !Array.isArray(payload.return_values)) {
          return null;
        }
        const first = payload.return_values[0];
        if (!isPlainRecord(first)) return null;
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
        if (!isPlainRecord(payload) || !Array.isArray(payload.results)) {
          return null;
        }
        const first = payload.results[0];
        if (!isPlainRecord(first) || !isPlainRecord(first.urls)) return null;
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
