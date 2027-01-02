import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

const BASE_PURE_SEAM_FILES = [
  "config/map.ts",
  "config/rules.ts",
  "config/site.ts",
  "inngest/client.ts",
  "lib/local-bounty/utils.ts",
];

const DOMAIN_LIB_DIRS = [
  "shared",
  "auth",
  "payments",
  "trees",
  "media",
  "ai",
  "queries",
  "seo",
  "geo",
  "ads",
  "adoptions",
  "groves",
] as const;

const COMPOSITION_ROOTS = new Set([
  "lib/auth/index.ts",
  "lib/payments/index.ts",
  "lib/trees/index.ts",
  "lib/media/index.ts",
  "lib/ai/index.ts",
  "lib/queries/index.ts",
  "lib/ads/index.ts",
  "lib/adoptions/index.ts",
  "lib/groves/index.ts",
]);

const FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
  /^@\/env\.mjs$/,
  /^@\/lib\/prisma$/,
  /^next(?:\/|$)/,
  /^@\/lib\/notifications\/telegram$/,
];

const AI_FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
  /^@\/env\.mjs$/,
  /^@\/lib\/prisma$/,
  /^@\/inngest\/client$/,
  /^inngest(?:\/|$)/,
  /^@pinecone-database\/pinecone(?:\/|$)/,
  /^@openrouter\/ai-sdk-provider(?:\/|$)/,
  /^@ai-sdk\/openai-compatible(?:\/|$)/,
  /^next(?:\/|$)/,
  /^(?:\.\.?\/)+index$/,
  /^@\/lib\/ai$/,
];

const MEDIA_FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
  /^cloudinary(?:\/|$)/,
  /^uploadthing(?:\/|$)/,
  /^@\/lib\/prisma$/,
  /^@\/env\.mjs$/,
  /^@\/inngest\/client$/,
  /^next(?:\/|$)/,
  /^(?:\.\.?\/)+index$/,
  /^@\/lib\/media$/,
];

const DOMAIN_RULE_SYMBOLS = new Set([
  "subscriptionConfig",
  "treeLogicConfig",
  "localBountyLogicConfig",
  "STARTER_POINTS",
  "MONTHS_BEFORE_TREES_ARCHIVE",
  "MIN_POLICING_POINTS",
  "POLICING_REWARDS",
  "REWARD_COOLDOWN_DAYS",
  "TREE_RECOMMENDATION_COST",
  "CUTOFF_VERIFICATIONS",
  "MIN_EXCHANGE_POINTS",
  "PLANTER_ECOSYSTEM_REWARD",
  "VERIFIER_ECOSYSTEM_REWARD",
  "getVerificationQuorum",
]);

const SCAN_DIRS = [
  "actions",
  "app",
  "components",
  "content",
  "inngest",
  "lib",
  "hooks",
];

const SCAN_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".mdx",
]);

function isClauseTypeOnly(clause: string): boolean {
  const match = clause.match(/^\{\s*([\s\S]*)\s*\}$/);
  if (!match) return false;

  const specifiers = match[1]
    .split(",")
    .map((specifier) => specifier.trim())
    .filter(Boolean);

  return (
    specifiers.length > 0 &&
    specifiers.every((specifier) => /^type\s+/.test(specifier))
  );
}

function collectRuntimeImports(source: string): string[] {
  const imports: string[] = [];

  const staticImportRe =
    /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = staticImportRe.exec(source)) !== null) {
    const [, typeKeyword, clause, moduleSource] = match;
    if (typeKeyword) continue;
    if (clause && isClauseTypeOnly(clause)) continue;
    imports.push(moduleSource);
  }

  const dynamicImportRe = /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
  while ((match = dynamicImportRe.exec(source)) !== null) {
    imports.push(match[1]);
  }

  return imports;
}

function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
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

function walkTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...walkTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      results.push(fullPath);
    }
  }

  return results;
}

function discoverDomainRuntimeFiles(): string[] {
  return DOMAIN_LIB_DIRS.flatMap((dir) =>
    walkTsFiles(resolve(ROOT, "lib", dir)),
  )
    .map((file) => relative(ROOT, file).replace(/\\/g, "/"))
    .filter((file) => !COMPOSITION_ROOTS.has(file))
    .sort();
}

const DOMAIN_RUNTIME_FILES = discoverDomainRuntimeFiles();
const PURE_SEAM_FILES = [...BASE_PURE_SEAM_FILES, ...DOMAIN_RUNTIME_FILES];
const AI_PURE_SEAM_FILES = DOMAIN_RUNTIME_FILES.filter((file) =>
  file.startsWith("lib/ai/"),
);
const MEDIA_PURE_SEAM_FILES = DOMAIN_RUNTIME_FILES.filter((file) =>
  file.startsWith("lib/media/"),
);

function findConfigSiteImportedNames(source: string): string[] {
  const names: string[] = [];
  const importRe =
    /(?:^|\n)[ \t]*import\s+(?!type\s)([^;]*?)\s+from\s+["']@\/config\/site["']/g;
  let match: RegExpExecArray | null;

  while ((match = importRe.exec(source)) !== null) {
    const clause = match[1].trim();
    if (clause.startsWith("*")) {
      names.push("*");
      continue;
    }

    const namedMatch = clause.match(/\{([\s\S]*)\}/);
    if (namedMatch) {
      for (const raw of namedMatch[1].split(",")) {
        const specifier = raw.trim();
        if (!specifier) continue;
        const withoutType = specifier.replace(/^type\s+/, "");
        const importedName = withoutType.split(/\s+as\s+/)[0]?.trim();
        if (importedName) names.push(importedName);
      }
    } else if (clause) {
      names.push(clause);
    }
  }

  return names;
}

describe("domain runtime file discovery", () => {
  it("scans all non-test .ts files under lib domains except the composition roots", () => {
    expect(DOMAIN_RUNTIME_FILES.length).toBeGreaterThan(0);
    expect(DOMAIN_RUNTIME_FILES).toContain("lib/shared/prisma-errors.ts");
    expect(DOMAIN_RUNTIME_FILES).toContain("lib/shared/guards.ts");
    expect(DOMAIN_RUNTIME_FILES).toContain("lib/auth/adapters.ts");
    expect(
      DOMAIN_RUNTIME_FILES.some((file) => file.includes("/__tests__/")),
    ).toBe(false);
    for (const root of COMPOSITION_ROOTS) {
      expect(DOMAIN_RUNTIME_FILES).not.toContain(root);
    }
  });
});

describe("pure seam runtime import isolation", () => {
  it.each(PURE_SEAM_FILES)(
    "%s has zero runtime imports of env, prisma, next, or telegram",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );

      expect(forbidden).toEqual([]);
    },
  );
});

describe("lib/ai zero-env seam isolation", () => {
  it.each(AI_PURE_SEAM_FILES)(
    "%s has zero runtime imports of env, prisma, inngest, pinecone, openrouter, openai-compatible, or next",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        AI_FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );

      expect(forbidden).toEqual([]);
    },
  );

  it("keeps provider SDKs and env lazily imported inside lib/ai/index.ts", () => {
    const source = readFileSync(join(ROOT, "lib/ai/index.ts"), "utf8");
    const staticImportRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = staticImportRe.exec(source)) !== null) {
      const [, typeKeyword, clause, moduleSource] = match;
      if (typeKeyword) continue;
      if (clause && clause.trim().startsWith("type ")) continue;
      expect(
        AI_FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
        moduleSource,
      ).toBe(false);
    }

    for (const moduleSource of [
      "@/env.mjs",
      "@openrouter/ai-sdk-provider",
      "@ai-sdk/openai-compatible",
    ]) {
      expect(source, moduleSource).toContain(`import("${moduleSource}")`);
    }
    expect(source).toMatch(/(?:async\s+)?function\s+getNanoGpt\b/);
    expect(source).toMatch(/(?:async\s+)?function\s+getLanguageModel\b/);
  });
});

describe("lib/media zero-env seam isolation", () => {
  it.each(MEDIA_PURE_SEAM_FILES)(
    "%s has zero runtime imports of cloudinary, uploadthing, env, prisma, inngest, or next",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        MEDIA_FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );

      expect(forbidden).toEqual([]);
    },
  );
});

describe("repo-wide config/site domain-rule isolation", () => {
  it("imports no domain-rule symbols from @/config/site", () => {
    const files = SCAN_DIRS.flatMap((dir) =>
      walkFiles(resolve(ROOT, dir)),
    );

    expect(files.length).toBeGreaterThan(0);

    const violations: Array<{ file: string; symbols: string[] }> = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const domainImports = findConfigSiteImportedNames(source).filter((name) =>
        DOMAIN_RULE_SYMBOLS.has(name),
      );

      if (domainImports.length > 0) {
        violations.push({
          file: relative(ROOT, file).replace(/\\/g, "/"),
          symbols: [...new Set(domainImports)],
        });
      }
    }

    expect(violations).toEqual([]);
  });
});

describe("zero-env runtime imports in Vitest", () => {
  it("imports config/map, config/site, config/rules, and inngest/client directly without .env", async () => {
    const mapModule = await import("@/config/map");
    const siteModule = await import("@/config/site");
    const rulesModule = await import("@/config/rules");
    const inngestModule = await import("@/inngest/client");

    expect(mapModule.DEFAULT_MAP_STYLE_URL).toBe(
      "https://tiles.openfreemap.org/styles/liberty",
    );
    expect(Object.isFrozen(mapModule.OPENFREEMAP_STYLE_URLS)).toBe(true);
    expect(siteModule.siteConfig.name).toBe("MitiMara");
    expect("url" in siteModule.siteConfig).toBe(false);
    expect("ogImage" in siteModule.siteConfig).toBe(false);
    expect(Object.isFrozen(siteModule.siteConfig)).toBe(true);
    expect("ACTIVE_COUNTRIES" in siteModule).toBe(false);
    expect(siteModule.siteConfig.description).not.toMatch(
      /\b\d+\s+countries\b/i,
    );
    expect(rulesModule.CUTOFF_VERIFICATIONS).toBe(2);
    expect(inngestModule.inngest.id).toBe("MitiMara");
  }, 15_000);

  it("imports lib/geo/h3, lib/geo/boundary, and lib/geo/stats directly without .env", async () => {
    const h3Module = await import("@/lib/geo/h3");
    const boundaryModule = await import("@/lib/geo/boundary");
    const statsModule = await import("@/lib/geo/stats");

    expect(typeof statsModule.reconcileAllH3CellStats).toBe("function");
    expect(typeof statsModule.recomputeH3CellStats).toBe("function");
    expect(typeof statsModule.classifyTreeForH3Stats).toBe("function");
    expect(h3Module.RES_PRIVACY).toBe(9);
    expect(typeof h3Module.getDiscoveryCells).toBe("function");
    expect(typeof h3Module.indexTreeLocation).toBe("function");
    expect(typeof boundaryModule.isPointInGeoJsonBoundary).toBe("function");
    expect(typeof boundaryModule.isPointWithinBountyBoundary).toBe("function");
    expect(
      boundaryModule.bountyBoundaryGeoJsonSchema.safeParse({
        type: "Polygon",
        coordinates: [],
      }).success,
    ).toBe(false);
  }, 15_000);
});
