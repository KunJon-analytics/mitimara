# AI Assistant & Tree Recommender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate **Mara Assistant**, **Tree Recommendation** request/worker orchestration, and native Pinecone site re-indexing behind one deep, env-free testable `lib/ai/` seam—fixing dropped chat history, non-transactional point debits, swallowed Inngest retries, missing refunds, exposed errors/secrets, and retired OpenRouter `:free` defaults—while removing the dead LangChain stack and 10 unused packages.

**Architecture:** 9-file layout under `lib/ai/` (`types.ts`, `rules.ts`, `mara.ts`, `recommender.ts`, `workers.ts`, `reindex.ts`, `adapters.ts`, `index.ts`, `testing.ts`) exposing 4 narrow caller-facing facets (`maraAssistant`, `treeRecommender`, `treeRecommendationWorkers`, `knowledgeIndexer`). AI SDK v7's `LanguageModel` sits directly at the internal seam so Vitest exercises real `streamText`, `convertToModelMessages`, `toUIMessageStream`, and `generateText` + `Output.object` via `MockLanguageModelV4` from `ai/test`. Only `lib/ai/index.ts` lazily imports `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `@pinecone-database/pinecone`, and `@openrouter/ai-sdk-provider`.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, AI SDK 7 (`ai@^7.1.7`, `ai/test`), `@openrouter/ai-sdk-provider@^3.1.0`, `@pinecone-database/pinecone@^5.1.2`, Prisma 7, Inngest 4 (`4.28.0`), Zod 4, Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-21-ai-assistant-and-tree-recommender-design.md](../specs/2026-12-21-ai-assistant-and-tree-recommender-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Branch:** Work on `refactor/ai-assistant-and-tree-recommender` off `develop`; never commit directly to `main`.
- **Zero Prisma migrations & zero `.env*` access:** Do NOT modify `prisma/schema.prisma` or read/modify `.env`, `.env.prod`, or `.env.prod.mainnet` (only `env.mjs` and `.env.example` may be updated).
- **Package manager:** `pnpm` only; approved removal list is strictly `@ai-sdk/langchain`, `@langchain/community`, `@langchain/core`, `@langchain/langgraph`, `@langchain/openai`, `@langchain/pinecone`, `@langchain/textsplitters`, `langchain`, `cheerio`, and `html-to-text` (plus replacing `"ai"` script with `"ai:reindex"` in `package.json`). No new dependencies.
- **Zero-env seam:** `lib/ai/types.ts`, `lib/ai/rules.ts`, `lib/ai/mara.ts`, `lib/ai/recommender.ts`, `lib/ai/workers.ts`, `lib/ai/reindex.ts`, `lib/ai/adapters.ts`, and `lib/ai/testing.ts` MUST have ZERO runtime imports of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `inngest`, `@pinecone-database/pinecone`, `@openrouter/ai-sdk-provider`, or `next/*`. Only `lib/ai/index.ts` constructs concrete clients lazily (with per-facet caching so `knowledgeIndexer` never initializes Prisma or OpenRouter).
- **Live-verified OpenRouter defaults:** `DEFAULT_CHAT_MODEL = "nvidia/nemotron-3.5-super-vl:free"`, `DEFAULT_RECOMMENDATION_MODEL = "z-ai/glm-5.3:free"`, `DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet"`, with optional env overrides `OPENROUTER_CHAT_MODEL`, `OPENROUTER_RECOMMENDATION_MODEL`, and `PINECONE_NAMESPACE`.
- **Windows PowerShell 5.1:** Use `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **Routing policy:** Follow [AGENTS.md](../../../AGENTS.md): `opencode-go/deepseek-v4.1-flash` (`high`) for implementation; `opencode-go/glm-5.3` (`high`) for per-task reviews; `opencode-go/glm-5.3-flash` (`low`) for targeted re-reviews; never use `glm-5.4`. Mandatory final whole-branch review on Antigravity (`claude-sonnet-5-5#high` or `gemini-helium#xhigh` for high-complexity money/AI merges).
- **Verification before claiming done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` (routes, `env.mjs`, and `package.json` change).

## Review Focus

1. **Multi-turn `useChat` wire compatibility & prompt-injection/DoS guards:** Extra `DefaultChatTransport` keys (`id`, `trigger`, `messageId`) stripped cleanly; prior assistant turns containing non-text parts (e.g. `step-start` emitted by AI SDK v7 `toUIMessageStream`) preserved without failing validation; `role: "system"` rejected with `400`; streaming `64 KiB` body cap enforced even without `Content-Length`; Pinecone outage returns `503` without invoking LLM; zero `User`/`Pi Identity` PII in prompts (`lib/ai/__tests__/rules.test.ts`, `mara.test.ts`).
2. **Exactly-once Ecosystem Points accounting across races:** Single-transaction conditional debit (`points >= cost`) + `PENDING` insert; `P2025` maps to `"Insufficient points"` with zero rows and zero events; dispatch failure compensates via `failAndRefund`; concurrent/repeated `onFailure` and `complete` both guard on `updateMany({ where: { requestId, status: "PENDING" } })` with `count === 1` inside `$transaction` so double-refund or resurrecting a terminal row is impossible (`lib/ai/__tests__/recommender-and-workers.test.ts`, `adapters.test.ts`).
3. **Inngest v4 retry, `onFailure` payload, and replay-safe step IDs:** Transient climate/DB/LLM generation failures propagate (never swallowed) for Inngest retries; `onFailure` reads nested `event.data.event.data.requestId` (not `event.data.requestId`) and runs under `ai.recommend:fail-refund`; fresh `ai.recommend:*` step IDs prevent replay-shape collisions with legacy in-flight runs; best-effort Unsplash image lookup runs *before* the single `COMPLETED` write and never fails the job (`lib/ai/__tests__/recommender-and-workers.test.ts`, `wiring.test.ts`).
4. **External HTTP hygiene & Pinecone safety:** Unsplash sends `Authorization: Client-ID` header (never query param) and validates `https:` URLs; Climate uses timeout + `redirect: "error"` + pure latitude fallback; Re-indexer aborts with `no_chunks` before touching Pinecone, supports `--dry-run`, and embeds all passages in batches of 90 (`truncate: "END"`) *before* calling `deleteAll()` (`lib/ai/__tests__/adapters.test.ts`, `reindex.test.ts`).
5. **Zero-env seam isolation, live model defaults, & complete LangChain/unused-env retirement:** All 8 non-index `lib/ai/*.ts` files import cleanly in Vitest without `.env`; `lib/ai/types.ts` and `lib/ai/rules.ts` added to `config/__tests__/env-isolation.test.ts`; `lib/ai/index.ts` lazy per-facet caches keep `knowledgeIndexer` free of Prisma/OpenRouter construction; live defaults (`nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`) and optional env overrides wired; regression tests (`admin-and-action-regression.test.ts`, `action-atomic-debit.test.ts`) migrated; all 10 approved packages, 6 unused env vars, and dead LangChain/chat/recommender files cleanly deleted (`lib/ai/__tests__/adapters.test.ts`, `wiring.test.ts`, `config/__tests__/env-isolation.test.ts`).

---

### Task 1: Env-Free Types & Pure AI Rules (`lib/ai/types.ts`, `lib/ai/rules.ts`)

**Files:**
- Create: `lib/ai/types.ts`
- Create: `lib/ai/rules.ts`
- Test: `lib/ai/__tests__/rules.test.ts`
- Modify: `config/__tests__/env-isolation.test.ts`

**Interfaces:**
- Consumes: `import type { LanguageModel, UIMessage } from "ai"` (type-only) and `zod` (in `rules.ts` only; zero runtime deps in `types.ts`).
- Produces (`lib/ai/types.ts`): `AiPortName`, `AiPortErrorReason`, `AiPortError`, `AiStepPort`, `VectorMatch`, `KnowledgeRecord`, `KnowledgeRetriever`, `PassageEmbedder`, `KnowledgeWriter`, `MaraAssistant`, `MaraPolicy`, `MaraFailureCode`, `MaraParseResult`, `MaraDeps`, `TreeRecommendationFields`, `TreeRecommendationStatus`, `TreeRecommendationRow`, `TreeRecommendationRequestInput`, `TreeRecommendationRequestResult`, `TreeRecommendationStore`, `TreeRecommendationEvent`, `TreeRecommendationEvents`, `ClimateResolver`, `SpeciesImageFinder`, `SiteFetcher`, `TreeRecommender`, `TreeRecommenderDeps`, `TreeRecommendationProcessResult`, `TreeRecommendationFailResult`, `TreeRecommendationWorkers`, `TreeRecommendationWorkerDeps`, `KnowledgeIndexer`, `ReindexReport`, `KnowledgeIndexerDeps`.
- Produces (`lib/ai/rules.ts`): `DEFAULT_CHAT_MODEL` (`"nvidia/nemotron-3.5-super-vl:free"`), `DEFAULT_RECOMMENDATION_MODEL` (`"z-ai/glm-5.3:free"`), `DEFAULT_PINECONE_NAMESPACE` (`"mitimura-testnet"`), `DEFAULT_MARA_POLICY` (`maxPayloadBytes: 65_536`, `maxMessages: 40`, `maxMessageChars: 4_000`, `maxTotalChars: 16_000`, `retrievalUserTurns: 3`, `retrievalQueryMaxChars: 1_000`, `retrievalTopK: 5`, `retrievalScoreThreshold: 0.4`, `maxContextChars: 3_000`), `DEFAULT_REINDEX_CHUNK_SIZE` (`600`), `DEFAULT_REINDEX_CHUNK_OVERLAP` (`20`), `DEFAULT_REINDEX_BATCH_SIZE` (`90`), `SAFE_RECOMMENDATION_FAILURE_MESSAGE`, `recommendationSchema` (19 fields matching `TreeRecommendation`), `parseAndNormalizeMaraBody(rawText, policy?)`, `buildRetrievalQuery(messages, policy?)`, `assembleRetrievedContext(matches, policy?)`, `buildMaraSystemPrompt(context)`, `buildRecommendationPrompt({ latitude, longitude, climateZone })`, `climateZoneFallback(latitude)`, `httpsUrlOrNull(raw)`, `buildTreeRecommendationEventId(requestId)`, `parseSitemapUrls(xml, siteUrl)`, `stripHtmlToText(html)`, `chunkText(text, chunkSize?, chunkOverlap?)`, `buildChunkId(source, chunkIndex, text)`.

- [ ] **Step 1: Write failing unit tests in `lib/ai/__tests__/rules.test.ts` and add `"lib/ai/types.ts"` & `"lib/ai/rules.ts"` to `PURE_SEAM_FILES` in `config/__tests__/env-isolation.test.ts`** covering:
  - exact default constants (`nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`, `mitimura-testnet`);
  - `parseAndNormalizeMaraBody`: strips extra `DefaultChatTransport` keys (`id`, `trigger`, `messageId`), preserves `user` and `assistant` order, retains text parts on prior assistant turns that also contain `{ type: "step-start" }`, rejects invalid JSON / non-object / missing / empty / `> 40` messages / `> 4,000` char message / `> 16,000` total chars / `role: "system"` / non-`user` final turn / empty final `user` turn;
  - `buildRetrievalQuery`: takes only the last 3 `user` turns, caps each at `1,000` chars, joins with `"\n"`, ignores `assistant` turns;
  - `assembleRetrievedContext`: strict `score > 0.4` (boundary `0.4` excluded), skips blank text, caps at `3,000` chars, returns `""` on 0 matches;
  - `buildMaraSystemPrompt`: includes context delimiters and exact `"I'm sorry, but I don't know the answer to that question."` fallback;
  - `recommendationSchema` validates all 19 fields and `buildRecommendationPrompt` includes only latitude, longitude, and climateZone;
  - `climateZoneFallback` covers every latitude band (`> 66.5`, `> 50`, `> 40`, `> 23.5`, `> -23.5`, `> -40`, `> -50`, `<= -50`);
  - `httpsUrlOrNull` accepts `https://images.unsplash.com/...` and rejects `http:`, `javascript:`, credentials, malformed strings, and blank values;
  - `buildTreeRecommendationEventId("req-1")` returns `"ai:tree-recommendation:req-1"`;
  - `parseSitemapUrls` extracts and deduplicates same-origin URLs while dropping cross-origin/non-http(s) entries;
  - `stripHtmlToText` removes `<script>`, `<style>`, `<noscript>`, and tags, decodes common entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`, `&nbsp;`), and normalizes whitespace;
  - `chunkText` produces `600`/`20` overlapping chunks (advancing by `580`), returns `[]` for blank text, and throws on invalid `chunkOverlap >= chunkSize`;
  - `buildChunkId` returns a deterministic SHA-256-based ID for identical `(source, chunkIndex, text)`.
- [ ] **Step 2: Run `pnpm test lib/ai/__tests__/rules.test.ts config/__tests__/env-isolation.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/ai/types.ts` and `lib/ai/rules.ts` (env-free; `types.ts` has zero runtime imports).**
- [ ] **Step 4: Run `pnpm test lib/ai/__tests__/rules.test.ts config/__tests__/env-isolation.test.ts; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(ai): add env-free types and pure AI assistant, recommender, and reindex rules`.**

---

### Task 2: Cores, Workers, Re-Indexer, & `MockLanguageModelV4` Test Harness

**Files:**
- Create: `lib/ai/mara.ts`
- Create: `lib/ai/recommender.ts`
- Create: `lib/ai/workers.ts`
- Create: `lib/ai/reindex.ts`
- Create: `lib/ai/testing.ts`
- Test: `lib/ai/__tests__/mara.test.ts`
- Test: `lib/ai/__tests__/recommender-and-workers.test.ts`
- Test: `lib/ai/__tests__/reindex.test.ts`

**Interfaces:**
- Consumes: `lib/ai/types.ts`, `lib/ai/rules.ts`, `ai` (`convertToModelMessages`, `createUIMessageStreamResponse`, `generateText`, `Output`, `streamText`, `toUIMessageStream`), `ai/test` (`MockLanguageModelV4` in `testing.ts`).
- Produces:
  - `createMaraAssistant(deps: MaraDeps): MaraAssistant` — bounded streaming body reader (`maxPayloadBytes`, independent of `Content-Length`) → `parseAndNormalizeMaraBody` (`400` JSON on failure) → `buildRetrievalQuery` → `deps.retriever.retrieve(query)` (on throw returns `503` JSON `{ error: "Knowledge base is temporarily unavailable" }` without calling model) → `streamText` with `buildMaraSystemPrompt(context)` + `convertToModelMessages(messages)` → `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })`.
  - `createTreeRecommender(deps: TreeRecommenderDeps): TreeRecommender` — generates `requestId` (`deps.newRequestId ?? crypto.randomUUID`), calls `store.createPendingWithDebit` (`insufficient_points` → `{ success: false, error: "Insufficient points" }` with zero events), dispatches `{ id: buildTreeRecommendationEventId(requestId), name: "tree.recommendation.requested", data: { requestId, latitude, longitude } }`, and on dispatch throw calls `store.failAndRefund` with `SAFE_RECOMMENDATION_FAILURE_MESSAGE` and returns `{ success: false, error: "Failed to request tree recommendation" }`.
  - `aiStepId` (`load: "ai.recommend:load"`, `climate: "ai.recommend:climate"`, `generate: "ai.recommend:generate"`, `image: "ai.recommend:image"`, `complete: "ai.recommend:complete"`, `failRefund: "ai.recommend:fail-refund"`) and `createTreeRecommendationWorkers(deps: TreeRecommendationWorkerDeps): TreeRecommendationWorkers` — `process(requestId, steps)` runs `load` (short-circuits missing/terminal rows before external calls), `climate` (`null` or throw → `climateZoneFallback(row.latitude)`), `generate` (real `generateText({ model, prompt: buildRecommendationPrompt(...), output: Output.object({ schema: recommendationSchema }) })`, reading `result.output`; errors propagate unchanged for Inngest retries), `image` (best-effort `images.find(fields.commonName)`, validated via `httpsUrlOrNull`, errors swallowed → `null`), `complete` (single atomic `PENDING -> COMPLETED` write including `imageUrl`; `not_pending` → `{ outcome: "skipped", reason: "terminal" }`). `fail(requestId, steps)` runs `failRefund` step calling `store.failAndRefund`.
  - `createKnowledgeIndexer(deps: KnowledgeIndexerDeps): KnowledgeIndexer` — fetches sitemap + same-origin pages, strips HTML, chunks (`600`/`20`), returns `no_chunks` without calling `embedder` or `writer` if 0 chunks, returns `dry_run` without calling `embedder` or `writer` when `dryRun: true`, embeds ALL chunks in batches of `90` *before* calling `writer.deleteAll()`, then calls `writer.upsert(...)` in batches of `90` with `{ id: buildChunkId(...), values, metadata: { text, source } }`.
  - `createTestAiHarness(overrides?)` in `lib/ai/testing.ts` — `MockLanguageModelV4` builders for streaming text & structured JSON object output, in-memory `TreeRecommendationStore` (tracks balances, rows, conditional debit/complete/fail-and-refund counts, and `failNext`), recording event dispatcher, replay-memoizing `AiStepPort` (memoizes successes, does NOT memoize throws), scripted `KnowledgeRetriever`/`PassageEmbedder`/`KnowledgeWriter`/`ClimateResolver`/`SpeciesImageFinder`/`SiteFetcher`.

- [ ] **Step 1: Write failing tests in `mara.test.ts`, `recommender-and-workers.test.ts`, and `reindex.test.ts`** covering:
  - `mara.test.ts`: real `MockLanguageModelV4` streaming UI response, extra `DefaultChatTransport` keys stripped, multi-turn `user` + `assistant` (including `step-start` part) preserved in `doStreamCalls[0].prompt`, `role: "system"` → `400`, streaming body over `64 KiB` *without* `Content-Length` → `400`, retriever throw → `503` with zero model calls, empty retrieval context → still streams grounded prompt, zero `uid`/`username` leaked into prompt or retriever.
  - `recommender-and-workers.test.ts`: atomic debit + `PENDING` creation + deterministic event ID, insufficient points → zero rows/events, dispatch throw → compensates with `FAILED` + sanitized message + 1× refund, `process` uses exact `ai.recommend:*` step IDs and authoritative DB coords, short-circuits missing and already-terminal rows before climate/LLM/image calls, climate error falls back to latitude zone, real `generateText` + `Output.object` parsed via `MockLanguageModelV4`, LLM error propagates (no swallow, no premature `FAILED`/refund), Unsplash image runs *before* single `complete` call and non-`https:`/throw yields `imageUrl: null`, `fail` refunds once under repeated/concurrent calls and never refunds a `COMPLETED` row, replay memoization verified.
  - `reindex.test.ts`: `no_chunks` exits without calling `embedPassages`/`deleteAll`/`upsert`, `dryRun: true` skips all Pinecone calls, embedding failure prevents `deleteAll()`, embed batches of 90 complete *before* `deleteAll()`, upsert batches of 90 carry deterministic `{ id, values, metadata: { text, source } }`.
- [ ] **Step 2: Run `pnpm test lib/ai/__tests__/mara.test.ts lib/ai/__tests__/recommender-and-workers.test.ts lib/ai/__tests__/reindex.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/ai/mara.ts`, `lib/ai/recommender.ts`, `lib/ai/workers.ts`, `lib/ai/reindex.ts`, and `lib/ai/testing.ts`.**
- [ ] **Step 4: Run `pnpm test lib/ai/__tests__; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(ai): implement Mara Assistant, Tree Recommender, workers, reindexer, and test harness`.**

---

### Task 3: Env-Free Structural Adapters & Lazy Composition Root (`lib/ai/adapters.ts`, `lib/ai/index.ts`)

**Files:**
- Create: `lib/ai/adapters.ts`
- Create: `lib/ai/index.ts`
- Test: `lib/ai/__tests__/adapters.test.ts`

**Interfaces:**
- Consumes: `lib/ai/types.ts`, `lib/ai/rules.ts`, cores from Task 2 (in `index.ts`).
- Produces (`lib/ai/adapters.ts` — env-free, structural client parameters):
  - `createPineconeRetriever(deps: { inference, index, namespace, topK?, scoreThreshold?, maxContextChars? }): KnowledgeRetriever` — calls `inference.embed("multilingual-e5-large", [query], { inputType: "query", truncate: "END" })`, queries `index.namespace(namespace).query({ vector, topK, includeMetadata: true })`, extracts `metadata.text`, delegates filtering/capping to `assembleRetrievedContext`; wraps failures in `AiPortError("retriever", "unavailable", ...)`.
  - `createPineconePassageEmbedder(inference): PassageEmbedder` — calls `inference.embed("multilingual-e5-large", [...texts], { inputType: "passage", truncate: "END" })`, validates one vector per input.
  - `createPineconeKnowledgeWriter(index, namespace): KnowledgeWriter` — delegates `deleteAll()` and `upsert(records)` to `index.namespace(namespace)`.
  - `createClimateZoneResolver({ fetchImpl?, timeoutMs? }): ClimateResolver` — calls `https://climateapi.scottpinkelman.com/api/v1/location/${latitude}/${longitude}` (never plaintext `http://`) with `AbortSignal.timeout` and `redirect: "error"`; returns `null` on non-OK/error/empty so core applies `climateZoneFallback`.
  - `createUnsplashSpeciesImageFinder({ accessKey, fetchImpl?, timeoutMs? }): SpeciesImageFinder` — calls `https://api.unsplash.com/search/photos?query=...&per_page=1` with header `Authorization: Client-ID ${accessKey}` (NO `client_id` query param), timeout, `redirect: "error"`; returns `results[0].urls.regular` or `null`.
  - `createSiteFetcher({ fetchImpl?, timeoutMs? }): SiteFetcher` — `fetch` with `AbortSignal.timeout(timeoutMs)` and `redirect: "follow"`, throws `AiPortError("site", "unavailable", ...)` on non-OK/network failure.
  - `createPrismaTreeRecommendationStore(prisma): TreeRecommendationStore` — `createPendingWithDebit` runs one `prisma.$transaction` with conditional `tx.user.update({ where: { id: input.userId, points: { gte: input.cost } }, data: { points: { decrement: input.cost } } })` + `tx.treeRecommendation.create({ data: { userId, requestId, status: "PENDING", latitude, longitude } })`, catching `P2025` → `"insufficient_points"`; `complete` runs `tx.treeRecommendation.updateMany({ where: { requestId, status: "PENDING" }, data: { status: "COMPLETED", ...fields, imageUrl } })` and selects `id` when `count === 1`; `failAndRefund` runs one `prisma.$transaction`: `updateMany({ where: { requestId, status: "PENDING" }, data: { status: "FAILED", error } })`, and ONLY when `count === 1` reads `userId` and increments `points` by `refund`.
  - `createInngestTreeRecommendationEvents(send): TreeRecommendationEvents` — forwards `{ id, name, data }`.
  - `createInngestAiStepPort(step): AiStepPort` — delegates `run(id, fn)` to `step.run(id, fn)`.
- Produces (`lib/ai/index.ts` — ONLY file importing `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `@pinecone-database/pinecone`, `@openrouter/ai-sdk-provider`):
  - Per-subsystem lazy caches (`getOpenRouter`, `getPinecone`, `getPineconeNamespace`, `getMaraAssistant`, `getTreeRecommender`, `getTreeRecommendationWorkers`, `getKnowledgeIndexer`) so calling `knowledgeIndexer.reindex` never constructs Prisma or OpenRouter, and calling `maraAssistant.respond` never constructs Prisma.
  - Reads optional `env.OPENROUTER_CHAT_MODEL ?? DEFAULT_CHAT_MODEL`, `env.OPENROUTER_RECOMMENDATION_MODEL ?? DEFAULT_RECOMMENDATION_MODEL`, and `env.PINECONE_NAMESPACE ?? DEFAULT_PINECONE_NAMESPACE`.
  - Proxy exports: `maraAssistant`, `treeRecommender`, `treeRecommendationWorkers`, `knowledgeIndexer`, plus re-exported `createInngestAiStepPort`.

- [ ] **Step 1: Write failing tests in `lib/ai/__tests__/adapters.test.ts`** covering:
  - zero-env dynamic import isolation for all 8 non-index files (`types`, `rules`, `mara`, `recommender`, `workers`, `reindex`, `adapters`, `testing`);
  - `createPineconeRetriever` (`inputType: "query"`, `truncate: "END"`, `metadata.text`, `AiPortError` on reject) and `createPineconePassageEmbedder` (`inputType: "passage"`, vector-count mismatch throws);
  - `createClimateZoneResolver` (`redirect: "error"`, timeout signal, returns `null` on non-OK/empty/throw);
  - `createUnsplashSpeciesImageFinder` (asserts `Authorization: Client-ID <key>` header and absence of `client_id` in URL);
  - `createPrismaTreeRecommendationStore`: single `$transaction` conditional `where: { id, points: { gte } }`, `P2025` → `"insufficient_points"`, `complete` `PENDING` guard, `failAndRefund` increments `points` ONLY when `updateMany.count === 1` (0 when `count === 0`);
  - `createInngestTreeRecommendationEvents` and `createInngestAiStepPort`.
- [ ] **Step 2: Run `pnpm test lib/ai/__tests__/adapters.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement `lib/ai/adapters.ts` and `lib/ai/index.ts`.**
- [ ] **Step 4: Run `pnpm test lib/ai/__tests__; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `feat(ai): add env-free structural adapters and lazy composition root`.**

---

### Task 4: Wire Callers, CLI Re-Indexer, Env Overrides, & Regression/Wiring Tests

**Files:**
- Modify: `app/api/ai-chat/route.ts`
- Modify: `actions/tree/recommend-tree.ts`
- Modify: `inngest/functions/tree-recommendations/requested.ts`
- Create: `scripts/reindex-ai.ts`
- Modify: `env.mjs`
- Modify: `.env.example`
- Modify: `package.json` (`"ai"` → `"ai:reindex"` script entry only; dep removals happen in Task 5)
- Modify: `lib/auth/__tests__/admin-and-action-regression.test.ts`
- Modify: `lib/auth/__tests__/action-atomic-debit.test.ts`
- Create: `lib/ai/__tests__/wiring.test.ts`

**Interfaces:**
- Consumes: `maraAssistant`, `treeRecommender`, `treeRecommendationWorkers`, `knowledgeIndexer`, `createInngestAiStepPort` from `@/lib/ai`.
- Preserves: `POST /api/ai-chat` (`withCaller`), `recommendTree(params)` return shape, Inngest function ID `"process-tree-recommendation"` and trigger `"tree.recommendation.requested"`.

- [ ] **Step 1: Write/update failing tests in `lib/ai/__tests__/wiring.test.ts`, `lib/auth/__tests__/admin-and-action-regression.test.ts`, and `lib/auth/__tests__/action-atomic-debit.test.ts`** pinning:
  - `app/api/ai-chat/route.ts` delegates through `withCaller` to `maraAssistant.respond(req)`;
  - `actions/tree/recommend-tree.ts` validates with `createTreeSchema`, calls `requireCaller`, delegates to `treeRecommender.request`, revalidates `"/app"` only on `success: true`, and preserves `Insufficient points` behavior;
  - `inngest/functions/tree-recommendations/requested.ts` keeps `id: "process-tree-recommendation"` and trigger `"tree.recommendation.requested"`, reads nested `event.data.event.data.requestId` in `onFailure`, and delegates both paths to `treeRecommendationWorkers`;
  - `admin-and-action-regression.test.ts`: `actions/local-bounty/create-bounty.ts` keeps direct `prisma.user.update` check; `actions/tree/recommend-tree.ts` delegates to `treeRecommender.request`; `lib/ai/adapters.ts` contains conditional `tx.user.update` with `id:` and `points: { gte: ... }`;
  - `lib/ai/__tests__/wiring.test.ts`: zero forbidden runtime imports in all 8 non-index `lib/ai/*.ts` files, `env.mjs` and `.env.example` contain `OPENROUTER_CHAT_MODEL` / `OPENROUTER_RECOMMENDATION_MODEL` / `PINECONE_NAMESPACE` and do NOT contain any of the 6 removed env vars (`OPENAI_API_KEY`, `LANGSMITH_TRACING`, `LANGSMITH_ENDPOINT`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`, `UNSPLASH_SECRET_KEY`), and `scripts/reindex-ai.ts` imports only `@/lib/ai`.
- [ ] **Step 2: Run `pnpm test lib/ai/__tests__/wiring.test.ts lib/auth/__tests__/admin-and-action-regression.test.ts lib/auth/__tests__/action-atomic-debit.test.ts` and confirm FAIL.**
- [ ] **Step 3: Implement thin callers (`app/api/ai-chat/route.ts`, `actions/tree/recommend-tree.ts`, `inngest/functions/tree-recommendations/requested.ts`), `scripts/reindex-ai.ts`, `package.json` `"ai:reindex"` script, `env.mjs` (both `server` and `runtimeEnv`), and `.env.example`.**
- [ ] **Step 4: Run `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }` and confirm PASS.**
- [ ] **Step 5: Commit `refactor(ai): wire chat route, action, Inngest worker, CLI reindexer, and env overrides`.**

---

### Task 5: Delete Dead LangChain Stack & Remove 10 Approved Packages

**Files:**
- Delete: `app/api/chat/route-template.ts`, `app/api/chat/_utils/helpers.ts`, `app/api/chat/_utils/prompts.ts`
- Delete: `ai/utils/constants.ts`, `ai/utils/context.ts`, `ai/utils/find-relevant-content.ts`, `ai/utils/llm.ts`, `ai/utils/load-site-documents.ts`, `ai/utils/model.ts`, `ai/utils/pull.ts`, `ai/utils/vectore-store.ts`
- Delete: `ai/examples/index.ts`, `ai/examples/retrieval-answer.ts`, `ai/examples/store-docs.ts`
- Delete: `inngest/utils/recommend-tree.ts`
- Modify: `package.json`, `pnpm-lock.yaml` (via `pnpm remove`)
- Modify: `lib/ai/__tests__/wiring.test.ts` (assert deleted files and removed packages stay gone)

- [ ] **Step 1: Add assertions in `lib/ai/__tests__/wiring.test.ts`** verifying the deleted directories/files do not exist and none of the 10 removed packages (`@ai-sdk/langchain`, `@langchain/community`, `@langchain/core`, `@langchain/langgraph`, `@langchain/openai`, `@langchain/pinecone`, `@langchain/textsplitters`, `langchain`, `cheerio`, `html-to-text`) remain in `package.json`.
- [ ] **Step 2: Run `pnpm test lib/ai/__tests__/wiring.test.ts` and confirm FAIL.**
- [ ] **Step 3: Delete the dead files and empty directories (`app/api/chat`, `ai`, `inngest/utils/recommend-tree.ts`), then run:**
  ```powershell
  pnpm remove @ai-sdk/langchain @langchain/community @langchain/core @langchain/langgraph @langchain/openai @langchain/pinecone @langchain/textsplitters langchain cheerio html-to-text
  ```
- [ ] **Step 4: Run full verification:**
  ```powershell
  pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }
  ```
  Confirm zero errors and all tests pass. (Also confirm `env-isolation.test.ts` passes without timing out; if cold import timeout flakes, re-run that test file explicitly and note it.)
- [ ] **Step 5: Commit `chore(ai): remove dead LangChain modules, legacy recommender utils, and 10 unused packages`.**
