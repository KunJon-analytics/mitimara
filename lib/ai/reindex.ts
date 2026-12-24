import {
  buildChunkId,
  chunkText,
  DEFAULT_REINDEX_BATCH_SIZE,
  DEFAULT_REINDEX_CHUNK_OVERLAP,
  DEFAULT_REINDEX_CHUNK_SIZE,
  parseSitemapUrls,
  stripHtmlToText,
} from "./rules";
import type {
  KnowledgeIndexer,
  KnowledgeIndexerDeps,
  KnowledgeRecord,
  ReindexReport,
} from "./types";

type ChunkSource = Readonly<{
  source: string;
  chunkIndex: number;
  text: string;
}>;

function assertPositiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return value;
}

export function createKnowledgeIndexer(
  deps: KnowledgeIndexerDeps,
): KnowledgeIndexer {
  const chunkSize = deps.chunkSize ?? DEFAULT_REINDEX_CHUNK_SIZE;
  const chunkOverlap = deps.chunkOverlap ?? DEFAULT_REINDEX_CHUNK_OVERLAP;
  const batchSize = assertPositiveInteger(
    deps.batchSize ?? DEFAULT_REINDEX_BATCH_SIZE,
    "batchSize",
  );

  return {
    async reindex({
      siteUrl,
      dryRun = false,
    }: Readonly<{ siteUrl: string; dryRun?: boolean }>): Promise<ReindexReport> {
      const sitemapXml = await deps.fetcher.fetchText(siteUrl);
      const pageUrls = parseSitemapUrls(sitemapXml, siteUrl);

      const chunks: ChunkSource[] = [];
      let pages = 0;

      for (const pageUrl of pageUrls) {
        const html = await deps.fetcher.fetchText(pageUrl);
        pages += 1;
        const text = stripHtmlToText(html);
        const pageChunks = chunkText(text, chunkSize, chunkOverlap);
        pageChunks.forEach((chunk, chunkIndex) => {
          chunks.push({ source: pageUrl, chunkIndex, text: chunk });
        });
      }

      const totalChunks = chunks.length;
      if (totalChunks === 0) {
        return {
          outcome: "no_chunks",
          pages,
          chunks: 0,
          embedded: 0,
          upserted: 0,
        };
      }

      if (dryRun) {
        return {
          outcome: "dry_run",
          pages,
          chunks: totalChunks,
          embedded: 0,
          upserted: 0,
        };
      }

      const vectors: Array<readonly number[]> = [];
      for (let offset = 0; offset < totalChunks; offset += batchSize) {
        const batch = chunks.slice(offset, offset + batchSize);
        const texts = batch.map((chunk) => chunk.text);
        const embedded = await deps.embedder.embedPassages(texts);
        if (embedded.length !== texts.length) {
          throw new Error(
            `Embedder returned ${embedded.length} vectors for ${texts.length} passages`,
          );
        }
        vectors.push(...embedded);
      }

      await deps.writer.deleteAll();

      const records: KnowledgeRecord[] = chunks.map((chunk, index) => {
        const values = vectors[index];
        if (!values) {
          throw new Error(`Missing embedding vector for chunk ${index}`);
        }
        return {
          id: buildChunkId(chunk.source, chunk.chunkIndex, chunk.text),
          values,
          metadata: {
            text: chunk.text,
            source: chunk.source,
          },
        };
      });

      let upserted = 0;
      for (let offset = 0; offset < records.length; offset += batchSize) {
        const batch = records.slice(offset, offset + batchSize);
        await deps.writer.upsert(batch);
        upserted += batch.length;
      }

      return {
        outcome: "reindexed",
        pages,
        chunks: totalChunks,
        embedded: vectors.length,
        upserted,
      };
    },
  };
}
