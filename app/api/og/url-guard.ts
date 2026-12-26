const ALLOWED_REMOTE_HOSTS = new Set(["res.cloudinary.com"]);
const ALLOWED_EXTENSIONS = /\.(png|jpe?g|webp)$/i;
const ENCODED_TRAVERSAL = /%2e|%2f|%5c/i;

export type ClassifiedOgImage =
  | { readonly kind: "local"; readonly relativePath: string }
  | { readonly kind: "remote"; readonly url: string };

function isSafeLocalAssetPath(relativePath: string): boolean {
  if (!relativePath) return false;
  if (relativePath.includes("\0") || relativePath.includes("\\")) return false;
  if (relativePath.includes("..") || ENCODED_TRAVERSAL.test(relativePath)) {
    return false;
  }
  const normalized = relativePath.replace(/^\/+/, "");
  if (!normalized.startsWith("assets/")) return false;
  if (!ALLOWED_EXTENSIONS.test(normalized)) return false;
  return true;
}

export function classifyOgImageInput(
  raw: string | null | undefined,
  fallbackRelativePath: string,
  baseUrl: string,
): ClassifiedOgImage {
  const safeFallback = fallbackRelativePath.replace(/^\/+/, "");
  const fallback: ClassifiedOgImage = {
    kind: "local",
    relativePath: safeFallback,
  };

  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (
    trimmed.includes("\0") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("//")
  ) {
    return fallback;
  }

  let baseOrigin: string;
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    return fallback;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.username || parsed.password) return fallback;
      if (parsed.port && parsed.port !== "443" && parsed.origin !== baseOrigin) {
        return fallback;
      }

      if (parsed.origin === baseOrigin) {
        const localPath = parsed.pathname.replace(/^\/+/, "");
        if (isSafeLocalAssetPath(localPath)) {
          return { kind: "local", relativePath: localPath };
        }
        return fallback;
      }

      if (parsed.protocol !== "https:") return fallback;
      if (parsed.port && parsed.port !== "443") return fallback;
      if (ALLOWED_REMOTE_HOSTS.has(parsed.hostname.toLowerCase())) {
        return { kind: "remote", url: parsed.toString() };
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return fallback;
  }

  const normalized = trimmed.replace(/^\/+/, "");
  if (isSafeLocalAssetPath(normalized)) {
    return { kind: "local", relativePath: normalized };
  }

  return fallback;
}

export function resolveSafeOgImageUrl(
  raw: string | null | undefined,
  fallbackRelativePath: string,
  baseUrl: string,
): string {
  const classified = classifyOgImageInput(raw, fallbackRelativePath, baseUrl);
  if (classified.kind === "remote") return classified.url;
  const baseOrigin = new URL(baseUrl).origin;
  return new URL(classified.relativePath, `${baseOrigin}/`).toString();
}

export function detectImageMimeFromBytes(
  bytes: Uint8Array,
): "image/png" | "image/jpeg" | "image/webp" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}
