import { describe, expect, it } from "vitest";

import {
  buildChunkId,
  chunkMarkdownDocument,
  chunkText,
  stripHtmlToText,
} from "@/lib/ai/rules";
import { createTestAiHarness } from "@/lib/ai/testing";
import type {
  KnowledgeDocument,
  KnowledgeRecord,
} from "@/lib/ai/types";

const SITE_URL = "https://example.com/sitemap.xml";

function sitemapFor(urls: readonly string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><urlset>${urls
    .map((url) => `<url><loc>${url}</loc></url>`)
    .join("")}</urlset>`;
}

function pageHtml(text: string): string {
  return `<html><body><main><p>${text}</p></main></body></html>`;
}

function seedPages(
  harness: ReturnType<typeof createTestAiHarness>,
  urls: readonly string[],
  texts: readonly string[],
): void {
  harness.fetcher.setPage(SITE_URL, sitemapFor(urls));
  urls.forEach((url, index) => {
    harness.fetcher.setPage(url, pageHtml(texts[index] ?? ""));
  });
}

describe("createKnowledgeIndexer", () => {
  it("returns no_chunks without calling embedPassages, deleteAll, or upsert", async () => {
    const harness = createTestAiHarness();
    const pageUrl = "https://example.com/empty";
    harness.fetcher.setPage(SITE_URL, sitemapFor([pageUrl]));
    harness.fetcher.setPage(
      pageUrl,
      "<html><body><script>alert('only script')</script></body></html>",
    );

    const report = await harness.indexer.reindex({ siteUrl: SITE_URL });

    expect(report).toEqual({
      outcome: "no_chunks",
      mode: "sitemap",
      pages: 1,
      chunks: 0,
      embedded: 0,
      upserted: 0,
    });
    expect(harness.embedder.batches).toHaveLength(0);
    expect(harness.writer.deleteAllCount).toBe(0);
    expect(harness.writer.upserts).toHaveLength(0);
    expect(harness.fetcher.calls).toEqual([SITE_URL, pageUrl]);
  });

  it("skips all embed and Pinecone writer calls in dryRun mode", async () => {
    const harness = createTestAiHarness();
    const urls = [
      "https://example.com/docs/a",
      "https://example.com/docs/b",
    ];
    harness.fetcher.setPage(
      SITE_URL,
      sitemapFor([...urls, "https://other.example.com/docs/c"]),
    );
    harness.fetcher.setPage(
      urls[0],
      pageHtml("MitiMara plants native trees across Africa."),
    );
    harness.fetcher.setPage(
      urls[1],
      pageHtml("Mango trees thrive in tropical climates."),
    );

    const report = await harness.indexer.reindex({
      siteUrl: SITE_URL,
      dryRun: true,
    });

    expect(report.outcome).toBe("dry_run");
    expect(report.mode).toBe("sitemap");
    expect(report.pages).toBe(2);
    expect(report.chunks).toBeGreaterThan(0);
    expect(report.embedded).toBe(0);
    expect(report.upserted).toBe(0);
    expect(harness.embedder.batches).toHaveLength(0);
    expect(harness.writer.deleteAllCount).toBe(0);
    expect(harness.writer.upserts).toHaveLength(0);
    expect(harness.fetcher.calls).toEqual([SITE_URL, ...urls]);
  });

  it("prevents deleteAll when embedding fails on the first batch", async () => {
    const harness = createTestAiHarness();
    const pageUrl = "https://example.com/docs/a";
    harness.fetcher.setPage(SITE_URL, sitemapFor([pageUrl]));
    harness.fetcher.setPage(
      pageUrl,
      pageHtml("MitiMara plants native trees across Africa."),
    );
    harness.embedder.failNext(new Error("embed service down"));

    await expect(
      harness.indexer.reindex({ siteUrl: SITE_URL }),
    ).rejects.toThrow("embed service down");

    expect(harness.embedder.batches).toHaveLength(0);
    expect(harness.writer.deleteAllCount).toBe(0);
    expect(harness.writer.upserts).toHaveLength(0);
  });

  it("prevents deleteAll when a later embedding batch fails", async () => {
    const harness = createTestAiHarness({ reindex: { batchSize: 1 } });
    const pageUrl = "https://example.com/docs/long";
    harness.fetcher.setPage(SITE_URL, sitemapFor([pageUrl]));
    harness.fetcher.setPage(pageUrl, pageHtml("a".repeat(700)));
    harness.embedder.failOnCall(2, new Error("second embed batch failed"));

    await expect(
      harness.indexer.reindex({ siteUrl: SITE_URL }),
    ).rejects.toThrow("second embed batch failed");

    expect(harness.embedder.batches).toHaveLength(1);
    expect(harness.writer.deleteAllCount).toBe(0);
    expect(harness.writer.upserts).toHaveLength(0);
  });

  it("embeds all chunks in batches of 90 before calling deleteAll", async () => {
    const harness = createTestAiHarness();
    const urls = ["a", "b", "c", "d"].map(
      (name) => `https://example.com/docs/${name}`,
    );
    const texts = ["a", "b", "c", "d"].map((letter) => letter.repeat(16_000));
    seedPages(harness, urls, texts);

    const report = await harness.indexer.reindex({ siteUrl: SITE_URL });

    expect(report).toEqual({
      outcome: "reindexed",
      mode: "sitemap",
      pages: 4,
      chunks: 112,
      embedded: 112,
      upserted: 112,
    });
    expect(harness.embedder.batches.map((batch) => batch.length)).toEqual([
      90, 22,
    ]);
    expect(harness.writer.upserts.map((batch) => batch.length)).toEqual([
      90, 22,
    ]);
    expect(harness.writer.deleteAllCount).toBe(1);

    const embedIndexes = harness.timeline
      .map((event, index) =>
        event.startsWith("embedder:embedPassages") ? index : -1,
      )
      .filter((index) => index >= 0);
    const deleteIndex = harness.timeline.indexOf("writer:deleteAll");
    const upsertIndexes = harness.timeline
      .map((event, index) =>
        event.startsWith("writer:upsert") ? index : -1,
      )
      .filter((index) => index >= 0);

    expect(embedIndexes).toHaveLength(2);
    expect(Math.max(...embedIndexes)).toBeLessThan(deleteIndex);
    expect(deleteIndex).toBeLessThan(Math.min(...upsertIndexes));
  });

  it("upserts batches of 90 with deterministic ids, values, and metadata", async () => {
    const harness = createTestAiHarness();
    const urls = ["a", "b", "c", "d"].map(
      (name) => `https://example.com/docs/${name}`,
    );
    const texts = ["a", "b", "c", "d"].map((letter) => letter.repeat(16_000));
    seedPages(harness, urls, texts);

    await harness.indexer.reindex({ siteUrl: SITE_URL });

    const allRecords = harness.writer.upserts.flat();
    expect(harness.writer.upserts.map((batch) => batch.length)).toEqual([
      90, 22,
    ]);
    expect(allRecords).toHaveLength(112);

    const expectedRecords: KnowledgeRecord[] = [];
    urls.forEach((url, pageIndex) => {
      const pageText = stripHtmlToText(pageHtml(texts[pageIndex] ?? ""));
      const chunks = chunkText(pageText);
      expect(chunks.length).toBeGreaterThan(0);
      chunks.forEach((chunk, chunkIndex) => {
        expectedRecords.push({
          id: buildChunkId(url, chunkIndex, chunk),
          values: [chunk.length, 1],
          metadata: { text: chunk, source: url },
        });
      });
    });

    expect(allRecords).toEqual(expectedRecords);
  });

  it("filters /trees/[id] detail URLs in sitemap mode while keeping /trees", async () => {
    const harness = createTestAiHarness();
    const treesUrl = "https://example.com/trees";
    harness.fetcher.setPage(
      SITE_URL,
      sitemapFor([treesUrl, "https://example.com/trees/tree-123"]),
    );
    harness.fetcher.setPage(treesUrl, pageHtml("Public trees map."));

    const report = await harness.indexer.reindex({ siteUrl: SITE_URL });

    expect(report.mode).toBe("sitemap");
    expect(report.pages).toBe(1);
    expect(harness.fetcher.calls).toEqual([SITE_URL, treesUrl]);
    expect(harness.fetcher.calls).not.toContain(
      "https://example.com/trees/tree-123",
    );
  });

  it("runs repo mode by default when source exists and no siteUrl is given", async () => {
    const harness = createTestAiHarness();
    const documents: KnowledgeDocument[] = [
      {
        source: "/blog/hello",
        title: "Hello Guide",
        layer: "plain",
        content: "## Intro\n\nPlant a tree.",
      },
      {
        source: "/docs/hello",
        title: "Hello Rules",
        layer: "technical",
        content: "## Rules\n\nExact numbers here.",
      },
      {
        source: "/app",
        title: "App Help",
        layer: "app",
        content: "## Steps\n\nOpen the app.",
      },
    ];
    harness.source.setDocuments(documents);

    const report = await harness.indexer.reindex({});

    expect(report.mode).toBe("repo");
    expect(report.outcome).toBe("reindexed");
    expect(report.pages).toBe(3);
    expect(report.byLayer).toEqual({
      plain: 1,
      technical: 1,
      app: 1,
    });
    expect(report.chunks).toBe(3);
    expect(harness.source.loadCount).toBe(1);
    expect(harness.fetcher.calls).toEqual([]);
  });

  it("repo mode dryRun chunks markdown documents without embedding or writing", async () => {
    const harness = createTestAiHarness();
    const documents: KnowledgeDocument[] = [
      {
        source: "/docs/rewards",
        title: "Rewards",
        layer: "technical",
        content: `## Points\n\nStart with 10 points.\n\n## Refills\n\n${"refill ".repeat(200)}`,
      },
      {
        source: "/blog/plant",
        title: "Planting",
        layer: "plain",
        content: "## Steps\n\nDig a hole and plant the tree.",
      },
      {
        source: "/app",
        title: "Quick Help",
        layer: "app",
        content: "## Help\n\nOpen the plant flow in Pi Browser.",
      },
    ];
    harness.source.setDocuments(documents);

    const report = await harness.indexer.reindex({
      mode: "repo",
      dryRun: true,
    });

    const expectedChunks = documents.flatMap((doc) =>
      chunkMarkdownDocument(doc),
    );
    expect(report.mode).toBe("repo");
    expect(report.outcome).toBe("dry_run");
    expect(report.pages).toBe(3);
    expect(report.chunks).toBe(expectedChunks.length);
    expect(report.embedded).toBe(0);
    expect(report.upserted).toBe(0);
    expect(report.byLayer).toEqual({
      plain: 1,
      technical: expectedChunks.filter((chunk) =>
        chunk.text.includes("[Rewards —"),
      ).length,
      app: 1,
    });
    expect(harness.embedder.batches).toHaveLength(0);
    expect(harness.writer.deleteAllCount).toBe(0);
    expect(harness.writer.upserts).toHaveLength(0);
    expect(harness.timeline).toContain("source:loadDocuments");
  });

  it("repo mode embeds everything before deleteAll and stores full chunk metadata", async () => {
    const harness = createTestAiHarness();
    const documents: KnowledgeDocument[] = [
      {
        source: "/docs/rewards",
        title: "Rewards",
        layer: "technical",
        content: `## Points\n\nStart with 10 points.\n\n## Refills\n\n${"refill ".repeat(400)}`,
      },
      {
        source: "/blog/plant",
        title: "Planting",
        layer: "plain",
        content: "## Steps\n\nDig a hole and plant the tree.",
      },
      {
        source: "/app",
        title: "Quick Help",
        layer: "app",
        content: "## Help\n\nOpen the plant flow in Pi Browser.",
      },
    ];
    harness.source.setDocuments(documents);

    const report = await harness.indexer.reindex({ mode: "repo" });
    const expectedChunks = documents.flatMap((doc) =>
      docChunksWithMeta(doc),
    );

    expect(report.outcome).toBe("reindexed");
    expect(report.mode).toBe("repo");
    expect(report.pages).toBe(3);
    expect(report.chunks).toBe(expectedChunks.length);
    expect(report.embedded).toBe(expectedChunks.length);
    expect(report.upserted).toBe(expectedChunks.length);

    const allRecords = harness.writer.upserts.flat();
    expect(allRecords).toEqual(
      expectedChunks.map((chunk) => ({
        id: buildChunkId(chunk.source, chunk.chunkIndex, chunk.text),
        values: [chunk.text.length, 1],
        metadata: {
          text: chunk.text,
          source: chunk.source,
          title: chunk.title,
          section: chunk.section,
          layer: chunk.layer,
        },
      })),
    );
    for (const record of allRecords) {
      expect(record.metadata.text.startsWith(
        `[${record.metadata.title} — ${record.metadata.section}]\n`,
      )).toBe(true);
    }

    const embedIndexes = harness.timeline
      .map((event, index) =>
        event.startsWith("embedder:embedPassages") ? index : -1,
      )
      .filter((index) => index >= 0);
    const deleteIndex = harness.timeline.indexOf("writer:deleteAll");
    expect(embedIndexes.length).toBeGreaterThan(0);
    expect(Math.max(...embedIndexes)).toBeLessThan(deleteIndex);
  });

  it("repo mode returns no_chunks when the source has no documents", async () => {
    const harness = createTestAiHarness();
    const report = await harness.indexer.reindex({ mode: "repo" });

    expect(report).toEqual({
      outcome: "no_chunks",
      mode: "repo",
      byLayer: { plain: 0, technical: 0, app: 0 },
      pages: 0,
      chunks: 0,
      embedded: 0,
      upserted: 0,
    });
    expect(harness.writer.deleteAllCount).toBe(0);
  });
});

function docChunksWithMeta(doc: KnowledgeDocument) {
  return chunkMarkdownDocument(doc).map((chunk, chunkIndex) => ({
    source: doc.source,
    chunkIndex,
    text: chunk.text,
    title: doc.title,
    section: chunk.section,
    layer: doc.layer,
  }));
}
