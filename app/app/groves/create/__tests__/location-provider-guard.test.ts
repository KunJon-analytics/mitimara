import { existsSync, readFileSync, readdirSync } from "node:fs";
import {
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { describe, expect, it } from "vitest";

import { groveConfig } from "@/config/rules";
import {
  canCreateGrove,
  normalizeGroveSlug,
  validateGroveSlug,
} from "@/lib/groves/slug";

const ROOT = process.cwd();
const APP_APP_ROOT = resolve(ROOT, "app/app");
const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx"]);
const LAYOUT_FILENAMES = [
  "layout.tsx",
  "layout.ts",
  "layout.jsx",
  "layout.js",
];

const FORBIDDEN_SLUG_IMPORTS: RegExp[] = [
  /^h3-js(?:\/|$)/,
  /^zod(?:\/|$)/,
  /^@\/env(?:\.mjs|\/|$)/,
  /^@\/lib\/prisma(?:\/|$)/,
  /^next(?:\/|$)/,
];

function toRepoPath(filePath: string): string {
  return relative(ROOT, filePath).replace(/\\/g, "/");
}

function walkAppAppFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...walkAppAppFiles(fullPath));
    } else if (
      entry.isFile() &&
      SCAN_EXTENSIONS.has(
        entry.name.slice(entry.name.lastIndexOf(".")),
      )
    ) {
      results.push(fullPath);
    }
  }

  return results;
}

function layoutMountsLocationProvider(source: string): boolean {
  const importsProvider =
    /import\s*\{\s*LocationProvider\s*\}\s*from\s*["']@\/components\/providers\/location-provider["']/.test(
      source,
    );
  const rendersProvider =
    /<LocationProvider(?:\s[^>]*)?>\s*\{children\}\s*<\/LocationProvider>/.test(
      source,
    );
  return importsProvider && rendersProvider;
}

function isWithinAppApp(dir: string): boolean {
  const rel = relative(APP_APP_ROOT, dir);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function findProviderAncestorLayout(filePath: string): string | null {
  let dir = dirname(filePath);
  while (isWithinAppApp(dir)) {
    for (const layoutName of LAYOUT_FILENAMES) {
      const candidate = join(dir, layoutName);
      if (!existsSync(candidate)) continue;
      const source = readFileSync(candidate, "utf8");
      if (layoutMountsLocationProvider(source)) {
        return toRepoPath(candidate);
      }
    }
    if (dir === APP_APP_ROOT) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function discoverLocationHookCallers(): string[] {
  const callRe = /\buseCurrentLocation\s*\(/;
  return walkAppAppFiles(APP_APP_ROOT)
    .filter((file) => callRe.test(readFileSync(file, "utf8")))
    .map(toRepoPath)
    .sort();
}

function collectModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticImportRe =
    /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = staticImportRe.exec(source)) !== null) {
    specifiers.push(match[1]);
  }

  const dynamicImportRe =
    /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
  while ((match = dynamicImportRe.exec(source)) !== null) {
    specifiers.push(match[1]);
  }

  return specifiers;
}

describe("/app/groves/create LocationProvider guard", () => {
  it("mounts LocationProvider in app/app/groves/create/layout.tsx", () => {
    const layoutPath = resolve(ROOT, "app/app/groves/create/layout.tsx");

    expect(existsSync(layoutPath)).toBe(true);
    const source = readFileSync(layoutPath, "utf8");
    expect(source).toContain(
      'import { LocationProvider } from "@/components/providers/location-provider";',
    );
    expect(source).toMatch(
      /<LocationProvider(?:\s[^>]*)?>\s*\{children\}\s*<\/LocationProvider>/,
    );
  });

  it("wraps every app/app useCurrentLocation caller in a LocationProvider ancestor layout", () => {
    const callers = discoverLocationHookCallers();

    expect(callers.length).toBeGreaterThan(0);
    expect(callers).toContain(
      "app/app/groves/create/_components/create-grove-wizard.tsx",
    );

    const uncovered = callers.filter(
      (caller) => findProviderAncestorLayout(resolve(ROOT, caller)) === null,
    );
    expect(uncovered).toEqual([]);
  });

  it("keeps the create grove wizard off the heavy validation module", () => {
    const wizardPath = resolve(
      ROOT,
      "app/app/groves/create/_components/create-grove-wizard.tsx",
    );
    const source = readFileSync(wizardPath, "utf8");

    expect(source).toContain('from "@/lib/groves/slug"');
    expect(source).not.toContain('from "@/lib/groves/validation"');
  });
});

describe("lib/groves/slug", () => {
  it("normalizes mixed case, punctuation, whitespace, and non-strings", () => {
    expect(normalizeGroveSlug("  My Grove!!  ")).toBe("my-grove");
    expect(normalizeGroveSlug("Kilimani___Ridge")).toBe("kilimani-ridge");
    expect(normalizeGroveSlug("---Admin---")).toBe("admin");
    expect(normalizeGroveSlug("A  -  B")).toBe("a-b");
    expect(normalizeGroveSlug(42 as unknown as string)).toBe("");

    const long = normalizeGroveSlug(
      `${"a".repeat(groveConfig.slugMaxLength)}-extra`,
    );
    expect(long).toBe("a".repeat(groveConfig.slugMaxLength));

    const truncatedTrailingHyphen = normalizeGroveSlug(
      `${"a".repeat(groveConfig.slugMaxLength - 1)} b`,
    );
    expect(truncatedTrailingHyphen).toBe(
      "a".repeat(groveConfig.slugMaxLength - 1),
    );
  });

  it("accepts valid slugs within the configured length bounds", () => {
    expect(validateGroveSlug("abc")).toEqual({ ok: true, slug: "abc" });
    expect(
      validateGroveSlug("a".repeat(groveConfig.slugMaxLength)),
    ).toEqual({
      ok: true,
      slug: "a".repeat(groveConfig.slugMaxLength),
    });
  });

  it("rejects empty, too-short, too-long, malformed, and reserved slugs", () => {
    expect(validateGroveSlug("")).toMatchObject({
      ok: false,
      code: "invalid_slug",
      field: "slug",
    });
    expect(validateGroveSlug("ab")).toMatchObject({
      ok: false,
      code: "invalid_slug",
      field: "slug",
    });
    expect(
      validateGroveSlug("a".repeat(groveConfig.slugMaxLength + 1)),
    ).toMatchObject({ ok: false, code: "invalid_slug" });

    for (const malformed of [
      "Bad Slug",
      "bad--slug",
      "-leading",
      "trailing-",
      "bad_slug",
      "bad.slug",
    ]) {
      expect(validateGroveSlug(malformed), malformed).toMatchObject({
        ok: false,
        code: "invalid_slug",
        field: "slug",
      });
    }

    for (const reserved of groveConfig.reservedSlugs) {
      expect(validateGroveSlug(reserved), reserved).toMatchObject({
        ok: false,
        code: "slug_reserved",
        field: "slug",
      });
    }
  });

  it("allows admins and trust scores at or above the creator threshold", () => {
    expect(canCreateGrove({ trustScore: 40 })).toBe(true);
    expect(canCreateGrove({ trustScore: 39 })).toBe(false);
    expect(canCreateGrove({ trustScore: 100, role: "USER" })).toBe(true);
    expect(canCreateGrove({ trustScore: 0, role: "ADMIN" })).toBe(true);
    expect(canCreateGrove({ trustScore: Number.NaN })).toBe(false);
    expect(canCreateGrove({ trustScore: Number.POSITIVE_INFINITY })).toBe(
      false,
    );
  });

  it("imports no h3-js, zod, env, prisma, or next modules", () => {
    const source = readFileSync(
      resolve(ROOT, "lib/groves/slug.ts"),
      "utf8",
    );
    const specifiers = collectModuleSpecifiers(source);

    expect(specifiers).toContain("@/config/rules");
    expect(
      specifiers.filter((specifier) =>
        FORBIDDEN_SLUG_IMPORTS.some((pattern) => pattern.test(specifier)),
      ),
    ).toEqual([]);
  });
});
