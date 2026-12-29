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
  "OPENROUTER_CHAT_MODEL",
  "OPENROUTER_RECOMMENDATION_MODEL",
  "OPENROUTER_VISION_MODEL",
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
  it("wires createAiChatPostHandler with maraAssistant, auth, BotID, and app URL", () => {
    const source = readSource("app/api/ai-chat/route.ts");

    expect(source).toMatch(
      /import\s*\{[^}]*\bcheckBotId\b[^}]*\}\s*from\s*["']botid\/server["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\benv\b[^}]*\}\s*from\s*["']@\/env\.mjs["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bmaraAssistant\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bcreateAiChatPostHandler\b[^}]*\}\s*from\s*["']@\/lib\/ai\/chat-route["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bextractBearerToken\b[^}]*\brequireCaller\b[^}]*\}\s*from\s*["']@\/lib\/auth["']/,
    );
    expect(source).toMatch(
      /export\s+const\s+POST\s*=\s*createAiChatPostHandler\s*\(/,
    );
    expect(source).toMatch(/appUrl:\s*env\.NEXT_PUBLIC_APP_URL/);
    expect(source).toMatch(/extractToken:\s*extractBearerToken/);
    expect(source).toMatch(/requireCaller\s*\(\s*token\s*\)/);
    expect(source).toContain("auth.result.status ?? 500");
    expect(source).toMatch(/checkBot:\s*\(\)\s*=>\s*checkBotId\s*\(\s*\)/);
    expect(source).toMatch(
      /maraAssistant\.respond\s*\(\s*req,\s*options\s*\)/,
    );
  });

  it("has no direct model, RAG, or Prisma imports", () => {
    const source = readSource("app/api/ai-chat/route.ts");
    const imports = importSources(source);

    expect(
      imports.filter((item) =>
        /^ai$|^@\/ai\/|^@\/lib\/prisma$/.test(item),
      ),
    ).toEqual([]);
    expect(source).not.toMatch(/streamText|ragModel|getContext/);
  });
});

describe("public Mara, BotID, and repo knowledge wiring", () => {
  it("wraps next.config with BotID and initializes client protection on POST /api/ai-chat", () => {
    const nextConfig = readSource("next.config.ts");
    expect(nextConfig).toMatch(
      /import\s*\{[^}]*\bwithBotId\b[^}]*\}\s*from\s*["']botid\/next\/config["']/,
    );
    expect(nextConfig).toMatch(/export\s+default\s+withBotId\s*\(\s*mdxNextConfig\s*\)/);

    const clientInstrumentation = readSource("instrumentation-client.ts");
    expect(clientInstrumentation).toMatch(
      /import\s*\{[^}]*\binitBotId\b[^}]*\}\s*from\s*["']botid\/client\/core["']/,
    );
    expect(clientInstrumentation).toMatch(/initBotId\s*\(\s*\{/);
    expect(clientInstrumentation).toMatch(/path:\s*["']\/api\/ai-chat["']/);
    expect(clientInstrumentation).toMatch(/method:\s*["']POST["']/);
  });

  it("wires the repo knowledge source into the production knowledge indexer", () => {
    const source = readSource("lib/ai/index.ts");

    expect(source).toMatch(
      /import\s*\{[^}]*\bloadRepoKnowledgeDocuments\b[^}]*\}\s*from\s*["']\.\/knowledge["']/,
    );
    expect(source).toMatch(
      /source:\s*\{\s*loadDocuments:\s*\(\)\s*=>\s*loadRepoKnowledgeDocuments\(\)/,
    );
    expect(source).toMatch(
      /async\s+respond\s*\(\s*request:\s*Request,\s*options\s*\)/,
    );
    expect(source).toMatch(/assistant\.respond\s*\(\s*request,\s*options\s*\)/);
  });

  it("suppresses reasoning tokens for both OpenRouter and NanoGPT Mara chat models", () => {
    const source = readSource("lib/ai/index.ts");
    const modelBlock = source.slice(
      source.indexOf("async function getLanguageModel"),
      source.indexOf("let maraAssistantPromise"),
    );
    const maraBlock = source.slice(
      source.indexOf("async function getMaraAssistant()"),
      source.indexOf("let treeRecommenderPromise"),
    );

    expect(modelBlock).toMatch(
      /openRouter\.chat\(\s*modelId\s*,\s*\{\s*reasoning:\s*\{\s*enabled:\s*false,\s*effort:\s*["']none["']\s*\}\s*,?\s*\}\s*\)/,
    );
    expect(modelBlock).toMatch(
      /role\s*===\s*["']chat["'][\s\S]*?getNanoGpt\(\s*\{\s*disableReasoning:\s*true\s*\}\s*\)/,
    );
    expect(source).toMatch(
      /transformRequestBody:\s*\(args\)\s*=>\s*\(\{\s*\.\.\.args,\s*reasoning_effort:\s*["']none["']\s*,?\s*\}\)/,
    );
    expect(maraBlock).toMatch(/getLanguageModel\(\s*["']chat["']\s*\)/);
  });
});

describe("tree recommendation action wiring", () => {
  const actionPath = "actions/tree/recommend-tree.ts";

  it("validates params with recommendTreeSchema, calls requireCaller, and delegates to treeRecommender.request", () => {
    const source = readSource(actionPath);

    expect(source).toMatch(
      /import\s*\{[^}]*\brecommendTreeSchema\b[^}]*\}\s*from\s*["']@\/lib\/validations\/tree["']/,
    );
    expect(source).toMatch(/recommendTreeSchema\.safeParse\s*\(\s*params\s*\)/);
    expect(source).toMatch(/requireCaller\s*\(\s*accessToken\s*\)/);
    expect(source).toMatch(/treeRecommender\.request\s*\(\s*\{/);
    expect(source).toMatch(
      /import\s*\{[^}]*\btreeRecommender\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).not.toMatch(
      /prisma\.user\.update|inngest\.send|@\/lib\/prisma|@\/inngest\/client/,
    );
  });

  it("revalidates /app strictly on success true and delegates the points/free-rec gate to the recommender", () => {
    const source = readSource(actionPath);

    expect(source).toMatch(
      /if\s*\(\s*result\.success\s*===\s*true\s*\)\s*\{\s*revalidatePath\(\s*["']\/app["']\s*\)\s*;?\s*\}/,
    );
    expect((source.match(/revalidatePath\(/g) ?? []).length).toBe(1);
    expect(source).not.toMatch(/TREE_RECOMMENDATION_COST/);
    expect(source).not.toMatch(/caller\.points\s*<\s*TREE_RECOMMENDATION_COST/);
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

  it("reads nested event.data.event.data in onFailure and never the top-level payload", () => {
    const source = readSource(functionPath);

    expect(source).toMatch(/onFailure\s*:/);
    expect(source).toMatch(
      /isRecord\(\s*event\.data\s*\)\s*&&\s*isRecord\(\s*event\.data\.event\s*\)\s*&&\s*isRecord\(\s*event\.data\.event\.data\s*\)/,
    );
    expect(source).toMatch(/readRequestId\(\s*eventData\s*\)/);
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

  it("configures retries and a 10m finish timeout on the requested worker", () => {
    const source = readSource(functionPath);

    expect(source).toMatch(/retries:\s*2\b/);
    expect(source).toMatch(/timeouts:\s*\{\s*finish:\s*["']10m["']\s*\}/);
  });

  it("wires the stale recommendation sweeper cron and registers it in app/api/inngest/route.ts", () => {
    const sweeperPath = "inngest/functions/tree-recommendations/expire-stale.ts";
    expect(existsSync(join(projectRoot, sweeperPath))).toBe(true);
    const source = readSource(sweeperPath);

    expect(source).toMatch(/export\s+const\s+expireStaleTreeRecommendations\b/);
    expect(source).toMatch(/id:\s*["']tree-recommendations\/stale\.expire["']/);
    expect(source).toMatch(
      /triggers:\s*\[\s*\{\s*cron:\s*["']\*\/15 \* \* \* \*["']\s*\}\s*\]/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\bcreateInngestAiStepPort\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(
      /import\s*\{[^}]*\btreeRecommendationWorkers\b[^}]*\}\s*from\s*["']@\/lib\/ai["']/,
    );
    expect(source).toMatch(/treeRecommendationWorkers\.expireStalePending\s*\(/);
    expect(source).toMatch(
      /createInngestAiStepPort\(\s*step\s+as\s+unknown\s+as\s+Parameters<typeof\s+createInngestAiStepPort>\[0\]\s*,?\s*\)/,
    );

    const routeSource = readSource("app/api/inngest/route.ts");
    expect(routeSource).toMatch(
      /import\s*\{[^}]*\bexpireStaleTreeRecommendations\b[^}]*\}\s*from\s*["']@\/inngest\/functions\/tree-recommendations\/expire-stale["']/,
    );
    expect(routeSource).toMatch(
      /functions:\s*\[[\s\S]*?\bexpireStaleTreeRecommendations\b[\s\S]*?\]/,
    );
  });

  it("gives fail and expireStalePending a Prisma-only recovery getter without env or LLM keys", () => {
    const source = readSource("lib/ai/index.ts");
    const recoveryStart = source.indexOf(
      "async function getTreeRecommendationRecovery",
    );
    const recoveryEnd = source.indexOf(
      "let treeVisionScreenerPromise",
      recoveryStart,
    );
    expect(recoveryStart).toBeGreaterThan(-1);
    expect(recoveryEnd).toBeGreaterThan(recoveryStart);
    const recoveryBlock = source.slice(recoveryStart, recoveryEnd);

    expect(recoveryBlock).toMatch(/import\(\s*["']@\/lib\/prisma["']\s*\)/);
    expect(recoveryBlock).toMatch(/createTreeRecommendationRecovery\s*\(/);
    expect(recoveryBlock).toMatch(/TREE_RECOMMENDATION_COST/);
    expect(recoveryBlock).not.toMatch(
      /getEnv|getLanguageModel|UNSPLASH|OPENROUTER_API_KEY|NANOGPT_API_KEY|getOpenRouter|getNanoGpt/,
    );

    const facadeStart = source.indexOf(
      "export const treeRecommendationWorkers",
    );
    const facadeEnd = source.indexOf(
      "export const treeVisionScreener",
      facadeStart,
    );
    expect(facadeStart).toBeGreaterThan(-1);
    expect(facadeEnd).toBeGreaterThan(facadeStart);
    const facade = source.slice(facadeStart, facadeEnd);

    expect(facade).toMatch(
      /async\s+fail\s*\([\s\S]*?getTreeRecommendationRecovery\s*\(\s*\)/,
    );
    expect(facade).toMatch(
      /async\s+expireStalePending\s*\([\s\S]*?getTreeRecommendationRecovery\s*\(\s*\)/,
    );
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

  it("env.mjs registers all optional AI variables in both server and runtimeEnv and makes provider keys optional", () => {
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

    expect(serverBlock).toMatch(/AI_PROVIDER:\s*z\.string\(\)\.optional\(\)/);
    expect(serverBlock).toMatch(
      /NANOGPT_API_KEY:\s*z\.string\(\)\.optional\(\)/,
    );
    expect(serverBlock).toMatch(
      /NANOGPT_BASE_URL:\s*z\.string\(\)\.optional\(\)/,
    );
    expect(serverBlock).toMatch(
      /OPENROUTER_API_KEY:\s*z\.string\(\)\.optional\(\)/,
    );
    expect(serverBlock).not.toMatch(
      /OPENROUTER_API_KEY:\s*z\.string\(\)\.min\(1\)/,
    );
  });

  it("lib/ai/index.ts routes models through resolveAiConfig and getLanguageModel with no process.env bridge", () => {
    const source = readSource("lib/ai/index.ts");

    expect(source).not.toMatch(/process\.env/);
    expect(source).toContain("resolveAiConfig");
    expect(source).toMatch(
      /(?:async\s+)?function\s+getLanguageModel\s*\(\s*role:\s*AiTaskRole\s*\)/,
    );
    expect(source).toMatch(/resolveAiConfig\(\s*env\s*\)/);
    expect(source).toMatch(/getLanguageModel\(\s*["']chat["']\s*\)/);
    expect(source).toMatch(/getLanguageModel\(\s*["']recommendation["']\s*\)/);
    expect(source).toMatch(/getLanguageModel\(\s*["']vision["']\s*\)/);
    expect(source).toMatch(
      /OPENROUTER_API_KEY is required when AI_PROVIDER=openrouter/,
    );
    expect(source).toMatch(
      /NANOGPT_API_KEY is required when AI_PROVIDER=nanogpt/,
    );
    expect(source).toMatch(
      /env\.NANOGPT_API_KEY\?\.\s*trim\(\)/,
    );
    expect(source).toMatch(
      /env\.OPENROUTER_API_KEY\?\.\s*trim\(\)/,
    );
    expect(source).toMatch(
      /env\.PINECONE_NAMESPACE\?\.\s*trim\(\)\s*\|\|\s*DEFAULT_PINECONE_NAMESPACE/,
    );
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

  it("supports repo default, --dry-run, --site=<url>, positional URL, JSON report, and non-zero exit codes", () => {
    const source = readSource("scripts/reindex-ai.ts");

    expect(source).toContain("--dry-run");
    expect(source).toMatch(/--site=/);
    expect(source).toContain("https?:");
    expect(source).toMatch(
      /let\s+mode:\s*["']repo["']\s*\|\s*["']sitemap["']\s*=\s*["']repo["']/,
    );
    expect(source).toMatch(/mode\s*=\s*["']sitemap["']/);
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
