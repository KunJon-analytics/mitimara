const ALLOWED_IMAGE_HOSTS = new Set(["res.cloudinary.com"]);

export function resolveSafeOgImageUrl(
  raw: string | null | undefined,
  fallbackPath: string,
  baseUrl: string,
): string {
  const baseOrigin = new URL(baseUrl).origin;
  const fallbackUrl = new URL(fallbackPath.replace(/^\/+/, ""), `${baseOrigin}/`).toString();

  if (!raw) return fallbackUrl;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackUrl;

  if (trimmed.startsWith("//") || trimmed.includes("..")) {
    return fallbackUrl;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") return fallbackUrl;
      if (
        parsed.origin === baseOrigin ||
        ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
      ) {
        return parsed.toString();
      }
      return fallbackUrl;
    } catch {
      return fallbackUrl;
    }
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return fallbackUrl;
  }

  try {
    const resolved = new URL(trimmed.replace(/^\/+/, ""), `${baseOrigin}/`);
    if (resolved.origin !== baseOrigin) return fallbackUrl;
    return resolved.toString();
  } catch {
    return fallbackUrl;
  }
}
