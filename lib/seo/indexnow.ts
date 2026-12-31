const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const INDEXNOW_BATCH_LIMIT = 10_000;
const PRODUCTION_CANONICAL_HOSTS = new Set([
  "www.mitimara.com",
  "mitimara.com",
]);

const IGNORED_PATH_PREFIXES = [
  "docs/superpowers/",
  ".scratch/",
  ".github/",
  "scripts/",
];

export interface SubmitIndexNowOptions {
  urls: string[];
  key?: string;
  host: string;
  keyLocation: string;
  fetchImpl?: typeof fetch;
}

export interface SubmitIndexNowResult {
  skipped: boolean;
  reason?: string;
  status?: number;
  count: number;
}

export function isProductionCanonicalHost(host: string): boolean {
  return PRODUCTION_CANONICAL_HOSTS.has(host.trim().toLowerCase());
}

function normalizeChangedPath(file: string): string | null {
  const normalized = file
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");

  if (!normalized) return null;
  if (normalized.split("/").includes("__tests__")) return null;
  if (/\.(?:test|spec)\.[^/]+$/i.test(normalized)) return null;
  if (IGNORED_PATH_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return null;
  }
  if (normalized.toLowerCase() === "readme.md") return null;

  return normalized;
}

export function mapChangedFilesToUrls(
  files: string[],
  baseUrl: string,
): string[] {
  const base = baseUrl.replace(/\/+$/, "");
  const urls = new Set<string>();
  const add = (path: string) => {
    urls.add(path === "/" ? `${base}/` : `${base}${path}`);
  };

  for (const file of files) {
    const changedPath = normalizeChangedPath(file);
    if (!changedPath) continue;

    let match: RegExpMatchArray | null;

    if ((match = changedPath.match(/^content\/docs\/([^/]+)\.mdx$/))) {
      add(`/docs/${match[1]}`);
      add("/docs");
      continue;
    }

    if ((match = changedPath.match(/^content\/blog\/([^/]+)\.mdx$/))) {
      add(`/blog/${match[1]}`);
      add("/blog");
      continue;
    }

    if ((match = changedPath.match(/^content\/legal\/([^/]+)\.mdx$/))) {
      add(`/legal/${match[1]}`);
      continue;
    }

    if ((match = changedPath.match(/^content\/([^/]+)\.mdx$/))) {
      add(`/${match[1]}`);
      continue;
    }

    if (
      changedPath === "app/(marketing)/page.tsx" ||
      changedPath.startsWith("components/marketing/home/")
    ) {
      add("/");
      continue;
    }

    if (
      (match = changedPath.match(
        /^app\/\(marketing\)\/([^/]+)\/page\.tsx$/,
      ))
    ) {
      add(`/${match[1]}`);
      continue;
    }

    if (
      changedPath === "lib/seo/llms-txt.ts" ||
      changedPath === "app/llms.txt/route.ts"
    ) {
      add("/llms.txt");
    }
  }

  return Array.from(urls).sort();
}

function filterProductionUrls(urls: string[], host: string): string[] {
  const seen = new Set<string>();
  const filtered: string[] = [];

  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      continue;
    }

    if (parsed.protocol !== "https:") continue;
    if (parsed.username || parsed.password) continue;

    const parsedHost = parsed.host.toLowerCase();
    if (parsedHost !== host) continue;
    if (!isProductionCanonicalHost(parsedHost)) continue;

    if (seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    filtered.push(parsed.href);
  }

  return filtered;
}

export async function submitIndexNowUrls(
  options: SubmitIndexNowOptions,
): Promise<SubmitIndexNowResult> {
  const host = options.host.trim().toLowerCase();

  if (!isProductionCanonicalHost(host)) {
    return { skipped: true, reason: "non_production_host", count: 0 };
  }

  const key = options.key?.trim();
  if (!key) {
    return { skipped: true, reason: "missing_key", count: 0 };
  }

  const urls = filterProductionUrls(options.urls, host);
  if (urls.length === 0) {
    return { skipped: true, reason: "no_urls", count: 0 };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let status: number | undefined;

  for (let index = 0; index < urls.length; index += INDEXNOW_BATCH_LIMIT) {
    const batch = urls.slice(index, index + INDEXNOW_BATCH_LIMIT);
    const response = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        host,
        key,
        keyLocation: options.keyLocation,
        urlList: batch,
      }),
    });
    status = response.status;
  }

  return { skipped: false, status, count: urls.length };
}
