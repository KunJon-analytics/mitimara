import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();

function readSource(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), "utf8");
}

function importSources(source: string): string[] {
  const sources: string[] = [];
  const importRe =
    /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(source)) !== null) {
    sources.push(match[1]);
  }
  return sources;
}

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

function listAiSeamFiles(relativeDir = "lib/ai"): string[] {
  const entries = readdirSync(join(projectRoot, relativeDir), {
    withFileTypes: true,
  });
  const files: string[] = [];
  for (const entry of entries) {
    const relativePath = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (relativePath === "lib/ai/__tests__") continue;
      files.push(...listAiSeamFiles(relativePath));
    } else if (
      entry.isFile() &&
      entry.name.endsWith(".ts") &&
      relativePath !== "lib/ai/index.ts"
    ) {
      files.push(relativePath);
    }
  }
  return files.sort();
}

function aiSeamModuleName(file: string): string {
  const relativePath = file.slice("lib/ai/".length);
  const firstSegment = relativePath.split("/")[0] ?? relativePath;
  return firstSegment.endsWith(".ts")
    ? firstSegment.slice(0, -3)
    : firstSegment;
}

const ZERO_ENV_AI_FILES = listAiSeamFiles();
const ZERO_ENV_AI_MODULES = [
  ...new Set(ZERO_ENV_AI_FILES.map(aiSeamModuleName)),
].sort();
const ZERO_ENV_AI_TEST_CASES = ZERO_ENV_AI_MODULES.map(
  (moduleName) =>
    [
      `lib/ai/${moduleName}.ts`,
      ZERO_ENV_AI_FILES.filter((file) => aiSeamModuleName(file) === moduleName),
    ] as const,
);

const FORBIDDEN_AI_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
  /^@\/env\.mjs$/,
  /^@\/lib\/prisma$/,
  /^@\/inngest\/client$/,
  /^inngest(?:\/|$)/,
  /^@pinecone-database\/pinecone(?:\/|$)/,
  /^@openrouter\/ai-sdk-provider(?:\/|$)/,
  /^next(?:\/|$)/,
  /^\.\/index$/,
];

const OPTIONAL_AI_ENV_VARS = [
  "OPENROUTER_CHAT_MODEL",
  "OPENROUTER_RECOMMENDATION_MODEL",
  "PINECONE_NAMESPACE",
] as const;

const REMOVED_ENV_VARS = [
  "OPENAI_API_KEY",
  "LANGSMITH_TRACING",
  "LANGSMITH_ENDPOINT",
  "LANGSMITH_API_KEY",
  "LANGSMITH_PROJECT",
  "UNSPLASH_SECRET_KEY",
] as const;

describe("AI chat route wiring", () => {
  it("delegates through withCaller to maraAssistant.respond(req)", () => {
    const source = readSource("app/api/ai-chat/route.ts");

    expect(source).toMatch(
      /import\s*\{[^}]*\bmaraAssistant\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bwithCaller\b[^}]*\}\s*from\s*["']@\/lib\/auth["']/,
    );
    expect(source).toMatch(/export\s+const\s+POST\s*=\s*withCaller\s*\(/);
    expect(source).toMatch(/maraAssistant\.respond\s*\(\s*req\s*\)/);
    expect(source.indexOf("withCaller")).toBeLessThan(
      source.indexOf("maraAssistant.respond"),
    );
  });

  it("has no direct model, RAG, Prisma, or env imports", () => {
    const source = readSource("app/api/ai-chat/route.ts");
    const imports = importSources(source);

    expect(
      imports.filter((item) =>
        /^ai$|^@\/ai\/|^@\/lib\/prisma$|^@\/env\.mjs$/.test(item),
      ),
    ).toEqual([]);
    expect(source).not.toMatch(/streamText|ragModel|getContext/);
  });
});

describe("tree recommendation action wiring", () => {
  const actionPath = "actions/tree/recommend-tree.ts";

  it("validates params with createTreeSchema, calls requireCaller, and delegates to treeRecommender.request", () => {
    const source = readSource(actionPath);

    expect(source).toMatch(
      /import\s*\{[^}]*\bcreateTreeSchema\b[^}]*\}\s*from\s*["']@\/lib\/validations\/tree["']/,
    );
    expect(source).toMatch(/createTreeSchema\.safeParse\s*\(\s*params\s*\)/);
    expect(source).toMatch(/requireCaller\s*\(\s*accessToken\s*\)/);
    expect(source).toMatch(/treeRecommender\.request\s*\(\s*\{/);
    expect(source).toMatch(
      /import\s*\{[^}]*\btreeRecommender\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).not.toMatch(
      /prisma\.user\.update|inngest\.send|@\/lib\/prisma|@\/inngest\/client/,
    );
  });

  it("revalidates /app strictly on success true and preserves Insufficient points behavior", () => {
    const source = readSource(actionPath);

    expect(source).toMatch(
      /if\s*\(\s*result\.success\s*===\s*true\s*\)\s*\{\s*revalidatePath\(\s*["']\/app["']\s*\)\s*;?\s*\}/,
    );
    expect((source.match(/revalidatePath\(/g) ?? []).length).toBe(1);
    expect(source).toMatch(
      /if\s*\(\s*caller\.points\s*<\s*TREE_RECOMMENDATION_COST\s*\)\s*\{\s*return\s*\{\s*success:\s*false\s*,\s*error:\s*["']Insufficient points["']\s*\}\s*;?\s*\}/,
    );
  });

  it("wraps treeRecommender.request in a try/catch returning a generic failure message", () => {
    const source = readSource(actionPath);

    const tryIndex = source.indexOf("try {");
    const requestIndex = source.indexOf("treeRecommender.request");
    const catchIndex = source.indexOf("} catch");
    expect(tryIndex).toBeGreaterThan(-1);
    expect(requestIndex).toBeGreaterThan(tryIndex);
    expect(catchIndex).toBeGreaterThan(requestIndex);
    expect(source).toMatch(/console\.error\(/);
    expect(source).toContain("Failed to request tree recommendation");
  });
});

describe("tree recommendation Inngest wiring", () => {
  const functionPath = "inngest/functions/tree-recommendations/requested.ts";

  it("keeps id and trigger and delegates process and fail paths to treeRecommendationWorkers", () => {
    const source = readSource(functionPath);

    expect(source).toMatch(/export\s+const\s+treeRecommendationRequested\b/);
    expect(source).toMatch(/id:\s*["']process-tree-recommendation["']/);
    expect(source).toMatch(
      /triggers:\s*\[\s*\{\s*event:\s*["']tree\.recommendation\.requested["']\s*\}\s*\]/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\btreeRecommendationWorkers\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bcreateInngestAiStepPort\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(/treeRecommendationWorkers\.process\s*\(/);
    expect(source).toMatch(/treeRecommendationWorkers\.fail\s*\(/);
    expect(source).toMatch(
      /createInngestAiStepPort\(\s*step\s+as\s+unknown\s+as\s+Parameters<typeof\s+createInngestAiStepPort>\[0\]\s*,?\s*\)/,
    );
  });

  it("reads nested event.data.event.data.requestId in onFailure and never the top-level payload", () => {
    const source = readSource(functionPath);

    expect(source).toMatch(/onFailure\s*:/);
    expect(source).toMatch(/event\s*\.data\s*\.event\s*\.data\s*\.requestId/);
    expect(source).not.toMatch(/(?<![.\w])event\s*\.data\s*\.requestId\b/);
    expect(source).toMatch(/treeRecommendationWorkers\.fail\s*\(\s*requestId\b/);
  });

  it("guards requestId as a non-empty string in both onFailure and the main handler", () => {
    const source = readSource(functionPath);

    expect(source).toMatch(/function\s+readRequestId\s*\(/);
    expect(source).toMatch(/typeof\s+requestId\s*!==\s*["']string["']/);
    expect(source).toMatch(/requestId\s*\.\s*trim\(\)\s*\.\s*length\s*===\s*0/);
    expect(source).not.toMatch(/as\s+string/);
    expect(source).not.toMatch(
      /event\s*\.data\s+as\s+TreeRecommendationRequestedEventData/,
    );
    expect(source).toMatch(
      /isRecord\(\s*event\.data\s*\)\s*&&\s*isRecord\(\s*event\.data\.event\s*\)\s*&&\s*isRecord\(\s*event\.data\.event\.data\s*\)/,
    );
    expect(source).not.toMatch(/latitude\s*:\s*number/);
    expect(source).not.toMatch(/longitude\s*:\s*number/);
    expect(source).toMatch(
      /onFailure\s*:[\s\S]*?readRequestId\([\s\S]*?if\s*\(\s*requestId\s*===\s*null\s*\)\s*\{[\s\S]*?console\.warn\([\s\S]*?return\s*;[\s\S]*?treeRecommendationWorkers\.fail\s*\(/,
    );
    expect(source).toMatch(
      /readRequestId\(\s*event\.data\s*\)[\s\S]*?if\s*\(\s*requestId\s*===\s*null\s*\)\s*\{[\s\S]*?console\.warn\([\s\S]*?outcome\s*:\s*["']skipped["'](?:\s+as\s+const)?\s*,[\s\S]*?reason\s*:\s*["']invalid_request_id["'](?:\s+as\s+const)?[\s\S]*?treeRecommendationWorkers\.process\s*\(/,
    );
  });

  it("has no direct Prisma, model, or legacy AI util imports", () => {
    const source = readSource(functionPath);
    const imports = importSources(source);

    expect(
      imports.filter((item) =>
        /^@\/lib\/prisma$|^@\/ai\/|^@\/inngest\/utils\/recommend-tree$|^ai$/.test(
          item,
        ),
      ),
    ).toEqual([]);
    expect(source).not.toMatch(/prisma\.|generateObject|recAgentModel/);
  });
});

describe("lib/ai zero-env seam source guard", () => {
  it("lists all eight non-index lib/ai modules", () => {
    expect(ZERO_ENV_AI_MODULES).toHaveLength(8);
    expect(ZERO_ENV_AI_FILES).toContain("lib/ai/adapters/index.ts");
    expect(ZERO_ENV_AI_FILES).toContain("lib/ai/testing/index.ts");
    expect(ZERO_ENV_AI_FILES).not.toContain("lib/ai/index.ts");
  });

  it.each(ZERO_ENV_AI_TEST_CASES)(
    "%s has zero forbidden runtime imports",
    (_label, files) => {
      for (const file of files) {
        const source = readSource(file);
        const imports = collectRuntimeImports(source);
        const forbidden = imports.filter((moduleSource) =>
          FORBIDDEN_AI_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
            pattern.test(moduleSource),
          ),
        );

        expect(forbidden, file).toEqual([]);
      }
    },
  );
});

describe("AI env override configuration", () => {
  it.each(["env.mjs", ".env.example"])(
    "%s declares optional AI override variables and drops the six unused variables",
    (file) => {
      const source = readSource(file);

      for (const name of OPTIONAL_AI_ENV_VARS) {
        expect(source, name).toContain(name);
      }
      for (const name of REMOVED_ENV_VARS) {
        expect(source, name).not.toContain(name);
      }
    },
  );

  it("env.mjs registers all three optional overrides in both server and runtimeEnv", () => {
    const source = readSource("env.mjs");
    const serverBlock = source.slice(
      source.indexOf("server:"),
      source.indexOf("client:"),
    );
    const runtimeEnvBlock = source.slice(source.indexOf("runtimeEnv:"));

    for (const name of OPTIONAL_AI_ENV_VARS) {
      expect(serverBlock, `server.${name}`).toContain(name);
      expect(runtimeEnvBlock, `runtimeEnv.${name}`).toContain(name);
    }
  });

  it("lib/ai/index.ts reads the three overrides from env with no process.env bridge", () => {
    const source = readSource("lib/ai/index.ts");

    expect(source).toMatch(
      /env\.OPENROUTER_CHAT_MODEL\?\.\s*trim\(\)\s*\|\|\s*DEFAULT_CHAT_MODEL/,
    );
    expect(source).toMatch(
      /env\.OPENROUTER_RECOMMENDATION_MODEL\?\.\s*trim\(\)\s*\|\|\s*DEFAULT_RECOMMENDATION_MODEL/,
    );
    expect(source).toMatch(
      /env\.PINECONE_NAMESPACE\?\.\s*trim\(\)\s*\|\|\s*DEFAULT_PINECONE_NAMESPACE/,
    );
    expect(source).not.toMatch(/process\.env/);
  });
});

describe("dead LangChain stack retirement", () => {
  const DEAD_PATHS = [
    "app/api/chat",
    "ai",
    "inngest/utils/recommend-tree.ts",
  ] as const;

  it.each(DEAD_PATHS)("%s no longer exists", (relativePath) => {
    expect(existsSync(join(projectRoot, relativePath)), relativePath).toBe(false);
  });

  const REMOVED_PACKAGES = [
    "@ai-sdk/langchain",
    "@langchain/community",
    "@langchain/core",
    "@langchain/langgraph",
    "@langchain/openai",
    "@langchain/pinecone",
    "@langchain/textsplitters",
    "langchain",
    "cheerio",
    "html-to-text",
  ] as const;

  it("none of the 10 removed packages remain in package.json", () => {
    const pkg = JSON.parse(readSource("package.json")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const declared = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {}),
    ]);

    const remaining = REMOVED_PACKAGES.filter((name) => declared.has(name));
    expect(remaining).toEqual([]);
  });
});

describe("CLI re-indexer script wiring", () => {
  it("imports only @/lib/ai", () => {
    const source = readSource("scripts/reindex-ai.ts");
    const imports = importSources(source);

    expect(imports).toEqual(["@/lib/ai"]);
    expect(source).toMatch(
      /import\s*\{[^}]*\bknowledgeIndexer\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
  });

  it("supports --dry-run, --site=<url>, positional URL, default site, JSON report, and non-zero exit codes", () => {
    const source = readSource("scripts/reindex-ai.ts");

    expect(source).toContain("--dry-run");
    expect(source).toMatch(/--site=/);
    expect(source).toMatch(/https?:\/\//);
    expect(source).toContain("https://mitimara.com/sitemap.xml");
    expect(source).toMatch(/knowledgeIndexer\.reindex\s*\(/);
    expect(source).toMatch(/dryRun/);
    expect(source).toMatch(/JSON\.stringify\(\s*report/);
    expect(source).toMatch(/outcome\s*===\s*["']no_chunks["']/);
    expect(source).toMatch(/catch\s*\(/);
    expect(source).toMatch(/process\.exitCode\s*=\s*1/);
  });

  it("fails before reindexing on blank --site= and logs unexpected outer errors", () => {
    const source = readSource("scripts/reindex-ai.ts");

    expect(source).toMatch(/console\.error\([^)]*--site=[^)]*\)/);
    expect(source).toMatch(
      /if\s*\(\s*options\s*===\s*null\s*\)\s*\{\s*return\s+1\s*;?\s*\}/,
    );
    expect(source.indexOf("options === null")).toBeLessThan(
      source.indexOf("knowledgeIndexer.reindex"),
    );
    expect(source).toMatch(
      /\.catch\(\s*\(\s*error\s*\)\s*=>\s*\{[\s\S]*?console\.error\([^)]*error[^)]*\)[\s\S]*?process\.exitCode\s*=\s*1/,
    );
  });
});
