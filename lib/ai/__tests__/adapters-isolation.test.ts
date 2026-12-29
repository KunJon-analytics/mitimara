import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("zero-env isolation for lib/ai seam", () => {
  const ROOT = process.cwd();
  const FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
    /^@\/env\.mjs$/,
    /^@\/lib\/prisma$/,
    /^@\/inngest\/client$/,
    /^inngest(?:\/|$)/,
    /^@pinecone-database\/pinecone(?:\/|$)/,
    /^@openrouter\/ai-sdk-provider(?:\/|$)/,
    /^@ai-sdk\/openai-compatible(?:\/|$)/,
    /^next(?:\/|$)/,
    /^\.\/index$/,
  ];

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

  function collectStaticRuntimeImports(source: string): string[] {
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
    return imports;
  }

  it("dynamically imports all eight env-free AI modules without .env", async () => {
    const modules = await Promise.all([
      import("@/lib/ai/types"),
      import("@/lib/ai/rules"),
      import("@/lib/ai/mara"),
      import("@/lib/ai/recommender"),
      import("@/lib/ai/workers"),
      import("@/lib/ai/reindex"),
      import("@/lib/ai/adapters"),
      import("@/lib/ai/testing"),
    ]);

    expect(modules).toHaveLength(8);
    const adapters = modules[6] as Record<string, unknown>;
    for (const name of [
      "createPineconeRetriever",
      "createPineconePassageEmbedder",
      "createPineconeKnowledgeWriter",
      "createClimateZoneResolver",
      "createUnsplashSpeciesImageFinder",
      "createSiteFetcher",
      "createPrismaTreeRecommendationStore",
      "createInngestTreeRecommendationEvents",
      "createInngestAiStepPort",
    ]) {
      expect(typeof adapters[name], name).toBe("function");
    }
  });

  it("keeps the composition root immutable-imported lazily with per-facet getters", () => {
    const source = readFileSync(join(ROOT, "lib/ai/index.ts"), "utf8");
    const staticImports = collectStaticRuntimeImports(source);
    const forbiddenStatic = staticImports.filter((moduleSource) =>
      FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
        pattern.test(moduleSource),
      ),
    );
    expect(forbiddenStatic).toEqual([]);

    for (const getter of [
      "getOpenRouter",
      "getNanoGpt",
      "getLanguageModel",
      "getPinecone",
      "getPineconeNamespace",
      "getMaraAssistant",
      "getTreeRecommender",
      "getTreeRecommendationWorkers",
      "getTreeRecommendationRecovery",
      "getKnowledgeIndexer",
    ]) {
      expect(source, getter).toMatch(
        new RegExp(`(?:async\\s+)?function\\s+${getter}\\b`),
      );
    }

    for (const moduleSource of [
      "@/env.mjs",
      "@/lib/prisma",
      "@/inngest/client",
      "@pinecone-database/pinecone",
      "@openrouter/ai-sdk-provider",
      "@ai-sdk/openai-compatible",
    ]) {
      expect(source, moduleSource).toContain(`import("${moduleSource}")`);
    }
  });
});
