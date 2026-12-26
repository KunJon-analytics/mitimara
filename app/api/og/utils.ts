import { readFile } from "node:fs/promises";
import path from "node:path";

import { env } from "@/env.mjs";
import { classifyOgImageInput, detectImageMimeFromBytes } from "./url-guard";

export const SIZE = {
  width: 1200,
  height: 630,
};

export const DEFAULT_URL = env.NEXT_PUBLIC_APP_URL;

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const PUBLIC_ASSETS_DIR = path.resolve(PUBLIC_DIR, "assets");
const FONT_PATH = path.resolve(PUBLIC_DIR, "fonts", "CalSans-SemiBold.ttf");

let cachedFontPromise: Promise<ArrayBuffer> | null = null;

export function getCalSemiBold(): Promise<ArrayBuffer> {
  if (!cachedFontPromise) {
    cachedFontPromise = readFile(FONT_PATH).then((buf) =>
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    );
  }
  return cachedFontPromise;
}

function getMimeType(relativePath: string): string {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/png";
}

async function readLocalAssetDataUri(
  relativePath: string,
): Promise<string | null> {
  const resolved = path.resolve(PUBLIC_DIR, relativePath);
  const relativeToAssets = path.relative(PUBLIC_ASSETS_DIR, resolved);
  if (relativeToAssets.startsWith("..") || path.isAbsolute(relativeToAssets)) {
    return null;
  }

  try {
    const bytes = await readFile(resolved);
    const mime = detectImageMimeFromBytes(bytes) ?? getMimeType(relativePath);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

const ALLOWED_REMOTE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const MAX_REMOTE_IMAGE_BYTES = 5 * 1024 * 1024;

async function fetchRemoteImageDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) return null;

    const mime =
      response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
      "";
    if (!ALLOWED_REMOTE_MIMES.has(mime)) return null;

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_REMOTE_IMAGE_BYTES) {
      return null;
    }

    const detectedMime = detectImageMimeFromBytes(new Uint8Array(arrayBuffer));
    if (!detectedMime) return null;

    return `data:${detectedMime};base64,${Buffer.from(arrayBuffer).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function loadOgImageSrc(
  raw: string | null | undefined,
  fallbackRelativePath: string,
): Promise<string> {
  const safeFallback = fallbackRelativePath.replace(/^\/+/, "");
  const classified = classifyOgImageInput(raw, safeFallback, DEFAULT_URL);

  if (classified.kind === "remote") {
    const remote = await fetchRemoteImageDataUri(classified.url);
    if (remote) return remote;
    return (await readLocalAssetDataUri(safeFallback)) ?? "";
  }

  const primary = await readLocalAssetDataUri(classified.relativePath);
  if (primary) return primary;

  if (classified.relativePath !== safeFallback) {
    const fallback = await readLocalAssetDataUri(safeFallback);
    if (fallback) return fallback;
  }

  return "";
}
