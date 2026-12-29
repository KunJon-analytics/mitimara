import { createHash } from "node:crypto";

import type { KnowledgeDocument } from "../types";

export const DEFAULT_REINDEX_CHUNK_SIZE = 600;
export const DEFAULT_REINDEX_CHUNK_OVERLAP = 20;
export const DEFAULT_REINDEX_BATCH_SIZE = 90;
export const DEFAULT_MARKDOWN_CHUNK_SIZE = 1_100;
export const DEFAULT_MARKDOWN_CHUNK_OVERLAP = 120;

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export function parseSitemapUrls(xml: string, siteUrl: string): string[] {
  let origin: string;
  try {
    origin = new URL(siteUrl).origin;
  } catch {
    return [];
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  const locPattern = /<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi;
  let match: RegExpExecArray | null;

  while ((match = locPattern.exec(xml)) !== null) {
    let raw = (match[1] ?? "").trim();
    raw = raw
      .replace(/^<!\[CDATA\[/, "")
      .replace(/\]\]>$/, "")
      .trim();
    if (raw.length === 0) continue;

    raw = decodeXmlEntities(raw);

    let parsed: URL;
    try {
      parsed = new URL(raw, siteUrl);
    } catch {
      continue;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    if (parsed.origin !== origin) continue;

    const href = parsed.href;
    if (seen.has(href)) continue;
    seen.add(href);
    urls.push(href);
  }

  return urls;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, body: string) => {
      const lower = body.toLowerCase();
      switch (lower) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        case "nbsp":
          return " ";
        default:
          break;
      }
      if (lower.startsWith("#x")) {
        const codePoint = Number.parseInt(lower.slice(2), 16);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return entity;
      }
      if (lower.startsWith("#")) {
        const codePoint = Number.parseInt(lower.slice(1), 10);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return entity;
      }
      return entity;
    },
  );
}

export function stripHtmlToText(html: string): string {
  const withoutBlocks = html.replace(
    /<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    " ",
  );
  const withoutComments = withoutBlocks.replace(/<!--[\s\S]*?-->/g, " ");
  const withoutTags = withoutComments.replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(withoutTags);
  return decoded.replace(/\s+/g, " ").trim();
}

export function chunkText(
  text: string,
  chunkSize: number = DEFAULT_REINDEX_CHUNK_SIZE,
  chunkOverlap: number = DEFAULT_REINDEX_CHUNK_OVERLAP,
): string[] {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError("chunkSize must be a positive integer");
  }
  if (
    !Number.isInteger(chunkOverlap) ||
    chunkOverlap < 0 ||
    chunkOverlap >= chunkSize
  ) {
    throw new RangeError("chunkOverlap must be >= 0 and < chunkSize");
  }
  if (text.trim().length === 0) return [];

  const normalized = text.trim();
  const step = chunkSize - chunkOverlap;
  const chunks: string[] = [];

  for (let start = 0; start < normalized.length; start += step) {
    const end = Math.min(start + chunkSize, normalized.length);
    const chunk = normalized.slice(start, end);
    if (chunk.trim().length > 0) {
      chunks.push(chunk);
    }
    if (end >= normalized.length) break;
  }

  return chunks;
}

export function chunkMarkdownDocument(
  doc: KnowledgeDocument,
  chunkSize: number = DEFAULT_MARKDOWN_CHUNK_SIZE,
  chunkOverlap: number = DEFAULT_MARKDOWN_CHUNK_OVERLAP,
): Array<Readonly<{ section: string; text: string }>> {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError("chunkSize must be a positive integer");
  }
  if (
    !Number.isInteger(chunkOverlap) ||
    chunkOverlap < 0 ||
    chunkOverlap >= chunkSize
  ) {
    throw new RangeError("chunkOverlap must be >= 0 and < chunkSize");
  }

  const lines = doc.content.replace(/\r\n?/g, "\n").split("\n");
  const sections: Array<Readonly<{ section: string; body: string }>> = [];
  let currentSection = "Overview";
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body.length > 0) {
      sections.push({ section: currentSection, body });
    }
    buffer = [];
  };

  for (const line of lines) {
    const heading = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      currentSection = (heading[2] ?? "Overview").trim() || "Overview";
      continue;
    }
    if (/^#\s+/.test(line)) {
      continue;
    }
    buffer.push(line);
  }
  flush();

  const chunks: Array<Readonly<{ section: string; text: string }>> = [];
  for (const { section, body } of sections) {
    const header = `[${doc.title} — ${section}]\n`;
    const maxBodyLength = chunkSize - header.length;
    if (maxBodyLength <= 0) {
      chunks.push({ section, text: header.slice(0, chunkSize) });
      continue;
    }
    const bodyOverlap = Math.min(
      chunkOverlap,
      Math.max(0, maxBodyLength - 1),
    );
    const bodyChunks = chunkText(body, maxBodyLength, bodyOverlap);
    for (const bodyChunk of bodyChunks) {
      const chunk = `${header}${bodyChunk}`;
      chunks.push({ section, text: chunk.slice(0, chunkSize) });
    }
  }
  return chunks;
}

export function buildChunkId(
  source: string,
  chunkIndex: number,
  text: string,
): string {
  return createHash("sha256")
    .update(`${source}:${chunkIndex}:${text}`)
    .digest("hex");
}
