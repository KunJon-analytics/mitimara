# Slice 4 — Tree Recommendation Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist authoritative `debitKind`/`pointsDebited` on `TreeRecommendation` so refunds never drift from missing event payloads, add client idempotency keys, per-user pending caps, LLM timeouts/token caps/retries, tightened output validation, Inngest retries/timeouts, and a stuck-`PENDING` sweeper cron, close the `/app/recommended-tree/[id]` IDOR with an authenticated bearer route + client shell, remove the dead `"Local Nurseries"` section, display `recommendedClimate` and coordinates, fix polling/toast/refund/error UX, carry recommended coordinates into `/app/plant-tree` with a site-mismatch warning, and sync docs.

**Architecture:** Zero-migration Slice 4 building on Slice 1's consolidated schema (`enum RecommendationDebitKind { FREE_CREDIT POINTS }`, `TreeRecommendation.debitKind`, `TreeRecommendation.pointsDebited`). Hardens `lib/ai/` (`types.ts`, `rules.ts`, `recommender.ts`, `workers.ts`, `adapters/persistence.ts`, `testing/models-and-store.ts`, `index.ts`), `inngest/client.ts`, `inngest/functions/tree-recommendations/{requested,expire-stale}.ts`, `app/api/inngest/route.ts`, `lib/validations/{tree,profile}.ts`, `actions/tree/recommend-tree.ts`, `lib/queries/{rewards,profile,types}.ts`, `lib/app/{status-mappers,recommendation-handoff}.ts`, `app/api/recommended-tree/[id]/route.ts`, `app/app/recommended-tree/[id]/`, `app/app/my-recommendations/`, `components/trees/request-tree-recommendation.tsx`, `app/app/(geo-needed)/plant-tree/`, `types/pi.d.ts`, and `content/docs/points-and-rewards.mdx`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7 (multi-file schema, PostgreSQL 13.4+), Inngest 4, AI SDK 7, Vitest, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-28-core-domain-tightening-design.md](../specs/2026-12-28-core-domain-tightening-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Branch:** Create and check out `fix/tighten-tree-recommendations` off `develop` (`e487b87`). Never commit directly to `develop` or `main`. Never push to `origin` or merge into `develop` without asking the user first.
- **Zero schema / deps / secrets edits:** All required Prisma schema items (`enum RecommendationDebitKind { FREE_CREDIT POINTS }`, `TreeRecommendation.debitKind`, `TreeRecommendation.pointsDebited`) already landed in `20261228190000_tighten_core_domains`. Do **NOT** modify `prisma/schema/**`, `prisma/migrations/**`, `package.json`, `pnpm-lock.yaml`, or `.env*`, and do **NOT** run DB migrations or DB writes.
- **Shell (Windows PowerShell 5.1):** Chain commands with `;` and check `$LASTEXITCODE` (never `&&` or `||`). Run Superpowers bash scripts via `& 'C:\Program Files\Git\bin\bash.exe'`. When searching bracketed paths like `[id]`, pipe `Get-ChildItem ... | Select-String` instead of passing bracketed paths directly to `-Path`.
- **Env-free seams:** Keep `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/ai/{types,rules,recommender,workers,adapters,testing}`, `lib/queries/{rewards,profile,types}`, and `lib/app/{status-mappers,recommendation-handoff}` completely free of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client` runtime imports, and `next/*`. Zero files under `app/` may import `@/lib/prisma` or reference `prisma.` (`lib/queries/__tests__/wiring.test.ts`).
- **Regression traps to preserve:**
  - `lib/auth/__tests__/admin-and-action-regression.test.ts` asserts on the exact pattern `/tx\.user\.update\(\{\s*where:\s*\{(?=[^}]*\bid:\s*input\.userId)(?=[^}]*\bpoints:\s*\{\s*gte:)[^}]*\}/` in `lib/ai/adapters/persistence.ts` — keep that exact conditional `tx.user.update` shape.
  - `lib/ai/__tests__/adapters-isolation.test.ts` asserts static runtime imports and per-facet getters (`getTreeRecommender`, `getTreeRecommendationWorkers`, etc.) in `lib/ai/index.ts` — keep all existing getters and lazy dynamic imports.
  - `lib/ai/__tests__/rules-recommender-reindex.test.ts` asserts `recommendationSchema` exposes `.shape` with the exact 19 keys.
  - `lib/ai/__tests__/wiring.test.ts` has wiring assertions on `actions/tree/recommend-tree.ts` (update `createTreeSchema` assertion -> `recommendTreeSchema`) and `inngest/functions/tree-recommendations/requested.ts` (preserve `id`, `triggers`, `onFailure`, `readRequestId`, and add checks for `retries`, `timeouts`, and `expireStaleTreeRecommendations`).
- **UI & copy rules:** Obey `DESIGN.md` (no eyebrows/kickers above headings, no emoji icons, `lucide-react`, `tabular-nums`, `min-h-11` touch targets) and `GLOSSARY.md` ("User", "Tree Recommendation", "Ecosystem Points").
- **Policy defaults (no unasked policy changes):** Keep `FREE_CREDIT` refunding back to `freeAiRecsRemaining`, and do NOT add `RESTRICTED` tier gating to Tree Recommendations.
- **Privacy / Blocked models:** Never use `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`.

## Review Focus

1. **Authoritative DB refund overrides missing/wrong event payload:** `failAndRefund` MUST read persisted `debitKind` (`FREE_CREDIT` | `POINTS`) and `pointsDebited` from `TreeRecommendation` inside the Serializable TX so missing or mismatched `refundKind` can NEVER refund points for a free-credit debit or free credit for a points debit (legacy null `debitKind` rows fall back cleanly to `input.refundKind` / `input.refund`).
2. **Idempotency & cross-user collision safety:** Retrying with an already-owned `PENDING` or `COMPLETED` `requestId` MUST return success without double-debiting or re-emitting a destructive duplicate event; retrying an already-`FAILED` owned `requestId` MUST return an explicit error (not lie about processing); a `requestId` owned by another user MUST reject as conflict without leaking any details; concurrent `PENDING` requests past `MAX_PENDING_TREE_RECOMMENDATIONS` (`3`) MUST reject before debiting.
3. **LLM timeout, recovery independence, & poison-proof sweeper:** `generateText` MUST enforce `abortSignal` timeout (`35_000ms`), `maxOutputTokens` (`2_000`), and `maxRetries: 0`; `treeRecommendationWorkers.fail` and `expireStalePending` MUST NOT depend on LLM/Unsplash API key initialization; `expireStalePending` MUST use persisted DB `debitKind`/`pointsDebited`, never overwrite `COMPLETED` rows, and isolate per-row errors so one poison row never wedges subsequent stale rows.
4. **Zero-leak detail authorization (IDOR closure):** `/app/recommended-tree/[id]` MUST perform zero unauthenticated DB reads in RSC; `GET /api/recommended-tree/[id]` MUST authenticate via `withCaller`, return `404 { error: "Not found" }` for missing, non-`COMPLETED`, or non-owner/non-admin records with zero leaked species/coordinates/climate, and strip `userId` from `200` responses.
5. **Honest UX & safe handoff:** Remove `"Local Nurseries"` completely; render `recommendedClimate` and coordinates; replace false notification toast and `"soil conditions"` copy; show explicit 10m auto-refresh pause state with manual resume; guard raw legacy error strings from leaking stack/provider/URL internals; preserve client `requestId` across network timeouts while rotating on definitive server responses or coordinate changes; pass `?species=&lat=&lng=` to `/app/plant-tree` and warn when live GPS is `> 10 km` from the recommended site.

---

### Task 1: Persisted `debitKind`/`pointsDebited`, Client Idempotency, Pending Cap, & Safe Compensation

**Files:**
- Modify: `lib/ai/types.ts`
- Modify: `lib/ai/rules.ts`
- Modify: `lib/ai/recommender.ts`
- Modify: `lib/ai/adapters/persistence.ts`
- Modify: `lib/ai/testing/models-and-store.ts`
- Modify: `inngest/client.ts`
- Modify: `lib/validations/tree.ts`
- Modify: `actions/tree/recommend-tree.ts`
- Modify Tests: `lib/ai/__tests__/adapters-persistence.test.ts`, `lib/ai/__tests__/recommender.test.ts`, `lib/ai/__tests__/recommender-supporter.test.ts`, `lib/ai/__tests__/wiring.test.ts`, `lib/auth/__tests__/action-atomic-debit.test.ts`

**Interfaces:**
- Produces:
  - Constants in `lib/ai/rules.ts`: `MAX_PENDING_TREE_RECOMMENDATIONS = 3`, `STALE_TREE_RECOMMENDATION_MINUTES = 15`, `RECOMMENDATION_GENERATION_TIMEOUT_MS = 35_000`, `RECOMMENDATION_MAX_OUTPUT_TOKENS = 2_000`, `RECOMMENDATION_MAX_RETRIES = 0`
  - `TreeRecommendationRequestInput.requestId?: string`
  - Expanded `TreeRecommendationCreateResult` with `existing`, `existing_failed`, `conflict`, `too_many_pending`
  - `TreeRecommendationStore.createPendingWithDebit` optional `maxPending?: number`
  - `TreeRecommendationStore.listStalePendingRequestIds(olderThan: Date, limit?: number): Promise<readonly string[]>`
  - `TreeRecommenderDeps.maxPending?: number`
  - `recommendTreeSchema` and `RecommendTreeSchema` in `lib/validations/tree.ts`
  - `TreeRecommendationRequested.data.debitKind?: TreeRecommendationDebitKind` in `inngest/client.ts`

- [ ] **Step 1: Write/update failing tests** in `lib/ai/__tests__/adapters-persistence.test.ts`, `lib/ai/__tests__/recommender.test.ts`, `lib/ai/__tests__/recommender-supporter.test.ts`, `lib/ai/__tests__/wiring.test.ts`, and `lib/auth/__tests__/action-atomic-debit.test.ts` covering:
  - `createPendingWithDebit` persisting `debitKind` (`"FREE_CREDIT"` / `"POINTS"`) and `pointsDebited` (`0` / `cost`) inside a `Serializable` TX wrapped in `withSerializableRetry`
  - `createPendingWithDebit` returning `existing` (owned `PENDING`/`COMPLETED`), `existing_failed` (owned `FAILED`), `conflict` (foreign `requestId`), `too_many_pending` (at cap `3`), and handling `P2002` race via re-read
  - `failAndRefund` reading persisted `debitKind` and `pointsDebited` inside Serializable TX and overriding missing or mismatched `refundKind`/`refund` (with legacy null fallback to `input.refundKind`/`input.refund`)
  - `listStalePendingRequestIds(olderThan, limit)` querying `status: "PENDING", recommendedAt: { lt: olderThan }` ascending
  - `createTreeRecommender` using trimmed `input.requestId`, mapping all new outcomes without double-debiting or re-emitting on `existing`, and wrapping dispatch-failure `failAndRefund` in nested `try/catch` logging only `persistedRequestId`
  - `recommendTreeSchema` rejecting non-finite coords / invalid UUID and `actions/tree/recommend-tree.ts` forwarding optional `requestId`
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/ai lib/auth`
- [ ] **Step 3: Implement Task 1 changes across `lib/ai/rules.ts`, `lib/ai/types.ts`, `lib/ai/adapters/persistence.ts`, `lib/ai/testing/models-and-store.ts`, `lib/ai/recommender.ts`, `inngest/client.ts`, `lib/validations/tree.ts`, and `actions/tree/recommend-tree.ts`**
  - Keep exact conditional `tx.user.update({ where: { id: input.userId, points: { gte: input.cost } }, data: { points: { decrement: input.cost } } })` shape for `admin-and-action-regression.test.ts`.
  - Keep `inngest/client.ts` env-free (type-only import from `@/lib/ai/types`).
  - Keep `lib/ai/{types,rules,recommender,adapters,testing}` free of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, and `next/*`.
  - Update `lib/ai/__tests__/wiring.test.ts` (`createTreeSchema` -> `recommendTreeSchema`) and `lib/auth/__tests__/action-atomic-debit.test.ts`.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test lib/ai lib/auth; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 2: Worker Hardening (`generateText` Timeout/Token Cap/Retries, Tightened Schema, Inngest Retries/Timeouts, & Stuck-`PENDING` Sweeper Cron)

**Files:**
- Modify: `lib/ai/types.ts`
- Modify: `lib/ai/rules.ts`
- Modify: `lib/ai/workers.ts`
- Modify: `lib/ai/index.ts`
- Modify: `inngest/functions/tree-recommendations/requested.ts`
- Create: `inngest/functions/tree-recommendations/expire-stale.ts`
- Modify: `app/api/inngest/route.ts`
- Modify/Create Tests: `lib/ai/__tests__/rules-recommender-reindex.test.ts`, `lib/ai/__tests__/workers.test.ts`, `lib/ai/__tests__/wiring.test.ts`, `lib/ai/__tests__/adapters-isolation.test.ts`, `inngest/functions/tree-recommendations/__tests__/requested.test.ts`, `inngest/functions/tree-recommendations/__tests__/expire-stale.test.ts`

**Interfaces:**
- Consumes: Task 1's constants in `lib/ai/rules.ts` and `listStalePendingRequestIds` on `TreeRecommendationStore`.
- Produces:
  - Tightened 19-key `recommendationSchema` in `lib/ai/rules.ts`
  - `TreeRecommendationExpireStaleOptions` and `TreeRecommendationExpireStaleResult` in `lib/ai/types.ts`
  - `TreeRecommendationWorkers.expireStalePending(steps, options?)`
  - `createTreeRecommendationRecovery(deps)` in `lib/ai/workers.ts`
  - `aiStepId.expireStaleList = "ai.recommend:expire-stale-list"` and `aiStepId.expireStaleFail = "ai.recommend:expire-stale-fail"`
  - `getTreeRecommendationRecovery()` in `lib/ai/index.ts` (depends ONLY on `import("@/lib/prisma")` and `TREE_RECOMMENDATION_COST`)
  - `expireStaleTreeRecommendations` Inngest cron (`id: "tree-recommendations/stale.expire"`, `cron: "*/15 * * * *"`) registered in `app/api/inngest/route.ts`

- [ ] **Step 1: Write/update failing tests** in `rules-recommender-reindex.test.ts`, `workers.test.ts`, `requested.test.ts`, `expire-stale.test.ts`, and `wiring.test.ts` covering:
  - `recommendationSchema` trimming values, rejecting empty/whitespace-only required strings and oversized strings, allowing empty `indigenousUses` (`max(1000)`), and preserving all 19 exact `.shape` keys
  - `generateText` receiving `maxOutputTokens: 2_000`, `maxRetries: 0`, and `abortSignal` timeout (`35_000ms`)
  - `createTreeRecommendationRecovery` / `expireStalePending` refunding `POINTS` vs `FREE_CREDIT` from persisted DB state (omitting `refundKind`), skipping `COMPLETED` rows, and isolating per-row errors so one poison row never wedges subsequent stale rows
  - `treeRecommendationRequested` configured with `retries: 2` and `timeouts: { finish: "10m" }`
  - `expireStaleTreeRecommendations` configured with `id: "tree-recommendations/stale.expire"` and `cron: "*/15 * * * *"`, registered in `app/api/inngest/route.ts`
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/ai inngest`
- [ ] **Step 3: Implement Task 2 changes across `lib/ai/rules.ts`, `lib/ai/types.ts`, `lib/ai/workers.ts`, `lib/ai/index.ts`, `inngest/functions/tree-recommendations/requested.ts`, `inngest/functions/tree-recommendations/expire-stale.ts`, and `app/api/inngest/route.ts`**
  - Keep `getTreeRecommendationWorkers()` and all existing lazy getters in `lib/ai/index.ts` so `adapters-isolation.test.ts` stays green.
  - Ensure `lib/ai/index.ts` routes `fail` and `expireStalePending` through `getTreeRecommendationRecovery()` without touching LLM/Unsplash env vars.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test lib/ai inngest; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 3: Detail Auth/IDOR Lock, Dead Section Removal, `recommendedClimate`, Polling & Refund UX, Coordinate Handoff, & Docs

**Files:**
- Modify: `lib/queries/rewards.ts`, `lib/queries/profile.ts`, `lib/queries/types.ts`
- Modify: `lib/validations/profile.ts`
- Modify: `lib/app/status-mappers.ts`
- Create: `lib/app/recommendation-handoff.ts`
- Create: `app/api/recommended-tree/[id]/route.ts`
- Create: `app/app/recommended-tree/[id]/_components/recommended-tree-detail-shell.tsx`
- Modify: `app/app/recommended-tree/[id]/page.tsx`
- Modify: `app/app/my-recommendations/_components/recommendation-list.tsx`
- Modify: `components/trees/request-tree-recommendation.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/page.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx`
- Modify: `types/pi.d.ts`
- Modify: `content/docs/points-and-rewards.mdx`
- Create/Modify Tests: `app/api/recommended-tree/[id]/__tests__/route.test.ts`, `lib/app/__tests__/recommendation-handoff.test.ts`, `lib/queries/__tests__/queries-profile-rewards.test.ts`

**Interfaces:**
- Consumes: Task 1's `recommendTreeSchema` with optional `requestId` and persisted `debitKind`/`pointsDebited`.
- Produces:
  - `COMPLETED_TREE_RECOMMENDATION_SELECT` (25 explicit fields: removes `localNurseries`, adds `userId`, `recommendedClimate`, `latitude`, `longitude`; still excludes `error`, `requestId`, `debitKind`, `pointsDebited`, `plantingTutorialUrl`, `localNurseries`)
  - `MAX_PROFILE_TREE_RECOMMENDATIONS = 50` in `lib/queries/profile.ts` + `debitKind`, `pointsDebited` on profile `treeRecommendations`
  - `sanitizeRecommendationErrorDisplay(raw)` in `lib/app/status-mappers.ts`
  - `RECOMMENDATION_SITE_MISMATCH_KM = 10`, `buildPlantTreeRecommendationHref`, `parsePlantTreeRecommendationParams`, `evaluateRecommendedSiteMismatch` in `lib/app/recommendation-handoff.ts`
  - `GET /api/recommended-tree/[id]` authenticated via `withCaller` (404 for missing/non-`COMPLETED`/non-owner/non-admin, strips `userId` on 200)
  - `<RecommendedTreeDetailShell id={id} />` client shell with zero unauthenticated RSC DB reads

- [ ] **Step 1: Write/update failing tests** in `app/api/recommended-tree/[id]/__tests__/route.test.ts`, `lib/app/__tests__/recommendation-handoff.test.ts`, and `lib/queries/__tests__/queries-profile-rewards.test.ts` covering:
  - `GET /api/recommended-tree/[id]`: blank `id` -> `404`, missing -> `404`, non-owner -> `404 { error: "Not found" }` with zero leaked species/coordinates/climate, owner -> `200` with `userId` stripped, admin -> `200` with `userId` stripped
  - `queryCompletedTreeRecommendation` 25 explicit fields (includes `userId`, `recommendedClimate`, `latitude`, `longitude`; excludes `localNurseries`, `plantingTutorialUrl`, `error`, `requestId`, `debitKind`, `pointsDebited`)
  - `queryUserProfile` `take: 50` and selecting `debitKind` and `pointsDebited`
  - `sanitizeRecommendationErrorDisplay` filtering blank, generic message, >200 chars, multiline, URLs, JSON braces, stack traces, Prisma/P20, provider/HTTP internals, while passing short plain messages
  - `buildPlantTreeRecommendationHref`, `parsePlantTreeRecommendationParams`, and `evaluateRecommendedSiteMismatch` (strict coordinate bounds, 10 km threshold, species trimming/120-char clamp)
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test app/api/recommended-tree lib/queries lib/app`
- [ ] **Step 3: Implement Task 3 changes across queries, profile schema, pure helpers, detail API route + shell + page, `recommendation-list.tsx`, `request-tree-recommendation.tsx`, `plant-tree/page.tsx`, `plant-tree-form.tsx`, `types/pi.d.ts`, and `content/docs/points-and-rewards.mdx`**
  - Keep `app/app/recommended-tree/[id]/page.tsx` free of `@/lib/prisma` and unauthenticated DB reads.
  - Keep `lib/queries/{rewards,profile,types}` and `lib/app/{status-mappers,recommendation-handoff}` env-free.
  - Obey `DESIGN.md` (no eyebrows/kickers, `lucide-react`, `tabular-nums`, `min-h-11` touch targets) and `GLOSSARY.md`.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test app/api/recommended-tree lib/queries lib/app lib/ai lib/auth; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**
