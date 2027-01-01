# Phase 2: dMRV & Economy Red-Team Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every verified second-order dMRV and economy exploit from MitiMara's Phase 2 roadmap — fail-closed AI pre-screen retry + secondary fallback + verifier Day-0 continuity, null-pHash hardening, `2.5 m` tree spacing, adaptive `50 m / 100 m` physical verification, GPS telemetry & spoof flags, rural wide-angle landmark quality gate, planter-fair `WORK` share rebalancing (`30/35/35`, `10/12`, `1`), nightly collusion-ring detection, `createBounty` trust gate (`>= 40`) + `QUICK_PLANTING` 30-day cap + Auto-Replant Rollover default, and per-epoch DB rule snapshots — synced with `GLOSSARY.md`, `/docs/*`, and `lib/ai/knowledge.ts`.

**Architecture:** All domain rules remain pure, env-free TypeScript under `config/rules.ts`, `lib/trees/rules/`, `lib/media/rules/`, `lib/epochs/rules.ts`, and `lib/payments/rules/`, while Prisma adapters enforce Serializable idempotency. Empty `SURVIVAL_ESCROW` tranches roll over by atomically spawning a tax-exempt (`taxRateApplied = 0`) child `LocalBounty` keyed by `(rolledFromBountyId, rolledFromStage)` up to `maxRolloverCycles = 2`, keeping parent tranche claims, unlock dates, and `alreadySweptStroops` ledger math strictly immutable. `RewardEpoch` snapshots active economy caps and `WORK` share weights at epoch open so mid-epoch config edits never mutate an open epoch retroactively.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7 / PostgreSQL (Neon), Vercel AI SDK (`ai`), `@openrouter/ai-sdk-provider`, `@ai-sdk/openai-compatible` (NanoGPT), Inngest, Zod, Tailwind CSS v4, Vitest, `pnpm`.

**Spec:**
- `docs/superpowers/specs/2026-12-31-mitimara-killer-app-roadmap.md`
- `.scratch/killer-app-roadmap/phases/02-dmrv-economy-hardening.md`

## Global Constraints

- **Branch:** `feat/phase-2-dmrv-economy-hardening` off `develop` (`dcc4d5e`). Never commit directly to `main`.
- **Secrets & Production DB:** Never read, print, modify, or commit `.env*` files (`.env.example` and `env.mjs` only). Never connect Neon MCP to production or run `prisma migrate deploy` against production.
- **No New npm Dependencies:** Reuse existing `@openrouter/ai-sdk-provider` and `@ai-sdk/openai-compatible`. Do not modify `package.json` or `pnpm-lock.yaml`.
- **Zero-Env Seam Isolation:** `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/local-bounty/utils.ts`, and all pure `lib/*/rules*` files must never import `@/env.mjs` or AI/DB/SDK providers (`config/__tests__/env-isolation.test.ts` pins this).
- **Locked Founder Decisions (Approved Ask-First Gates):**
  - `createBounty` Trust Gate: **`trustScore >= 40`** and **`trustTier !== "RESTRICTED"`** (Option B — blocks `RESTRICTED` and penalized `< 40` accounts while allowing brand-new `40` `SEEDLING` accounts; buying 1 Pi Supporter `+100` operational pts cannot bypass).
  - Null-pHash live capture: **Option A** — persist with `"PHASH_MISSING"` in `captureWarnings` and force route milestone to **`OPEN_JURY`** (never silently skip dedup into `OPEN_LOCAL`).
  - Secondary Vision Fallback Models: Mainnet (`nanogpt`) default = **`qwen/qwen3.8-flash`**; Testnet (`openrouter`) default = **`google/gemma-4-26b-a4b-it:free`**; optional env overrides `AI_VISION_FALLBACK_MODEL` and `OPENROUTER_VISION_FALLBACK_MODEL` (`OPENROUTER_*` never leaks into `nanogpt` mode).
  - `WORK` share weights: Planter **`30` (`PLANTING`) / `35` (`SURVIVAL_90D`) / `35` (`SURVIVAL_365D`)** (unchanged; never slash rural planters to 60%); Local Physical Verify **`10` (`PLANTING`) / `12` (`SURVIVAL_90D` & `SURVIVAL_365D`)** under existing `EpochShareSource.LOCAL_VERIFY`; Steward Jury **`1`**.
  - Physical gate & spacing: **`50 m`** standard (`maxPhysicalVerifyMeters: 50`), adaptive up to **`100 m`** ONLY when `gpsAccuracyMeters > 25`; **`2.5 m`** minimum spacing against active non-archived, non-`VERIFIED_FAKE` Trees.
  - Auto-Replant Rollover: `LocalBounty.sweepEmptyTranchesToGlobal` defaults `false`; `maxRolloverCycles = 2`; minimum rollover `1 Pi`; linked tax-exempt (`taxRateApplied = 0`) child `LocalBounty`; dust `< 1 Pi`, all-claimed dust, and `QUICK_PLANTING` remainders still sweep to `treeRewardPot`.
  - Camera provenance: Do **NOT** replace `<input type="file" capture="environment">` with `getUserMedia` in this phase (document spike ticket only).
  - Do **NOT** touch Pi SDK sandbox detection (`NODE_ENV !== "production"`), and do **NOT** add `h3-js`, PostGIS, or `pgvector` (Phase 3 / Phase 6).
- **UI / Design System (`DESIGN.md`) & Glossary (`GLOSSARY.md`):** Botanical Monograph flat `1px` hairlines, semantic HSL tokens only, zero drop shadows/glassmorphism/eyebrows/emoji UI icons, `lucide-react` icons, `text-xs` 12px floor, `tabular-nums`, canonical `GLOSSARY.md` terms. Blind Steward Jury UI must NEVER expose planter identity, `isHoneypot`, `aiSummary`, or vote tallies.
- **Model Routing & High-Stakes Review:** Explore = `opencode-go/muse-ember-1.1` (`medium`); Build = `opencode-go/deepseek-v4.1-flash` (`max`); Per-task cross-review = `opencode-go/muse-ember-1.1` (`medium`); Whole-branch review = `opencode-go/subq-savant-1.5` (`high`); **Mandatory Final High-Stakes Merge Review** = Antigravity `gemini-helium` (`thought_level: "high"`). Never use `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`.
- **Windows Shell:** PowerShell 5.1; run bash scripts via `& 'C:\Program Files\Git\bin\bash.exe' ...`.

## Review Focus

1. **AI outage & retry idempotency never clear a submission:** Primary + fallback 429/timeout routes `AI_SCREENING` → `AI_PENDING_RETRY` with attempt-scoped Inngest idempotency keys (`milestoneId:mediaId:attempt`) for 3 attempts, then `OPEN_JURY` with `aiUnverifiedFlag = true` (and stalled `AI_SCREENING > 1h` cron also routes to `OPEN_JURY`, never `OPEN_LOCAL`).
2. **Budget Android GPS drift vs tight spoof rejection:** Verifier or survival uploader at `75 m` with `gpsAccuracyMeters = 35` passes adaptive `100 m` gate (persisting `appliedMaxDistanceMeters = 100`), while `75 m` with `gpsAccuracyMeters = 8` is rejected (`> 50 m`); `accuracy = 0` or integer coords or `> 200 km/h` travel or IP-country mismatch persists warnings and routes to `OPEN_JURY`.
3. **Tree spacing boundary:** Creating a Tree at `2.0 m` from an active Tree returns `409 tree_too_close` with `"Another tree is already registered within 2.5 m of this spot."`; at `3.0 m` passes; at `1.0 m` from an archived or `VERIFIED_FAKE` Tree passes.
4. **Epoch snapshot immutability:** Mutating `config/rules.ts` constants mid-epoch does NOT alter share minting (`workWeightsJson`) or settlement caps/thresholds (`workCapPerSharePi`, `minClaimPi`, `concentrationCap`, etc.) for an already-open `RewardEpoch` carrying its DB snapshot; legacy null-snapshot epochs fall back cleanly to `config/rules.ts`.
5. **Auto-Replant Rollover finality, zero double-taxation & `createBounty` trust gate:** Empty survival tranche rolls over into a tax-exempt (`taxRateApplied = 0`) child bounty up to `maxRolloverCycles = 2` without shifting parent unlock dates or corrupting `alreadySweptStroops`, then sweeps to global `treeRewardPot` on cycle 2 expiry; `RESTRICTED` / `trustScore < 40` user with `100` Supporter points is rejected by `createBounty`.

---

### Task 1: Additive Prisma Schema & SQL Migration + Client Generation

**Files:**
- Modify: `prisma/schema/tree.prisma`, `prisma/schema/user.prisma`, `prisma/schema/policing.prisma`, `prisma/schema/bounty.prisma`, `prisma/schema/epochs.prisma`
- Create: `prisma/migrations/20270101000000_phase_2_dmrv_economy_hardening/migration.sql` (use exact current UTC timestamp `YYYYMMDDHHMMSS`)
- Test: `pnpm exec prisma validate` + `pnpm exec prisma generate` + `pnpm exec tsc --noEmit`

**Interfaces:**
- Produces Prisma types & enums in `@/generated/prisma/client` and `@/generated/prisma/enums`:
  - `MilestoneStatus.AI_PENDING_RETRY`
  - `TreeMilestone`: `aiAttempts`, `aiUnverifiedFlag`, `aiNextRetryAt`, `requiresLandmarkPhoto`
  - `Media`: `gpsAccuracyMeters`, `gpsAltitudeMeters`, `gpsSpeedMps`, `captureWarnings`, `isLandmarkPhoto`
  - `MilestoneVerification`: `gpsAccuracyMeters`, `gpsAltitudeMeters`, `gpsSpeedMps`, `appliedMaxDistanceMeters`, `captureWarnings`, `aiContinuityMatched`, `aiContinuityCheckedAt`
  - `User`: `collusionFlaggedUntil`, `collusionClusterKey`
  - `CollusionClusterFlag` model
  - `LocalBounty`: `sweepEmptyTranchesToGlobal`, `rolloverCycle`, `maxRolloverCycles`, `rolledFromBountyId`, `rolledFromStage`, `taxRateApplied` + `@@unique([rolledFromBountyId, rolledFromStage])`
  - `RewardEpoch`: `workCapPerSharePi`, `policingCapPerSharePi`, `referralCapPerSharePi`, `minPotPi`, `potReleaseFraction`, `concentrationCap`, `concentrationMinEarners`, `minClaimPi`, `claimExpiryDays`, `epochDurationDays`, `workWeightsJson`

- [ ] **Step 1: Inspect existing migration style**
  Check `prisma/migrations/20261231061123_add_tree_country_code/migration.sql` and `prisma/schema/schema.prisma` for PostgreSQL SQL dialect conventions and Prisma config.
- [ ] **Step 2: Update the 5 Prisma schema files with additive, backwards-compatible fields & indexes**
  - `prisma/schema/tree.prisma`: add `AI_PENDING_RETRY` to `MilestoneStatus`; add `aiAttempts Int @default(0)`, `aiUnverifiedFlag Boolean @default(false)`, `aiNextRetryAt DateTime?`, `requiresLandmarkPhoto Boolean @default(false)`, and `@@index([status, aiNextRetryAt])` on `TreeMilestone`; add `gpsAccuracyMeters Float?`, `gpsAltitudeMeters Float?`, `gpsSpeedMps Float?`, `captureWarnings String[] @default([])`, `isLandmarkPhoto Boolean @default(false)` on `Media`; add `gpsAccuracyMeters Float?`, `gpsAltitudeMeters Float?`, `gpsSpeedMps Float?`, `appliedMaxDistanceMeters Float?`, `captureWarnings String[] @default([])`, `aiContinuityMatched Boolean?`, `aiContinuityCheckedAt DateTime?` on `MilestoneVerification`.
  - `prisma/schema/user.prisma`: add `collusionFlaggedUntil DateTime?`, `collusionClusterKey String?`, and `@@index([collusionFlaggedUntil])` on `User`.
  - `prisma/schema/policing.prisma`: add `CollusionClusterFlag` model (`id`, `clusterKey`, `userIds String[]`, `internalEdgeRatio Float`, `windowDays Int`, `detectedAt DateTime @default(now())`, `expiresAt DateTime`, `clearedAt DateTime?`, `clearedBy String?`, `notes String?`, `createdAt`, `updatedAt`, indexes `[clusterKey, expiresAt]` and `[expiresAt, clearedAt]`).
  - `prisma/schema/bounty.prisma`: add `sweepEmptyTranchesToGlobal Boolean @default(false)`, `rolloverCycle Int @default(0)`, `maxRolloverCycles Int @default(2)`, `rolledFromBountyId String?`, `rolledFromStage MilestoneStage?`, `taxRateApplied Float @default(0.1)`, `@@unique([rolledFromBountyId, rolledFromStage])`, and `@@index([creatorId, mode, createdAt])` on `LocalBounty`.
  - `prisma/schema/epochs.prisma`: add nullable snapshot fields on `RewardEpoch`: `workCapPerSharePi Float?`, `policingCapPerSharePi Float?`, `referralCapPerSharePi Float?`, `minPotPi Float?`, `potReleaseFraction Float?`, `concentrationCap Float?`, `concentrationMinEarners Int?`, `minClaimPi Float?`, `claimExpiryDays Int?`, `epochDurationDays Int?`, `workWeightsJson Json?`.
- [ ] **Step 3: Author matching PostgreSQL migration SQL**
  Create `prisma/migrations/<YYYYMMDDHHMMSS>_phase_2_dmrv_economy_hardening/migration.sql` matching every schema delta (using `ALTER TYPE "MilestoneStatus" ADD VALUE 'AI_PENDING_RETRY';`, `ALTER TABLE ... ADD COLUMN ...`, `CREATE TABLE "CollusionClusterFlag" ...`, `CREATE UNIQUE INDEX ...`, `CREATE INDEX ...`). Do NOT touch Neon prod or run `prisma migrate deploy`.
- [ ] **Step 4: Validate schema & regenerate Prisma client**
  Run: `pnpm exec prisma validate; pnpm exec prisma generate; pnpm exec tsc --noEmit`
  Expected: `prisma validate` exits 0, `prisma generate` regenerates `generated/prisma/*`, `tsc --noEmit` exits 0.
- [ ] **Step 5: Commit Task 1**
  `git add prisma/schema/ prisma/migrations/; git commit -m "feat(prisma): add Phase 2 dMRV, rollover, collusion, and epoch snapshot schema"`

---

### Task 2: Authoritative Phase 2 Rule Constants & Env-Free Helpers

**Files:**
- Modify: `types/config.d.ts`, `config/rules.ts`
- Modify: `config/__tests__/rules.test.ts`, `config/__tests__/env-isolation.test.ts`

**Interfaces:**
- Produces in `config/rules.ts` (100% env-free):
  - `verificationV2Config`: `maxPhysicalVerifyMeters: 50`, `adaptiveMaxPhysicalVerifyMeters: 100`, `adaptiveGpsAccuracyThresholdMeters: 25`, `minTreeSpacingMeters: 2.5`, `sparseAreaVerifierRadiusMeters: 2000`, `maxTravelSpeedKmh: 200`, `aiScreenMaxAttempts: 3`, `aiScreenTimeoutMs: 25_000`, `collusionClusterMinSize: 3`, `collusionClusterMaxSize: 10`, `collusionClusterInternalRatio: 0.7`, `collusionClusterFlagDays: 30`, `collusionFlaggedHoneypotRate: 0.2`, `collusionFlaggedJuryRouteRate: 0.5`
  - `epochShareWeights`: `planting: 30`, `survival90d: 35`, `survival365d: 35`, `localVerifyPlanting: 10`, `localVerifySurvival: 12`, `localVerify: 10`, `juryVerify: 1`, `honeypotPass: 3`, `policingReport: 10`, `disputePanel: 3`, `referralActivate: 10`, `referral90d: 5`
  - `getLocalVerifyShareWeight(stage: MilestoneStageName, weights?: Pick<EpochShareWeights, "localVerifyPlanting" | "localVerifySurvival" | "localVerify">): number`
  - `localBountyLogicConfig`: `minCreatorPoints: 5`, `minCreatorTrustScore: 40`, `tax: 0.1`, `maxActiveQuickPlantingPer30d: 1`, `quickPlantingWindowDays: 30`
  - `survivalEscrowConfig`: `defaultMinPi: 10`, `trancheFractions`, `day90UnlockOffsetDays: 120`, `day365UnlockOffsetDays: 410`, `maxRolloverCycles: 2`, `minRolloverPi: 1`, `minRolloverWindowDays: 14`, `maxRolloverWindowDays: 90`

- [ ] **Step 1: Write failing tests in `config/__tests__/rules.test.ts`**
  Assert:
  - `verificationV2Config.maxPhysicalVerifyMeters === 50`, `adaptiveMaxPhysicalVerifyMeters === 100`, `adaptiveGpsAccuracyThresholdMeters === 25`, `minTreeSpacingMeters === 2.5`, `aiScreenMaxAttempts === 3`, `collusionClusterInternalRatio === 0.7`, `collusionFlaggedHoneypotRate === 0.2`, `collusionFlaggedJuryRouteRate === 0.5`.
  - `epochShareWeights`: `planting: 30`, `survival90d: 35`, `survival365d: 35`, `localVerifyPlanting: 10`, `localVerifySurvival: 12`, `juryVerify: 1`.
  - `getLocalVerifyShareWeight("PLANTING") === 10`, `getLocalVerifyShareWeight("SURVIVAL_90D") === 12`, `getLocalVerifyShareWeight("SURVIVAL_365D") === 12`, plus custom snapshot weight override.
  - `localBountyLogicConfig.minCreatorTrustScore === 40`, `maxActiveQuickPlantingPer30d === 1`, `quickPlantingWindowDays === 30`.
  - `survivalEscrowConfig.maxRolloverCycles === 2`, `minRolloverPi === 1`.
- [ ] **Step 2: Run targeted tests to verify RED**
  Run: `pnpm exec vitest run config/__tests__/rules.test.ts`
  Expected: FAIL on updated constants and missing `getLocalVerifyShareWeight`.
- [ ] **Step 3: Implement type updates in `types/config.d.ts` and constants/helper in `config/rules.ts`**
  Keep `config/rules.ts` 100% env-free and `Object.freeze(...)`.
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `pnpm exec vitest run config/__tests__/rules.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit Task 2**
  `git add types/config.d.ts config/rules.ts config/__tests__/rules.test.ts; git commit -m "feat(rules): update Phase 2 dMRV, share weight, bounty, and rollover config"`

---

### Task 3: Fail-Closed AI Vision Retry Queue, Secondary Fallback, Null-pHash & Day-0 Verifier Continuity

**Files:**
- Modify: `env.mjs`, `.env.example`, `lib/ai/types.ts`, `lib/ai/rules/shared.ts`, `lib/ai/vision-screener.ts`, `lib/ai/index.ts`
- Modify: `lib/media/types.ts`, `lib/media/rules/capture/freshness.ts`, `lib/media/core.ts`
- Modify: `lib/trees/types.ts`, `lib/trees/rules/events.ts` (or wherever `buildTreeEventId` lives), `lib/trees/workers.ts`, `lib/trees/adapters/workers-v2.ts`, `lib/trees/core/milestones.ts`, `lib/trees/adapters/milestone-store/evidence.ts`, `lib/trees/adapters/milestone-store/local-verification.ts`, `lib/trees/index.ts`
- Modify: `inngest/functions/trees/screen-milestone.ts`, `app/api/inngest/route.ts`
- Create: `inngest/functions/trees/retry-ai-screening.ts`
- Modify/Create Tests: `lib/ai/__tests__/rules-mara.test.ts`, `lib/ai/__tests__/vision-screener.test.ts`, `lib/ai/__tests__/nanogpt-provider.test.ts`, `lib/ai/__tests__/wiring.test.ts`, `lib/media/__tests__/rules-capture.test.ts`, `lib/media/__tests__/core.test.ts`, `lib/trees/__tests__/workers-v2-crons.test.ts`, `lib/trees/__tests__/core-v2-milestones.test.ts`, `lib/trees/__tests__/adapters-v2.test.ts`

**Interfaces:**
- Consumes: `verificationV2Config.aiScreenMaxAttempts` (`3`), `aiScreenTimeoutMs` (`25_000`), `aiRejectConfidenceThreshold` (`0.85`), Prisma `AI_PENDING_RETRY`, `aiAttempts`, `aiUnverifiedFlag`, `aiNextRetryAt`, `captureWarnings`, `aiContinuityMatched`, `aiContinuityCheckedAt`.
- Produces:
  - `AI_PROVIDER_DEFAULT_MODELS.nanogpt.visionFallback = "qwen/qwen3.8-flash"`
  - `AI_PROVIDER_DEFAULT_MODELS.openrouter.visionFallback = "google/gemma-4-26b-a4b-it:free"`
  - `VisionScreenRoute = "OPEN_LOCAL" | "AI_REJECTED" | "OPEN_JURY" | "AI_PENDING_RETRY"`
  - `decideAiScreenRouting(result: AiVisionScreenOutput | null, options?: { threshold?: number; stage?: MilestoneStage }): VisionScreenRoute`
  - `TreeVisionScreener.checkVerifierContinuity(input: VerifierContinuityInput): Promise<VerifierContinuityResult>`
  - `CaptureValidationResult` (ok branch) adds `captureWarnings: readonly CaptureWarningCode[]` (`"PHASH_MISSING" | "EXIF_STRIPPED" | ...`)
  - `retryAiScreening` Inngest cron (`*/5 * * * *`) registered in `app/api/inngest/route.ts`, emitting `tree/milestone.screen` with `{ milestoneId, mediaId, attempt }` so Inngest idempotency `'event.data.milestoneId + ":" + event.data.mediaId + ":" + (event.data.attempt ?? 0)'` never drops retries.

- [ ] **Step 1: Write failing tests covering every fail-closed & continuity invariant**
  - `lib/ai/__tests__/rules-mara.test.ts`: `resolveAiConfig` resolves `nanogpt.visionFallback === "qwen/qwen3.8-flash"` and `openrouter.visionFallback === "google/gemma-4-26b-a4b-it:free"`; `AI_VISION_FALLBACK_MODEL` overrides both; `OPENROUTER_VISION_FALLBACK_MODEL` never leaks into `nanogpt`.
  - `lib/ai/__tests__/vision-screener.test.ts`:
    - `decideAiScreenRouting(null)` returns `"AI_PENDING_RETRY"` (NOT `"OPEN_LOCAL"`).
    - `decideAiScreenRouting({ ..., matchesPriorLandmark: false }, { stage: "SURVIVAL_90D" })` returns `"OPEN_JURY"`.
    - Primary model throws 429/timeout → falls back to `fallbackModel` and succeeds.
    - Both primary and fallback fail/timeout → returns `{ verdict: "ERROR", routeTo: "AI_PENDING_RETRY" }` (Review Focus #1).
    - `checkVerifierContinuity` sends planter prior + verifier photo anonymously, returns `{ ok: true, matched: true }` on match, `{ ok: true, matched: false }` on mismatch, `{ ok: false, matched: null }` when both primary + fallback fail.
  - `lib/media/__tests__/rules-capture.test.ts`: `phash: null` returns `{ ok: true, phash: null, captureWarnings: expect.arrayContaining(["PHASH_MISSING"]) }`; `STRIPPED` EXIF adds `"EXIF_STRIPPED"`.
  - `lib/trees/__tests__/workers-v2-crons.test.ts`:
    - Attempt 1 & 2 AI failure transitions `AI_SCREENING` → `AI_PENDING_RETRY` with `aiAttempts` incremented and exponential `aiNextRetryAt` (`+2m`, `+5m`).
    - Attempt 3 failure transitions to `OPEN_JURY` with `aiUnverifiedFlag = true`, `aiVerdict = "ERROR"`, `escalatedJuryAt = now` (never `OPEN_LOCAL`!).
    - Stalled `AI_SCREENING > 1h` in `expireAiRejectedMilestones` routes to `OPEN_JURY` with `aiUnverifiedFlag = true` (closes undocumented fail-open cron).
    - `PHASH_MISSING` media on milestone forces `OPEN_JURY` even when AI verdict is `PASS`.
  - `lib/trees/__tests__/core-v2-milestones.test.ts`:
    - Local verification with `phash: null` (`PHASH_MISSING`) or `aiContinuityMatched === false` or `aiContinuityMatched === null` persists warnings/flags and escalates milestone to `OPEN_JURY` instead of settling local quorum!
- [ ] **Step 2: Run targeted Vitest suites to verify RED**
  Run: `pnpm exec vitest run lib/ai/__tests__/vision-screener.test.ts lib/ai/__tests__/rules-mara.test.ts lib/media/__tests__/rules-capture.test.ts lib/trees/__tests__/workers-v2-crons.test.ts lib/trees/__tests__/core-v2-milestones.test.ts`
  Expected: FAIL on new fail-closed, fallback, null-pHash, and continuity assertions.
- [ ] **Step 3: Implement AI fallback, fail-closed retry queue, null-pHash warnings & Day-0 verifier continuity**
  - Wire `env.mjs`, `.env.example`, `lib/ai/rules/shared.ts`, `lib/ai/types.ts`, `lib/ai/index.ts`, `lib/ai/vision-screener.ts` (`AbortSignal.timeout(timeoutMs)`, primary → fallback chain, `checkVerifierContinuity`).
  - Wire `lib/media/rules/capture/freshness.ts` & `lib/media/core.ts` (`captureWarnings` including `PHASH_MISSING` and `EXIF_STRIPPED`).
  - Wire `lib/trees/workers.ts`, `lib/trees/adapters/workers-v2.ts`, `inngest/functions/trees/screen-milestone.ts`, `inngest/functions/trees/retry-ai-screening.ts`, `app/api/inngest/route.ts` (attempt-scoped idempotency & step IDs, exponential retry backoff `2m / 5m / 8m`, 3rd failure → `OPEN_JURY` + `aiUnverifiedFlag = true`, stalled `AI_SCREENING` → `OPEN_JURY` + `aiUnverifiedFlag = true`).
  - Wire `lib/trees/core/milestones.ts` & `lib/trees/adapters/milestone-store/{evidence,local-verification}.ts`: persist `captureWarnings`, invoke `deps.visionScreener?.checkVerifierContinuity` during `submitLocalVerification` (fetching planter's Day-0/prior milestone image URLs from `getLocalVerificationContext`), persist `aiContinuityMatched` / `aiContinuityCheckedAt`, and escalate to `OPEN_JURY` on `PHASH_MISSING`, `aiContinuityMatched === false`, or `aiContinuityMatched === null`.
- [ ] **Step 4: Run targeted + env-isolation tests to verify GREEN**
  Run: `pnpm exec vitest run lib/ai/ lib/media/ lib/trees/__tests__/workers-v2-crons.test.ts lib/trees/__tests__/core-v2-milestones.test.ts lib/trees/__tests__/adapters-v2.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS (0 failures).
- [ ] **Step 5: Commit Task 3**
  `git add env.mjs .env.example lib/ai/ lib/media/ lib/trees/ inngest/ app/api/inngest/route.ts; git commit -m "feat(dmrv): fail-closed AI retry queue, vision fallback, null-pHash & verifier continuity"`

---

### Task 4: `2.5 m` Tree Spacing, Adaptive `50 m / 100 m` Gate, GPS Telemetry, Spoof Flags & Rural Landmark Gate

**Files:**
- Create: `lib/trees/rules/gps-telemetry.ts`
- Modify: `lib/trees/rules/milestones.ts`, `lib/trees/rules/index.ts`, `lib/trees/types.ts`, `lib/trees/core/milestones.ts`, `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/adapters/milestone-store/evidence.ts`, `lib/trees/adapters/milestone-store/local-verification.ts`, `lib/trees/adapters/milestone-store/queries.ts`, `lib/trees/adapters/jury-store/assignments.ts`, `lib/trees/adapters/workers-v2.ts`
- Modify: `lib/validations/tree.ts`, `actions/tree/submit-milestone-evidence.ts`, `actions/tree/submit-local-verification.ts`
- Modify: `components/app/camera-capture-button.tsx`, `hooks/use-walking-location.ts`, `app/app/(geo-needed)/verify-tree/_components/verify-tree-form.tsx`, `app/app/(geo-needed)/verify-tree/_components/jury-tab.tsx`, `app/app/tree/[treeId]/_component/add-image-evidence-form.tsx` (and any milestone evidence uploader component)
- Create/Modify Tests: `lib/trees/__tests__/gps-telemetry.test.ts`, `lib/trees/__tests__/rules-v2-dmrv.test.ts`, `lib/trees/__tests__/adapters-lifecycle.test.ts`, `lib/trees/__tests__/core-v2-milestones.test.ts`, `lib/trees/__tests__/jury-hardening.test.ts`, `lib/trees/__tests__/actions-jury-mask.test.ts`

**Interfaces:**
- Consumes: `verificationV2Config.{maxPhysicalVerifyMeters, adaptiveMaxPhysicalVerifyMeters, adaptiveGpsAccuracyThresholdMeters, minTreeSpacingMeters, sparseAreaVerifierRadiusMeters, maxTravelSpeedKmh}`; Prisma GPS telemetry & `requiresLandmarkPhoto`/`isLandmarkPhoto`/`captureWarnings` columns.
- Produces:
  - `resolveMaxPhysicalVerifyMeters(gpsAccuracyMeters?: number | null): number` (`50` standard; `100` iff finite `gpsAccuracyMeters > 25`)
  - `checkPhysicalProximity(treeCoords, actorCoords, maxMetersOrOptions?: number | { maxMeters?: number; gpsAccuracyMeters?: number | null }): PhysicalProximityResult` (includes `appliedMaxDistanceMeters`)
  - `evaluateGpsSpoofFlags(input: GpsSpoofCheckInput): readonly CaptureWarningCode[]` (`EXACT_INTEGER_COORDS`, `ZERO_GPS_ACCURACY`, `IMPOSSIBLE_TRAVEL`, `IP_COUNTRY_MISMATCH`)
  - `CapturedPhoto` adds `gpsAccuracyMeters?: number | null`, `gpsAltitudeMeters?: number | null`, `gpsSpeedMps?: number | null`
  - `WalkingLocationCoords` adds `altitude: number | null`, `speed: number | null`
  - `JuryAssignmentDto` adds neutral forensic fields (`aiUnverifiedFlag: boolean`, `captureWarnings: string[]`, `gpsAccuracyMeters: number | null`, `matchesPriorLandmark: boolean | null`, `hasLandmarkPhoto: boolean`) while strictly preserving blind masking (`aiSummary`, `isHoneypot`, planter identity omitted).

- [ ] **Step 1: Write failing tests for spacing, adaptive radius, spoof flags, rural landmark & Jury DTO masking**
  - `lib/trees/__tests__/rules-v2-dmrv.test.ts`:
    - `checkPhysicalProximity` at `75 m` with `gpsAccuracyMeters = 35` passes (`appliedMaxDistanceMeters: 100`); at `75 m` with `gpsAccuracyMeters = 8` or `null` fails (`appliedMaxDistanceMeters: 50`) (Review Focus #2).
    - `49.9 m` passes with `accuracy = 8`; `50.1 m` fails with `accuracy = 8`; `100.1 m` fails even with `accuracy = 40`.
  - `lib/trees/__tests__/adapters-lifecycle.test.ts`:
    - `createTree` at `2.0 m` from active Tree fails with `failure: "tree_too_close"`, status `409`, message `"Another tree is already registered within 2.5 m of this spot."`; at `3.0 m` passes; at `1.0 m` from an archived Tree passes; at `1.0 m` from a `VERIFIED_FAKE` Tree passes (Review Focus #3).
    - Sparse area (zero active non-planter verifiers within `2 km` in last 90d) sets `requiresLandmarkPhoto: true` on created `PLANTING` milestone.
  - `lib/trees/__tests__/gps-telemetry.test.ts`:
    - `evaluateGpsSpoofFlags` flags exact integer coords `(1, 36)`, `gpsAccuracyMeters: 0`, `> 200 km/h` implied travel (`> 5 km` distance), and `ipCountryCode: "US"` vs `treeCountryCode: "KE"`; returns `[]` for realistic rural phone GPS (`accuracy: 18`, same country, normal speed).
  - `lib/trees/__tests__/actions-jury-mask.test.ts` & `jury-hardening.test.ts`:
    - Verify `JuryAssignmentDto` exposes `aiUnverifiedFlag`, `captureWarnings`, `gpsAccuracyMeters`, `matchesPriorLandmark`, `hasLandmarkPhoto` AND STILL omits `aiSummary`, `aiVerdict`, `isHoneypot`, and planter identity.
- [ ] **Step 2: Run targeted tests to verify RED**
  Run: `pnpm exec vitest run lib/trees/__tests__/gps-telemetry.test.ts lib/trees/__tests__/rules-v2-dmrv.test.ts lib/trees/__tests__/adapters-lifecycle.test.ts lib/trees/__tests__/actions-jury-mask.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement spacing, adaptive proximity, GPS telemetry capture/persistence, spoof routing, rural landmark photo & Jury UI badges**
  - Implement `lib/trees/rules/gps-telemetry.ts` and update `checkPhysicalProximity` in `lib/trees/rules/milestones.ts`.
  - Update `lifecycle-store.ts` (`createTree` 2.5 m active-tree spacing check + sparse-area `requiresLandmarkPhoto` detection).
  - Read `x-vercel-ip-country` via `headers()` inside `actions/tree/submit-milestone-evidence.ts` and `actions/tree/submit-local-verification.ts`, validate optional GPS telemetry fields in `lib/validations/tree.ts`, pass into `core/milestones.ts`, compute spoof flags against user's latest submission within 24h, persist GPS telemetry & warnings on `Media`/`MilestoneVerification`, and route high-risk spoof warnings to `OPEN_JURY`.
  - Update `camera-capture-button.tsx` & `hooks/use-walking-location.ts` & `verify-tree-form.tsx` to capture and transmit `accuracy`, `altitude`, `speed`.
  - Support wide-angle landmark photo prompt (`isLandmarkPhoto: true`) in milestone evidence upload UI when `requiresLandmarkPhoto === true`, keeping rural planter weights at 100%.
  - Surface structured forensic badges (`AI Unverified`, `Wide-angle Landmark`, `GPS Accuracy`, spoof/capture warning pills, landmark match badge) in `jury-tab.tsx` using `DESIGN.md` semantic tokens (`1px` flat borders, `lucide-react` icons, `tabular-nums`, `text-xs` floor, zero emojis).
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `pnpm exec vitest run lib/trees/ hooks/`
  Expected: PASS.
- [ ] **Step 5: Commit Task 4**
  `git add lib/trees/ lib/validations/tree.ts actions/tree/ components/app/ hooks/ app/app/; git commit -m "feat(dmrv): enforce 2.5m spacing, adaptive 50/100m gate, GPS telemetry, and rural landmark badges"`

---

### Task 5: Planter-Fair `WORK` Share Rebalancing & Per-Epoch DB Rule Snapshots

**Files:**
- Modify: `lib/epochs/types.ts`, `lib/epochs/rules.ts`, `lib/epochs/core.ts`, `lib/epochs/adapters/epoch-store.ts`
- Modify: `lib/trees/types.ts`, `lib/trees/rules/milestones.ts`, `lib/trees/rules/settlement.ts`, `lib/trees/adapters/shared.ts`, `lib/trees/adapters/milestone-store/settlement.ts`, `lib/trees/adapters/workers-v2.ts`, `lib/trees/adapters/policing-store.ts` (report resolution caller of `planReportResolution`), `lib/trees/adapters/jury-store/votes.ts`
- Modify: `app/app/_components/quick-links.tsx`, `app/app/(geo-needed)/verify-tree/_components/verify-tree-form.tsx`, `lib/seo/llms-txt.ts`
- Modify Tests: `lib/epochs/__tests__/rules.test.ts`, `lib/epochs/__tests__/core-and-workers.test.ts`, `lib/epochs/__tests__/scale-and-close.test.ts`, `lib/trees/__tests__/settlement-r2-epochs.test.ts`, `lib/seo/__tests__/llms-txt.test.ts`

**Interfaces:**
- Consumes: `epochEconomyConfig`, `epochShareWeights`, `getLocalVerifyShareWeight` (Task 2); `RewardEpoch` nullable snapshot columns (Task 1).
- Produces:
  - `EpochRuleSnapshot` type in `lib/epochs/types.ts`
  - `buildCurrentEpochRuleSnapshot(): EpochRuleSnapshot` and `resolveEpochRuleSnapshot(record?: Partial<RewardEpochSnapshotColumns> | null): EpochRuleSnapshot` in `lib/epochs/rules.ts`
  - `getOpenEpochContext(tx): Promise<{ id: string; workWeights: EpochShareWeights } | null>` in `lib/trees/adapters/shared.ts` (replaces/wraps `getOpenEpochId` so share minting honors the open epoch's frozen `workWeightsJson`!)

- [ ] **Step 1: Write failing tests for stage-differentiated local verify weights & epoch snapshot immutability**
  - `lib/trees/__tests__/settlement-r2-epochs.test.ts`:
    - Open-world `PLANTING` settlement mints `30` (planter), `10` (`LOCAL_VERIFY`), `1` (`JURY_VERIFY`).
    - Open-world `SURVIVAL_90D` & `SURVIVAL_365D` settlement mints `35` (planter), `12` (`LOCAL_VERIFY`), `1` (`JURY_VERIFY`).
    - When `snapshot.openEpochWeights` carries legacy frozen weights (e.g. `{ localVerifyPlanting: 8, localVerifySurvival: 8, juryVerify: 3 }`), `planMilestoneSettlement` and `planReportResolution` honor the frozen snapshot instead of live `config/rules.ts`!
  - `lib/epochs/__tests__/rules.test.ts` & `core-and-workers.test.ts`:
    - `planDueEpochClose` uses the closing epoch's frozen DB snapshot (`workCapPerSharePi`, `minClaimPi`, `concentrationCap`, `claimExpiryDays`, etc.) even when live `epochEconomyConfig` differs (Review Focus #4).
    - Legacy epoch with all-null snapshot columns falls back cleanly to live `epochEconomyConfig`.
    - Newly created `nextEpoch` writes a fresh snapshot of current `epochEconomyConfig` + `epochShareWeights` onto the new `RewardEpoch` row.
- [ ] **Step 2: Run targeted tests to verify RED**
  Run: `pnpm exec vitest run lib/epochs/__tests__/ lib/trees/__tests__/settlement-r2-epochs.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement epoch snapshot resolution/persistence & stage-aware `WORK` weights**
  - Add `EpochRuleSnapshot`, `buildCurrentEpochRuleSnapshot()`, and `resolveEpochRuleSnapshot()` in `lib/epochs/rules.ts` & `types.ts`.
  - Update `planEpochPoolSettlement`, `computePoolBudgetPi`, `planDueEpochClose`, `buildActiveEpochSummary`, and `epoch-store.ts` (`EPOCH_SELECT` loads all snapshot columns; `tx.rewardEpoch.create` persists `buildCurrentEpochRuleSnapshot()`).
  - Add `getOpenEpochContext(tx)` in `lib/trees/adapters/shared.ts` and thread `openEpochWeights` into `planMilestoneSettlement`, `planReportResolution`, and honeypot pass minting, using `getLocalVerifyShareWeight(stage, weights)`.
  - Update UI/llms-txt strings referencing verifier share weights (`quick-links.tsx`, `verify-tree-form.tsx`, `lib/seo/llms-txt.ts`).
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `pnpm exec vitest run lib/epochs/ lib/trees/__tests__/settlement-r2-epochs.test.ts lib/seo/__tests__/llms-txt.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit Task 5**
  `git add lib/epochs/ lib/trees/ app/app/ lib/seo/; git commit -m "feat(economy): rebalance WORK share weights (10/12 local, 1 jury) and snapshot RewardEpoch rules"`

---

### Task 6: Nightly Pairwise Collusion-Ring Detection & Out-of-Cluster Routing / Honeypot Doubling

**Files:**
- Create: `lib/trees/rules/collusion-rings.ts`, `lib/trees/adapters/collusion-store.ts`, `inngest/functions/policing/detect-collusion-rings.ts`
- Modify: `lib/trees/rules/index.ts`, `lib/trees/types.ts`, `lib/trees/workers.ts`, `lib/trees/adapters/workers-v2.ts`, `lib/trees/adapters/jury-store/assignments.ts`, `lib/trees/index.ts`, `app/api/inngest/route.ts`
- Create/Modify Tests: `lib/trees/__tests__/collusion-rings.test.ts`, `lib/trees/__tests__/jury-hardening.test.ts`, `lib/trees/__tests__/workers-v2-crons.test.ts`

**Interfaces:**
- Consumes: `verificationV2Config.{collusionClusterMinSize, collusionClusterMaxSize, collusionClusterInternalRatio, collusionClusterFlagDays, collusionFlaggedHoneypotRate, collusionFlaggedJuryRouteRate}`; Prisma `CollusionClusterFlag`, `User.{collusionFlaggedUntil, collusionClusterKey}`.
- Produces:
  - `detectCollusionRings(edges: readonly VerificationEdge[], options?): readonly DetectedCollusionCluster[]` (pure connected-component analyzer: `3 <= size <= 10` and `internalEdgeRatio > 0.70`, deterministic `clusterKey`).
  - `shouldRouteCollusionFlaggedToJury(milestoneId: string): boolean` (deterministic 50% hash split so retries stay idempotent).
  - `detectCollusionRingsCron` Inngest function (`0 2 * * *`) registered in `app/api/inngest/route.ts`.

- [ ] **Step 1: Write failing tests for ring detection, 50% out-of-cluster routing & 20% honeypot rate**
  - `lib/trees/__tests__/collusion-rings.test.ts`:
    - 4-user tight ring (8 internal edges, 1 external edge → `8/9 = 88.9% > 70%`) is flagged with deterministic `clusterKey`.
    - 2-user pair (`< 3`) or 11-user organic neighborhood (`> 10`) is NOT flagged.
    - 4-user community with `50%` external verifications (`<= 70%`) is NOT flagged.
    - Flagged user is reversible/never banned; expired flags clear cleanly on subsequent cron runs.
  - `lib/trees/__tests__/jury-hardening.test.ts`:
    - Steward with active `collusionFlaggedUntil > now` triggers honeypot at `random = 0.15` (`< 0.20` doubled rate), while unflagged steward at `random = 0.15` (`>= 0.10`) gets a normal jury assignment.
    - Steward sharing active `collusionClusterKey` with candidate's planter is skipped (enforces out-of-cluster Steward Jury).
  - `lib/trees/__tests__/workers-v2-crons.test.ts`:
    - Planter with active `collusionFlaggedUntil > now` routes deterministically 50% of `PASS` milestones directly to `OPEN_JURY`.
- [ ] **Step 2: Run targeted tests to verify RED**
  Run: `pnpm exec vitest run lib/trees/__tests__/collusion-rings.test.ts lib/trees/__tests__/jury-hardening.test.ts lib/trees/__tests__/workers-v2-crons.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement pure graph detector, store persistence, Inngest cron, and jury/routing hooks**
  - Implement `lib/trees/rules/collusion-rings.ts` (pure, zero-env).
  - Implement `lib/trees/adapters/collusion-store.ts` (loads 30d `MilestoneVerification` edges, upserts `CollusionClusterFlag`, updates `User.collusionFlaggedUntil` / `collusionClusterKey`, clears expired flags).
  - Wire `inngest/functions/policing/detect-collusion-rings.ts` and register in `app/api/inngest/route.ts`.
  - Wire 50% routing in `applyMilestoneScreen` (`workers-v2.ts`) and 20% honeypot + out-of-cluster steward exclusion in `jury-store/assignments.ts`.
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `pnpm exec vitest run lib/trees/__tests__/collusion-rings.test.ts lib/trees/__tests__/jury-hardening.test.ts lib/trees/__tests__/workers-v2-crons.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit Task 6**
  `git add lib/trees/ inngest/functions/policing/ app/api/inngest/route.ts; git commit -m "feat(policing): add nightly collusion-ring detection, 50% out-of-cluster jury routing, and 20% honeypots"`

---

### Task 7: Local Bounty Trust Gate (`>= 40`), `QUICK_PLANTING` 30-Day Cap & Auto-Replant Rollover Default

**Files:**
- Modify: `lib/validations/local-bounty/create.ts`, `actions/local-bounty/create-bounty.ts`
- Modify: `lib/payments/types.ts`, `lib/payments/rules/payouts.ts`, `lib/payments/adapters/prisma-payout-store.ts` (exact file supplying `SurvivalTrancheClaimSnapshot`), `lib/payments/adapters/prisma-tranche-sweep.ts`, `lib/local-bounty/tranche-status.ts` (if it reads `localBountyLogicConfig.tax`)
- Modify: `app/app/(geo-needed)/local-bounty/create/_components/bounty-form-context.tsx`, `form-b.tsx`, `form-c.tsx`, and bounty mode badges in `app/app/(geo-needed)/local-bounty/**`
- Create/Modify Tests: `lib/validations/local-bounty/__tests__/create-bounty.test.ts`, `actions/local-bounty/__tests__/create-bounty.test.ts` (new), `lib/payments/__tests__/bounty-finality-and-sweep.test.ts`, `lib/payments/__tests__/r2-escrow-and-payouts.test.ts`

**Interfaces:**
- Consumes: `localBountyLogicConfig.{minCreatorTrustScore: 40, maxActiveQuickPlantingPer30d: 1, quickPlantingWindowDays: 30}`, `survivalEscrowConfig.{maxRolloverCycles: 2, minRolloverPi: 1, minRolloverWindowDays: 14, maxRolloverWindowDays: 90}`; Prisma `LocalBounty.{sweepEmptyTranchesToGlobal, rolloverCycle, maxRolloverCycles, rolledFromBountyId, rolledFromStage, taxRateApplied}`.
- Produces:
  - `createBounty` enforces inside a Serializable tx: `user.trustScore >= 40 && user.trustTier !== "RESTRICTED"`, `user.points >= 5`, and (when `mode === "QUICK_PLANTING"`) zero other `QUICK_PLANTING` bounties by this creator that are active (`endDate > now && paymentId !== null`) or created within the last 30 days (`createdAt >= now - 30d`).
  - `decideSurvivalTrancheClaim` & `sweepExpiredBountyTranches` read `bounty.taxRateApplied ?? localBountyLogicConfig.tax` (0% tax on rollover child bounties!).
  - `SweepEmptyBountyTranchesResult` adds `rolledOver90Count: number`, `rolledOver365Count: number`, `totalRolledOverPi: number`.

- [ ] **Step 1: Write failing tests for trust gate, `QUICK_PLANTING` cap & Auto-Replant Rollover**
  - `actions/local-bounty/__tests__/create-bounty.test.ts`:
    - `RESTRICTED` user (`trustScore: 20`) with `100` Supporter points is rejected (`"A Trust Score of at least 40 is required to create a Local Bounty."`) (Review Focus #5).
    - Penalized `SEEDLING` (`trustScore: 35`) is rejected; default new user (`trustScore: 40`, `SEEDLING`) succeeds.
    - Second `QUICK_PLANTING` bounty by same user within 30 days is rejected; a `SURVIVAL_ESCROW` (`>= 10 Pi`) bounty is NOT blocked by the `QUICK_PLANTING` cap.
    - `sweepEmptyTranchesToGlobal` defaults `false` and persists `true` when opted in.
  - `lib/payments/__tests__/bounty-finality-and-sweep.test.ts` & `r2-escrow-and-payouts.test.ts`:
    - Empty `SURVIVAL_90D` tranche (`31.5 Pi`, `sweepEmptyTranchesToGlobal: false`, `rolloverCycle: 0`) does NOT credit `treeRewardPot`; stamps parent `survival90SweptAt`, increments parent `bountyClaimed` by `31.5 Pi`, leaves parent `endDate` & `SURVIVAL_365D` untouched, and creates one tax-exempt (`taxRateApplied: 0`, `bountyClaimed: 0`, `rolloverCycle: 1`, `paymentId: "rollover:<parentId>:SURVIVAL_90D"`) child `SURVIVAL_ESCROW` bounty.
    - Repeat sweep cron run is strictly idempotent (zero duplicate child, zero extra `bountyClaimed`).
    - Claiming a tranche on a tax-exempt child rollover bounty pays 100% of `totalBounty` across 30/35/35 tranches (zero double-taxation!).
    - When child at `rolloverCycle === 2` (`maxRolloverCycles`) has an empty survival tranche, it sweeps cleanly to global `treeRewardPot` (finality guaranteed — Review Focus #5).
    - When `sweepEmptyTranchesToGlobal: true` OR unused remainder is `< 1 Pi` dust OR all-claimed dust OR `QUICK_PLANTING`, it sweeps directly to global `treeRewardPot`.
- [ ] **Step 2: Run targeted tests to verify RED**
  Run: `pnpm exec vitest run lib/validations/local-bounty/ actions/local-bounty/ lib/payments/__tests__/bounty-finality-and-sweep.test.ts lib/payments/__tests__/r2-escrow-and-payouts.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement `createBounty` guards, rollover sweep engine, tax-exempt claim math & UI checkbox/badges**
  - Update `actions/local-bounty/create-bounty.ts` to run inside a Serializable transaction verifying `trustScore >= 40 && trustTier !== "RESTRICTED"`, `QUICK_PLANTING` 30-day cap, and points decrement + bounty creation atomically.
  - Update `lib/payments/rules/payouts.ts` and payout store adapters to pass `taxRateApplied` into `getTrancheBudgetPi` and `clampBountyClaimedAfterReversal`.
  - Update `lib/payments/adapters/prisma-tranche-sweep.ts` to implement linked child rollover creation with `@@unique([rolledFromBountyId, rolledFromStage])` idempotency, bounded `rolloverCycle < maxRolloverCycles`, `>= 1 Pi` floor, and `14–90d` clamped child window duration.
  - Add opt-in checkbox (`"Sweep unused survival funds to the global Planter / Verifier Rewards Pot"`, default unchecked) in `form-b.tsx` / `form-c.tsx` and distinct `Quick Planting` vs `Survival Escrow` mode badges obeying `DESIGN.md`.
- [ ] **Step 4: Run tests to verify GREEN**
  Run: `pnpm exec vitest run lib/validations/local-bounty/ actions/local-bounty/ lib/payments/ lib/local-bounty/ config/__tests__/env-isolation.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit Task 7**
  `git add lib/validations/local-bounty/ actions/local-bounty/ lib/payments/ lib/local-bounty/ app/app/; git commit -m "feat(bounties): add trust>=40 gate, QUICK_PLANTING cap, and Auto-Replant Rollover default"`

---

### Task 8: Sync `GLOSSARY.md`, `/docs/*`, `lib/ai/knowledge.ts`, Camera Spike Ticket & Testnet A2U Smoke Test

**Files:**
- Modify: `GLOSSARY.md` (`:62` `150 m` → `50 m` standard / `100 m` adaptive)
- Modify: `content/docs/points-and-rewards.mdx`, `content/docs/verification-and-survival.mdx`, `content/docs/local-bounties-and-escrow.mdx`, `content/docs/policing-and-disputes.mdx`
- Modify: `lib/ai/knowledge.ts`
- Create: `.scratch/killer-app-roadmap/issues/01-camera-getusermedia-pi-browser-spike.md` (git-ignored local ticket)
- Create: `scripts/smoke-test-testnet-a2u.ts` (safe testnet-only A2U payout smoke-test script; refuses to run if `NEXT_PUBLIC_SITE_ENV === "production"` or non-testnet URL; never reads `.env*` directly)
- Modify/Create Tests: `lib/ai/__tests__/knowledge.test.ts`, `lib/seo/__tests__/llms-txt.test.ts`

**Interfaces:**
- Consumes: Final Phase 2 constants from `config/rules.ts` (Task 2) and A2U payout client/worker from `lib/payments/`.
- Produces: Synchronized user/Mara docs, updated `GLOSSARY.md`, camera spike ticket, and runnable testnet-only A2U smoke script.

- [ ] **Step 1: Update `GLOSSARY.md`, the 4 `/docs/*.mdx` files, and `lib/ai/knowledge.ts`**
  - Verify every rule number matches `config/rules.ts` verbatim (`50 m` / `100 m` adaptive, `2.5 m` spacing, `30/35/35`, `10` local planting, `12` local survival, `1` Steward Jury, fail-closed 3-attempt AI retry + secondary fallback + `AI_UNVERIFIED` Jury routing, `PHASH_MISSING` → Jury, Day-0 verifier continuity, rural wide-angle landmark photo at 100% planter weight, Trust Score `>= 40` bounty gate, `1` `QUICK_PLANTING` / 30d, Auto-Replant Rollover default with `maxRolloverCycles = 2` + opt-in sweep checkbox, nightly collusion-ring detection `3–10` users / `> 70%` internal edges → `50%` out-of-cluster Jury + `20%` honeypots, per-epoch DB rule snapshots).
  - Keep `updatedAt` frontmatter on edited MDX docs bumped to `2027-01-01` for accurate sitemap `<lastmod>`.
- [ ] **Step 2: Write camera provenance spike ticket (Workstream 2.8)**
  Create `.scratch/killer-app-roadmap/issues/01-camera-getusermedia-pi-browser-spike.md` documenting real Android & iOS Pi Browser WebView tests (permissions, autofocus, memory ceiling, 2-frame burst fallback) without modifying `<input capture="environment">`.
- [ ] **Step 3: Create & verify testnet-only A2U payout smoke-test script**
  Create `scripts/smoke-test-testnet-a2u.ts` with a strict mainnet guard (aborts immediately if `NEXT_PUBLIC_SITE_ENV === "production"` or `PI_EXPLORER_LINK` / `NEXT_PUBLIC_APP_URL` points to mainnet), verifies Pi Testnet incomplete-payment check + A2U API auth reachability via existing `lib/payments/adapters/pi-http.ts`, and supports `--dry-run` default + optional `--send` flag for an explicit testnet 0.01 Pi smoke payout to a caller-supplied testnet UID. Run `pnpm exec tsx scripts/smoke-test-testnet-a2u.ts --dry-run` (if testnet env is configured locally; report exact output without printing any secret).
- [ ] **Step 4: Run knowledge, SEO, and config tests**
  Run: `pnpm exec vitest run lib/ai/__tests__/knowledge.test.ts lib/seo/__tests__/llms-txt.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit Task 8**
  `git add GLOSSARY.md content/docs/ lib/ai/knowledge.ts lib/ai/__tests__/knowledge.test.ts scripts/smoke-test-testnet-a2u.ts; git commit -m "docs(phase-2): sync glossary, rule docs, Mara knowledge, and add testnet A2U smoke script"`

---

### Task 9: Full Fresh Verification, Cross-Family Review & Mandatory High-Stakes Antigravity Merge Review

- [ ] **Step 1: Run full fresh verification suite**
  Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`
  Expected: All four commands exit 0 with zero TypeScript errors, zero lint errors, 0 failed tests, and clean production Next.js build.
- [ ] **Step 2: Dispatch whole-branch cross-family code review (`opencode-go/subq-savant-1.5`, `variant: "high"`)**
  Generate complete branch review package (`develop..HEAD`) and pass spec, plan, Review Focus items, and ledger rulings. Fix any Critical/Important findings via implementer + scoped re-review.
- [ ] **Step 3: Dispatch MANDATORY HIGH-STAKES MERGE REVIEW via Antigravity `gemini-helium` (`thought_level: "high"`)**
  Explicitly review: `prisma/schema/*` + migration SQL, `lib/trees/rules/`, `lib/trees/adapters/workers-v2.ts`, `lib/epochs/`, `lib/payments/adapters/prisma-tranche-sweep.ts`, `actions/local-bounty/create-bounty.ts`, Inngest idempotency keys, and blind Jury DTO masking. Resolve all blocking findings and re-run fresh `tsc` / `lint` / `test` / `build`.
- [ ] **Step 4: Run testnet A2U smoke test & present final merge-ready summary**
  Report exact fresh command outputs, review verdicts, migration instructions (for dev/prod Neon outside this PR), and Vercel/Pi env checklist (`AI_VISION_FALLBACK_MODEL=qwen/qwen3.8-flash` on mainnet if overriding default, `OPENROUTER_VISION_FALLBACK_MODEL=google/gemma-4-26b-a4b-it:free` on testnet, temporary mainnet outgoing wallet note).
