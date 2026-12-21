import { describe, expect, it } from "vitest";

import {
  buildChunkId,
  chunkText,
  stripHtmlToText,
} from "@/lib/ai/rules";
import { createTestAiHarness } from "@/lib/ai/testing";
import type { KnowledgeRecord } from "@/lib/ai/types";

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
});
