import {
  buildChunkId,
  chunkMarkdownDocument,
  chunkText,
  DEFAULT_MARKDOWN_CHUNK_OVERLAP,
  DEFAULT_MARKDOWN_CHUNK_SIZE,
  DEFAULT_REINDEX_BATCH_SIZE,
  DEFAULT_REINDEX_CHUNK_OVERLAP,
  DEFAULT_REINDEX_CHUNK_SIZE,
  parseSitemapUrls,
  stripHtmlToText,
} from "./rules";
import type {
  KnowledgeIndexer,
  KnowledgeIndexerDeps,
  KnowledgeLayer,
  KnowledgeRecord,
  ReindexReport,
} from "./types";

type ChunkSource = Readonly<{
  source: string;
  chunkIndex: number;
  text: string;
  title?: string;
  section?: string;
  layer?: KnowledgeLayer;
}>;

function assertPositiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return value;
}

function emptyByLayer(): Record<KnowledgeLayer, number> {
  return { plain: 0, technical: 0, app: 0 };
}

function isTreeDetailUrl(url: string): boolean {
  try {
    return /\/trees\/[^/]+/i.test(new URL(url).pathname);
  } catch {
    return true;
  }
}

export function createKnowledgeIndexer(
  deps: KnowledgeIndexerDeps,
): KnowledgeIndexer {
  const sitemapChunkSize = deps.chunkSize ?? DEFAULT_REINDEX_CHUNK_SIZE;
  const sitemapChunkOverlap =
    deps.chunkOverlap ?? DEFAULT_REINDEX_CHUNK_OVERLAP;
  const repoChunkSize = deps.chunkSize ?? DEFAULT_MARKDOWN_CHUNK_SIZE;
  const repoChunkOverlap =
    deps.chunkOverlap ?? DEFAULT_MARKDOWN_CHUNK_OVERLAP;
  const batchSize = assertPositiveInteger(
    deps.batchSize ?? DEFAULT_REINDEX_BATCH_SIZE,
    "batchSize",
  );

  async function embedAndWrite(
    chunks: readonly ChunkSource[],
    pages: number,
    mode: "repo" | "sitemap",
    dryRun: boolean,
    byLayer?: Readonly<Record<KnowledgeLayer, number>>,
  ): Promise<ReindexReport> {
    const totalChunks = chunks.length;
    const base = {
      mode,
      ...(byLayer !== undefined ? { byLayer } : {}),
      pages,
    };

    if (totalChunks === 0) {
      return {
        ...base,
        outcome: "no_chunks",
        chunks: 0,
        embedded: 0,
        upserted: 0,
      };
    }

    if (dryRun) {
      return {
        ...base,
        outcome: "dry_run",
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
          ...(chunk.title !== undefined ? { title: chunk.title } : {}),
          ...(chunk.section !== undefined ? { section: chunk.section } : {}),
          ...(chunk.layer !== undefined ? { layer: chunk.layer } : {}),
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
      ...base,
      outcome: "reindexed",
      chunks: totalChunks,
      embedded: vectors.length,
      upserted,
    };
  }

  async function reindexRepo(dryRun: boolean): Promise<ReindexReport> {
    if (!deps.source) {
      throw new Error(
        "Knowledge source is not configured for repo reindex",
      );
    }

    const documents = await deps.source.loadDocuments();
    const chunks: ChunkSource[] = [];
    const byLayer = emptyByLayer();

    for (const doc of documents) {
      const docChunks = chunkMarkdownDocument(
        doc,
        repoChunkSize,
        repoChunkOverlap,
      );
      docChunks.forEach((chunk, chunkIndex) => {
        chunks.push({
          source: doc.source,
          chunkIndex,
          text: chunk.text,
          title: doc.title,
          section: chunk.section,
          layer: doc.layer,
        });
        byLayer[doc.layer] += 1;
      });
    }

    return embedAndWrite(chunks, documents.length, "repo", dryRun, byLayer);
  }

  async function reindexSitemap(
    siteUrl: string | undefined,
    dryRun: boolean,
  ): Promise<ReindexReport> {
    if (!deps.fetcher) {
      throw new Error(
        "Site fetcher is not configured for sitemap reindex",
      );
    }
    if (!siteUrl) {
      throw new Error("siteUrl is required for sitemap reindex");
    }

    const sitemapXml = await deps.fetcher.fetchText(siteUrl);
    const pageUrls = parseSitemapUrls(sitemapXml, siteUrl).filter(
      (url) => !isTreeDetailUrl(url),
    );

    const chunks: ChunkSource[] = [];
    let pages = 0;

    for (const pageUrl of pageUrls) {
      const html = await deps.fetcher.fetchText(pageUrl);
      pages += 1;
      const text = stripHtmlToText(html);
      const pageChunks = chunkText(
        text,
        sitemapChunkSize,
        sitemapChunkOverlap,
      );
      pageChunks.forEach((chunk, chunkIndex) => {
        chunks.push({ source: pageUrl, chunkIndex, text: chunk });
      });
    }

    return embedAndWrite(chunks, pages, "sitemap", dryRun);
  }

  return {
    async reindex(input): Promise<ReindexReport> {
      const dryRun = input.dryRun ?? false;
      const mode =
        input.mode === "repo"
          ? "repo"
          : input.mode === "sitemap"
            ? "sitemap"
            : !input.siteUrl && deps.source
              ? "repo"
              : "sitemap";

      if (mode === "repo") {
        return reindexRepo(dryRun);
      }
      return reindexSitemap(input.siteUrl, dryRun);
    },
  };
}
