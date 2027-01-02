import { existsSync, readFileSync } from "node:fs";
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

const OPTIONAL_AI_ENV_VARS = [
  "AI_PROVIDER",
  "NANOGPT_API_KEY",
  "NANOGPT_BASE_URL",
  "AI_CHAT_MODEL",
  "AI_RECOMMENDATION_MODEL",
  "AI_VISION_MODEL",
  "AI_VISION_FALLBACK_MODEL",
  "OPENROUTER_CHAT_MODEL",
  "OPENROUTER_RECOMMENDATION_MODEL",
  "OPENROUTER_VISION_MODEL",
  "OPENROUTER_VISION_FALLBACK_MODEL",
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
  it("delegates to lib/ai without direct model or Prisma imports", () => {
    const source = readSource("app/api/ai-chat/route.ts");
    const imports = importSources(source);

    expect(source).toMatch(/from\s+["']@\/lib\/ai["']/);
    expect(source).toContain("createAiChatPostHandler");
    expect(source).toContain("export const POST");
    expect(
      imports.filter((item) =>
        /^ai$|^@\/ai\/|^@\/lib\/prisma$/.test(item),
      ),
    ).toEqual([]);
  });
});

describe("public Mara, BotID, and repo knowledge wiring", () => {
  it("wraps next.config with BotID and initializes client protection on POST /api/ai-chat", () => {
    const nextConfig = readSource("next.config.ts");
    expect(nextConfig).toMatch(/withBotId\s*\(/);
    expect(nextConfig).toContain("botid/next/config");

    const clientInstrumentation = readSource("instrumentation-client.ts");
    expect(clientInstrumentation).toContain("initBotId");
    expect(clientInstrumentation).toContain('path: "/api/ai-chat"');
    expect(clientInstrumentation).toContain('method: "POST"');
  });
});

describe("tree recommendation wiring boundaries", () => {
  it("keeps the action and Inngest worker free of direct Prisma or model imports", () => {
    const actionSource = readSource("actions/tree/recommend-tree.ts");
    const actionImports = importSources(actionSource);
    expect(
      actionImports.filter((item) =>
        /^@\/lib\/prisma$|^@\/inngest\/client$|^ai$|^@ai\//.test(item),
      ),
    ).toEqual([]);
    expect(actionSource).not.toMatch(/\bprisma\.|\binngest\./);

    const functionPath = "inngest/functions/tree-recommendations/requested.ts";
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

  it("registers the stale recommendation sweeper route", () => {
    const sweeperPath =
      "inngest/functions/tree-recommendations/expire-stale.ts";
    expect(existsSync(join(projectRoot, sweeperPath))).toBe(true);
    const routeSource = readSource("app/api/inngest/route.ts");
    expect(routeSource).toContain("expireStaleTreeRecommendations");
  });
});

describe("AI env override configuration", () => {
  it.each(["env.mjs", ".env.example"])(
    "%s declares optional AI provider/override variables and drops the six unused variables",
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
    expect(source).toContain("knowledgeIndexer");
  });
});

describe("AI vision retry queue wiring", () => {
  it("registers the retry cron and uses attempt-scoped screening idempotency", () => {
    const retryFunction = readSource(
      "inngest/functions/trees/retry-ai-screening.ts",
    );
    expect(retryFunction).toContain('cron: "5 * * * *"');
    expect(retryFunction).toContain("treeWorkers.retryAiScreening(");

    const routeSource = readSource("app/api/inngest/route.ts");
    expect(routeSource).toContain("retryAiScreening");
    expect(routeSource).toContain(
      "inngest/functions/trees/retry-ai-screening",
    );

    const screenSource = readSource(
      "inngest/functions/trees/screen-milestone.ts",
    );
    const idempotencyMatch = /idempotency:\s*'([^']+)'/.exec(screenSource);
    expect(idempotencyMatch).not.toBeNull();
    const expression = idempotencyMatch?.[1] ?? "";
    expect(expression).toBe(
      'event.data.milestoneId + ":" + (has(event.data.mediaId) && event.data.mediaId != null ? event.data.mediaId : "none") + ":" + (has(event.data.attempt) && event.data.attempt != null ? string(event.data.attempt) : "0") + (has(event.data.recoveryKey) && event.data.recoveryKey != null ? ":" + event.data.recoveryKey : "")',
    );
    expect(expression).not.toContain("??");
    expect(expression).toContain("has(event.data.mediaId)");
    expect(expression).toContain('event.data.mediaId != null ? event.data.mediaId : "none"');
    expect(expression).toContain("has(event.data.attempt)");
    expect(expression).toContain("string(event.data.attempt)");
    expect(expression).toContain("has(event.data.recoveryKey)");
  });
});
