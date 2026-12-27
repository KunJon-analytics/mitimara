# MitiMara v2 Release 1 — Verification & dMRV Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor Prisma to a domain-split multi-file schema under `prisma/schema/` and ship MitiMara v2's 3-layer dMRV verification engine (live camera + EXIF/pHash capture gate, PII-free OpenRouter AI vision pre-screen, server-enforced `150 m` blind local verification, 7-day automatic Steward Jury + Honeypot fallback, 3-stage survival milestones, Trust Score/Tiers, and 3-member Dispute Panel) while keeping legacy `PointsForPiExchange` and `QUICK_PLANTING` Local Bounties operational during the Release 1 → Release 2 bridge.

**Architecture:** Preserve MitiMara's established deep-module seams (`lib/media/`, `lib/ai/`, `lib/trees/`, `lib/queries/`, `lib/payments/`) with zero-env pure rules, `Serializable` transactions (`withSerializableRetry`), and deterministic Inngest step/event IDs. Split `prisma/schema.prisma` into `prisma/schema/{schema,user,tree,policing,bounty,payments}.prisma` loaded via `prisma.config.ts` (`schema: "prisma/schema"`), add `TreeMilestone`, `MilestoneVerification`, `JuryAssignment`, `DisputePanelVote`, `Media` EXIF/pHash fields, and `User` Trust fields, and bridge legacy exchange/bounty reads cleanly without dual-writing synthetic legacy verification rows.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7.10.1 (multi-file schema, Neon Postgres), Inngest 4 (`4.28.0`), Cloudinary v2 (`phash` + `image_metadata`), OpenRouter via Vercel AI SDK v7 (`Output.object`), Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-27-economic-and-verification-v2-design.md](../specs/2026-12-27-economic-and-verification-v2-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Ask-First gates (`AGENTS.md`):** Never run `prisma migrate dev` / `prisma migrate deploy` against any database or run backfill scripts without explicit founder confirmation for the target environment (`develop` testnet first; never touch prod/Mainnet without approval). Never add npm dependencies (`package.json` / `pnpm-lock.yaml`) or touch `.env*` files.
- **Multi-file Prisma schema:** All Prisma models/enums live in `prisma/schema/*.prisma` with `prisma.config.ts` pointing `schema: "prisma/schema"`, `migrations.path: "prisma/migrations"`, and `prisma/schema/schema.prisma` setting `generator client { output = "../../generated/prisma" }`. Delete root `prisma/schema.prisma`.
- **Strict AI privacy boundary:** `treeVisionScreener` (`lib/ai/vision-screener.ts`) MUST accept and transmit ONLY Cloudinary URL(s), `MilestoneStage`, prior verified milestone URL, expected 6-char Tree Code (`PLANTING` only), `exifStatus`, and coarse climate zone. Never pass Pi UIDs, usernames, or user IDs to any LLM.
- **Env-free domain seams:** `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, and all `lib/*/types`, `lib/*/rules`, `lib/*/core`, `lib/*/workers`, `lib/*/adapters`, and `lib/*/testing` files MUST NOT import `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, or `next/*`. Only lazy `lib/*/index.ts` composition roots wire runtime dependencies.
- **Next.js `"use server"` compatibility:** Every Server Action in `actions/**` MUST stay a static `export async function <name>(...)`.
- **Windows PowerShell 5.1:** Chain commands with `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **Verification before claiming any task done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` (plus `pnpm build` on Task 6).
- **Branching & review policy (`docs/AI_SETUP_AND_WORKFLOW.md`):** Branch off `develop` (`feat/r1-verification-dmrv`); never commit directly to `main`. Cross-family review per task (`opencode-go/muse-ember-1.1` `medium`), whole-branch review (`opencode-go/glm-5.3` `high`), UI screenshot review (`muse-ember-1.1` `high`), and Antigravity high-stakes merge review (schema, AI privacy boundary, tree settlement).

## Review Focus

1. **Stripped mobile EXIF vs. forged EXIF:** Pi Browser Android/iOS cameras frequently strip EXIF metadata (`exifStatus = "STRIPPED"`), which MUST pass soft-safely without blocking honest planters or verifiers, while *present* EXIF `DateTimeOriginal > 24h` (`stale_photo`) or EXIF GPS `> 250 m` (`exif_location_mismatch`) MUST hard-reject (pinned in Task 2).
2. **Verifier photo reuse & server-side `150 m` GPS bypass:** Submitting local verification with `distanceMeters > 150`, missing photo, or a screenshot/re-upload of the planter's photo (`Hamming distance <= 10`) MUST fail server-side even if the caller spoofs the client UI; `queryNearbyTree` MUST NEVER leak `verifications[].treeIsAuthentic` or vote counts (pinned in Tasks 2, 4, 5).
3. **Opaque Honeypot indistinguishability & suspension escalation:** `claimNextJuryAssignment` returns identical DTO shape for real `OPEN_JURY` and `10%` Honeypot tasks (zero `isHoneypot`, planter username, or expected outcome in response), and failing `2` Honeypots inside a rolling 30-day window MUST set `stewardSuspendedUntil = now + 30 days` and block subsequent jury claims (pinned in Tasks 4, 5).
4. **AI outage fail-open & 48h `AI_REJECTED` grace path:** OpenRouter 5xx/timeout/malformed output MUST fail-open to `OPEN_LOCAL` (never stranding trees); `AI_REJECTED` (`confidence >= 0.85`) allows exactly `1` free re-upload (`aiReuploadUsed: false → true`) within `48h` OR `1` Policing Point contest to `OPEN_JURY`, and only expires to `VERIFIED_FAKE` after `48h` of inaction (pinned in Tasks 3, 5).
5. **Grandfathered legacy trees & in-flight cutover safety:** `open-survival-windows` MUST exclude `legacyGrandfathered: true` milestones (Option 1 — no mass `EXPIRED_DEAD`), in-flight `LISTED`/`VERIFYING` migrated trees carry prior votes into `MilestoneVerification` without firing double legacy payouts, and `TreeReport` allows a second report after a `DECLINED` report while blocking concurrent `PENDING` reports on the same Tree (pinned in Tasks 1, 4, 5, 6).

---

### Task 1: Multi-File Prisma Schema Refactor, R1 Schema Models, `config/rules.ts`, & `GLOSSARY.md`

**Files:**
- Modify: `prisma.config.ts`
- Delete: `prisma/schema.prisma`
- Create: `prisma/schema/schema.prisma`
- Create: `prisma/schema/user.prisma`
- Create: `prisma/schema/tree.prisma`
- Create: `prisma/schema/policing.prisma`
- Create: `prisma/schema/bounty.prisma`
- Create: `prisma/schema/payments.prisma`
- Create: `prisma/migrations/<timestamp>_r1_verification_dmrv/migration.sql` *(generated via `prisma migrate dev --create-only` once founder approves migration step; includes Postgres partial unique index `CREATE UNIQUE INDEX "TreeReport_one_pending_per_tree" ON "TreeReport" ("treeId") WHERE "status" = 'PENDING';`)*
- Modify: `config/rules.ts`
- Modify: `types/config.d.ts`
- Modify: `GLOSSARY.md`
- Test: `config/__tests__/rules-v2.test.ts`

**Interfaces:**
- Consumes: Existing `prisma/schema.prisma` models/enums, `config/rules.ts`, `types/config.d.ts`.
- Produces:
  - Multi-file Prisma schema under `prisma/schema/` generating client to `generated/prisma/` with new enums `TrustTier` (`RESTRICTED | SEEDLING | PLANTER | STEWARD | GUARDIAN`), `MilestoneStage` (`PLANTING | SURVIVAL_90D | SURVIVAL_365D`), `MilestoneStatus` (`AWAITING_EVIDENCE | AI_SCREENING | AI_REJECTED | OPEN_LOCAL | OPEN_JURY | VERIFIED_AUTHENTIC | VERIFIED_FAKE | EXPIRED_DEAD | EXPIRED_UNRESOLVED`), `AiScreenVerdict` (`PASS | NEEDS_REVIEW | REJECT | ERROR`), `VerificationChannel` (`LOCAL_PHYSICAL | STEWARD_JURY`), `JuryAssignmentStatus` (`ASSIGNED | SUBMITTED | EXPIRED`), `ExifStatus` (`UNKNOWN | VERIFIED | STRIPPED | INVALID`), extended `TreeStatus` (+ `ESTABLISHED`, `FLAGGED`), new models `TreeMilestone`, `MilestoneVerification`, `JuryAssignment`, `DisputePanelVote`, and additive fields on `User`, `Tree`, `Media`, `TreeReport` (`Tree.reports TreeReport[]`, `milestoneId`, `escalatedToAdmin`, `@@unique([milestoneId, reporterId])`).
  - `config/rules.ts` exports: `verificationV2Config` (`maxPhysicalVerifyMeters: 150`, `maxExifDistanceMeters: 250`, `maxExifAgeHours: 24`, `maxCaptureSkewMinutes: 15`, `phashDuplicateMaxDistance: 6`, `phashVerifierMinDistance: 10`, `localVerificationWindowDays: 7`, `juryQuorumMaxVerifications: 5`, `juryAssignmentTtlMinutes: 20`, `honeypotRate: 0.1`, `honeypotSuspensionThreshold: 2`, `honeypotSuspensionDays: 30`, `maxPairwiseVerifications30d: 3`, `aiRejectConfidenceThreshold: 0.85`, `aiRejectGraceHours: 48`, `unresolvedJuryExpiryDays: 90`, `disputePanelSize: 3`, `disputePanelTimeoutHours: 72`, `highValueBountyAdminThresholdPi: 5`), `survivalWindowConfig` (`day90OpenDays: 75`, `day90CloseDays: 120`, `day365OpenDays: 335`, `day365CloseDays: 410`), `milestoneWeights` (`PLANTING: 0.3`, `SURVIVAL_90D: 0.35`, `SURVIVAL_365D: 0.35`), `r1BridgePoints` (`planting: 10`, `survival90d: 10`, `survival365d: 10`, `localVerify: 6`, `juryVerify: 4`), `trustTierConfig` (score ranges, stake multipliers `2.0 | 1.0 | 1.0 | 0.6 | 0.4`, daily caps `1 | 3 | 5 | 10 | 20`, base stakes `PLANTING: 5, SURVIVAL_90D: 0, SURVIVAL_365D: 0, LOCAL_VERIFY: 3, JURY_VERIFY: 2`, deltas).

- [ ] **Step 1: Write failing config & schema-invariant test in `config/__tests__/rules-v2.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  getVerificationQuorum,
  milestoneWeights,
  r1BridgePoints,
  survivalWindowConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";

describe("Release 1 v2 rules config", () => {
  it("sums milestone weights to 1.00 and preserves strict-majority quorums", () => {
    expect(
      milestoneWeights.PLANTING +
        milestoneWeights.SURVIVAL_90D +
        milestoneWeights.SURVIVAL_365D,
    ).toBeCloseTo(1, 10);
    expect(getVerificationQuorum(verificationV2Config.juryQuorumMaxVerifications)).toBe(3);
  });

  it("pins spec constants for GPS, pHash, survival windows, bridge points, and trust tiers", () => {
    expect(verificationV2Config.maxPhysicalVerifyMeters).toBe(150);
    expect(verificationV2Config.phashDuplicateMaxDistance).toBe(6);
    expect(verificationV2Config.phashVerifierMinDistance).toBe(10);
    expect(verificationV2Config.maxPairwiseVerifications30d).toBe(3);
    expect(verificationV2Config.highValueBountyAdminThresholdPi).toBe(5);
    expect(survivalWindowConfig).toEqual({
      day90OpenDays: 75,
      day90CloseDays: 120,
      day365OpenDays: 335,
      day365CloseDays: 410,
    });
    expect(r1BridgePoints.planting + r1BridgePoints.survival90d + r1BridgePoints.survival365d).toBe(30);
    expect(trustTierConfig.defaultScore).toBe(40);
    expect(trustTierConfig.tiers.STEWARD.stakeMultiplier).toBe(0.6);
    expect(trustTierConfig.tiers.GUARDIAN.dailyPlantCap).toBe(20);
  });
});
```

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test config/__tests__/rules-v2.test.ts`
  Expected: FAIL (exports not found in `@/config/rules`).

- [ ] **Step 3: Refactor Prisma schema into multi-file `prisma/schema/` and add R1 models, `config/rules.ts` constants, and `GLOSSARY.md` terms**
  1. Update `prisma.config.ts`: change `schema: "prisma/schema.prisma"` → `schema: "prisma/schema"` (keep `migrations.path: "prisma/migrations"`).
  2. Split existing `prisma/schema.prisma` cleanly across `prisma/schema/{schema,user,tree,policing,bounty,payments}.prisma` with `output = "../../generated/prisma"` in `prisma/schema/schema.prisma`, remove root `prisma/schema.prisma`, and verify `pnpm exec prisma validate`.
  3. Add all Release 1 models, enums, relations, and indexes from Spec §7 (`TreeMilestone`, `MilestoneVerification`, `JuryAssignment`, `DisputePanelVote`, `TreeReport` list relation + `@@unique([milestoneId, reporterId])`, `Media` EXIF/pHash/milestone FKs, `User` Trust fields, `Tree.speciesName` + `TreeStatus.ESTABLISHED`/`FLAGGED`). Add a comment in `prisma/schema/policing.prisma` noting the companion partial unique index in SQL migration (`CREATE UNIQUE INDEX "TreeReport_one_pending_per_tree" ON "TreeReport" ("treeId") WHERE "status" = 'PENDING';`).
  4. Update `types/config.d.ts`, `config/rules.ts`, and `GLOSSARY.md` (add `Tree Milestone`, `Trust Score / Trust Tier`, `Steward / Steward Jury`, `Honeypot Audit`).
  5. Update existing code references where `tree.report` became `tree.reports` (querying active `PENDING` report where needed) so `tsc --noEmit` stays green after `pnpm exec prisma generate`.
  6. Note: Ask founder approval before running `prisma migrate dev` against any live Neon branch; create the SQL migration cleanly via `--create-only` and include the partial unique index SQL.

- [ ] **Step 4: Validate Prisma multi-file schema, generate client, and run tests**
  Run: `pnpm exec prisma validate; if ($LASTEXITCODE -eq 0) { pnpm exec prisma generate }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add prisma.config.ts prisma/schema config/rules.ts config/__tests__/rules-v2.test.ts types/config.d.ts GLOSSARY.md
  git rm prisma/schema.prisma
  git commit -m "feat(schema): migrate to multi-file prisma schema and add r1 dmrv models and rules"
  ```

---

### Task 2: Layer-1 Capture Integrity (`lib/media/` — Cloudinary `pHash`/EXIF Inspector, Duplicate Gate, & `8 MB` Camera Signing)

**Files:**
- Modify: `lib/media/types.ts`
- Create: `lib/media/rules/capture.ts`
- Modify: `lib/media/rules/index.ts`
- Modify: `lib/media/rules/signing.ts`
- Modify: `lib/media/core.ts`
- Modify: `lib/media/adapters.ts`
- Modify: `lib/media/index.ts`
- Modify: `lib/media/testing.ts`
- Modify: `app/api/sign-cloudinary-params/route.ts`
- Test: `lib/media/__tests__/rules-capture.test.ts`
- Test: `lib/media/__tests__/core.test.ts`

**Interfaces:**
- Consumes: `verificationV2Config` (`@/config/rules`), `calculateDistance` (`@/lib/utils`), Cloudinary Admin API `cloudinary.api.resource(publicId, { image_metadata: true, phash: true })`.
- Produces:
  - `lib/media/types.ts`: `ExifStatus`, `CloudinaryAssetInspection`, `CloudinaryInspectorPort` (`inspectImage(handle: string): Promise<CloudinaryAssetInspection | null>`), `CaptureMetadataInput` (`capturedLat: number`, `capturedLng: number`, `capturedAt: Date | string`), `CaptureValidationInput`, `CaptureValidationResult` (`{ ok: true; phash: string | null; exifStatus: ExifStatus; exifTakenAt: Date | null; exifLat: number | null; exifLng: number | null } | { ok: false; failure: "stale_photo" | "exif_location_mismatch" | "capture_timestamp_invalid" | "duplicate_evidence" | "verifier_photo_not_distinct" | "asset_not_found"; status: 400 | 404 | 409; message: string }`).
  - `lib/media/rules/capture.ts`:
    - `computePhashHammingDistance(a: string, b: string): number` (64-bit 16-hex-char popcount; throws `RangeError` on malformed hex)
    - `parseCloudinaryExifGps(metadata: Readonly<Record<string, unknown>>): { lat: number; lng: number } | null`
    - `parseCloudinaryExifDate(metadata: Readonly<Record<string, unknown>>): Date | null`
    - `validateCaptureIntegrity(input: CaptureValidationInput): CaptureValidationResult`
    - `isDuplicatePhash(candidate: string, existingPhashes: readonly string[], maxDistance?: number): boolean`
    - `isDistinctFromPlanterPhashes(verifierPhash: string, planterPhashes: readonly string[], minDistance?: number): boolean`
  - `lib/media/core.ts`: `mediaStorage.inspectAndValidateUpload(input)` and extended `signTreeEvidenceUpload` accepting `purpose?: "evidence" | "verification"` (folders `mitimara/tree-evidence/<treeId>` vs `mitimara/tree-verifications/<treeId>`).

- [ ] **Step 1: Write failing tests in `lib/media/__tests__/rules-capture.test.ts`**
  Include assertions pinning **Review Focus #1** and **Review Focus #2**:
  - `computePhashHammingDistance("0000000000000000", "000000000000003f") === 6` (duplicate boundary `<= 6`) and `"000000000000007f"` (`=== 7`, allowed).
  - `isDistinctFromPlanterPhashes`: rejects distance `10` (`<= 10`), accepts distance `11` (`> 10`).
  - `validateCaptureIntegrity` with stripped EXIF (`exifTakenAt: null, exifLat: null, exifLng: null`, valid `capturedAt` within `15m`) returns `{ ok: true, exifStatus: "STRIPPED" }`.
  - `validateCaptureIntegrity` with `exifTakenAt` `25h` old returns `{ ok: false, failure: "stale_photo", status: 400 }`.
  - `validateCaptureIntegrity` with EXIF GPS `300 m` from Tree coordinates returns `{ ok: false, failure: "exif_location_mismatch", status: 400 }`; `240 m` returns `{ ok: true, exifStatus: "VERIFIED" }`.
  - `validateCaptureIntegrity` with client `capturedAt` `> 15 min` skewed returns `{ ok: false, failure: "capture_timestamp_invalid", status: 400 }`.
  - `validateUploadSignParams` accepts `purpose: "verification"` folder `mitimara/tree-verifications/<treeId>` and rejects mismatched folders.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/media/__tests__/rules-capture.test.ts`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `lib/media/rules/capture.ts`, extend `signing.ts`, `types.ts`, `core.ts`, `adapters.ts` (`createCloudinaryAssetInspector`), `index.ts`, `testing.ts`, and `app/api/sign-cloudinary-params/route.ts`**
  In `app/api/sign-cloudinary-params/route.ts`, accept optional `?purpose=verification` gated by `treeLifecycle.authorizeVerificationUpload(caller, treeId)` (verifying non-planter, verifiable milestone open, not already verified, non-`RESTRICTED` trust tier). Keep existing planter evidence signing path unchanged for `?purpose=evidence` or omitted `purpose`.

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/media; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/media app/api/sign-cloudinary-params/route.ts
  git commit -m "feat(media): add phash duplicate gate, soft-safe exif validation, and verifier upload signing"
  ```

---

### Task 3: Privacy-Safe AI Vision Pre-Screen (`lib/ai/vision-screener.ts` + Inngest Worker)

**Files:**
- Modify: `env.mjs` (add optional `OPENROUTER_VISION_MODEL: z.string().optional()`)
- Modify: `lib/ai/types.ts`
- Modify: `lib/ai/rules.ts`
- Create: `lib/ai/vision-screener.ts`
- Modify: `lib/ai/index.ts`
- Modify: `inngest/client.ts` (add `"tree/milestone.screen"` event)
- Create: `inngest/functions/trees/screen-milestone.ts`
- Modify: `app/api/inngest/route.ts` (register `screenMilestoneEvent`)
- Test: `lib/ai/__tests__/vision-screener.test.ts`

**Interfaces:**
- Consumes: `@openrouter/ai-sdk-provider`, Vercel AI SDK v7 `generateText` + `Output.object`, `verificationV2Config.aiRejectConfidenceThreshold (0.85)`, `climateZoneFallback` (`lib/ai/rules.ts`).
- Produces:
  - `lib/ai/rules.ts`: `DEFAULT_VISION_MODEL = "google/gemini-2.5-flash"`, `aiVisionScreenSchema` (`verdict: "PASS" | "NEEDS_REVIEW" | "REJECT"`, `confidence: 0..1`, `hasSaplingInSoil: boolean`, `visibleCodeMatches: boolean | null`, `matchesPriorLandmark: boolean | null`, `suspectedScreenOrStock: boolean`, `summary: string.max(240)`), `decideAiScreenRouting(result: AiVisionScreenOutput | null, threshold?: number): "OPEN_LOCAL" | "AI_REJECTED"` (returns `"AI_REJECTED"` ONLY when `result?.verdict === "REJECT" && result.confidence >= 0.85`; otherwise `"OPEN_LOCAL"` including on `null`/error — fail-open!).
  - `lib/ai/vision-screener.ts`: `createTreeVisionScreener(deps)` with `screenMilestone(input: VisionScreenInput): Promise<VisionScreenResult>` where `VisionScreenInput` strictly contains ONLY `{ imageUrls: readonly string[]; stage: MilestoneStage; priorImageUrls?: readonly string[]; expectedTreeCode?: string; exifStatus: ExifStatus; coarseClimateZone: string }` (type-level & runtime assertion that NO user ID / Pi UID / username fields exist!).
  - `lib/ai/index.ts`: lazy export `treeVisionScreener`.

- [ ] **Step 1: Write failing tests in `lib/ai/__tests__/vision-screener.test.ts`**
  Include assertions pinning **Review Focus #4** and the AI privacy contract:
  - `decideAiScreenRouting({ verdict: "REJECT", confidence: 0.85, ... }) === "AI_REJECTED"`.
  - `decideAiScreenRouting({ verdict: "REJECT", confidence: 0.84, ... }) === "OPEN_LOCAL"`.
  - `decideAiScreenRouting({ verdict: "NEEDS_REVIEW", confidence: 0.99, ... }) === "OPEN_LOCAL"`.
  - `decideAiScreenRouting(null)` (provider timeout/5xx) `=== "OPEN_LOCAL"` (fail-open!).
  - `screenMilestone` rejects/ignores non-HTTPS image URLs, forwards ONLY expected anonymous fields to the mock `LanguageModel` (asserting the serialized prompt contains zero `uid` / `username` strings), includes `expectedTreeCode` ONLY for `PLANTING` stage, and includes `priorImageUrls` ONLY for `SURVIVAL_90D`/`SURVIVAL_365D`.
  - When the mock model throws a network error, `screenMilestone` returns `{ verdict: "ERROR", routeTo: "OPEN_LOCAL", summary: ... }` without throwing an unhandled error that strands the milestone.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/ai/__tests__/vision-screener.test.ts`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `lib/ai/vision-screener.ts`, update `env.mjs`, `lib/ai/{types,rules,index}.ts`, `inngest/client.ts`, `inngest/functions/trees/screen-milestone.ts`, and `app/api/inngest/route.ts`**
  Keep `screenMilestoneEvent` idempotent by `milestoneId`, executing `treeWorkers.screenMilestone(milestoneId, steps)` (wired in Task 5; stub/interface contract defined in `lib/trees/types`).

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/ai; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add env.mjs lib/ai inngest/client.ts inngest/functions/trees/screen-milestone.ts app/api/inngest/route.ts
  git commit -m "feat(ai): add pii-free openrouter vision pre-screener with fail-open routing"
  ```

---

### Task 4: Pure v2 Verification, Trust Score/Tier, Anti-Collusion, Survival Window, & Dispute Panel Rules (`lib/trees/rules/`)

**Files:**
- Modify: `lib/trees/types/domain.ts`
- Modify: `lib/trees/types/ports.ts`
- Create: `lib/trees/rules/trust.ts`
- Create: `lib/trees/rules/milestones.ts`
- Create: `lib/trees/rules/dispute-panel.ts`
- Modify: `lib/trees/rules/lifecycle.ts`
- Modify: `lib/trees/rules/settlement.ts`
- Modify: `lib/trees/rules/notices.ts`
- Modify: `lib/trees/rules/index.ts`
- Test: `lib/trees/__tests__/rules-v2-dmrv.test.ts`

**Interfaces:**
- Consumes: `verificationV2Config`, `survivalWindowConfig`, `r1BridgePoints`, `trustTierConfig`, `getVerificationQuorum` (`@/config/rules`), `calculateDistance` (`@/lib/utils`).
- Produces:
  - `lib/trees/rules/trust.ts`:
    - `clampTrustScore(score: number): number` (`0..100`)
    - `computeTrustTier(input: { trustScore: number; accurateVerifications: number; totalVerifications: number; verifiedTrees: number; accountCreatedAt: Date; stewardSuspendedUntil: Date | null; now: Date }): TrustTier`
    - `computeEffectiveStake(baseStake: number, tier: TrustTier): number` (`baseStake === 0 ? 0 : Math.max(1, Math.round(baseStake * multiplier))`)
    - `getDailyPlantCap(tier: TrustTier): number`
    - `evaluateHoneypotOutcome(input: { passed: boolean; currentScore: number; recentFails30d: number; now: Date }): { trustDelta: number; nextScore: number; suspendUntil: Date | null; refundStake: boolean }`
  - `lib/trees/rules/milestones.ts`:
    - `checkPhysicalProximity(treeCoords: Coords, actorCoords: Coords, maxMeters?: number): { ok: true; distanceMeters: number } | { ok: false; distanceMeters: number; failure: "outside_physical_radius" }`
    - `evaluateCollusionGuards(input: { planterId: string; planterUsername: string; planterReferrer: string | null; verifierId: string; verifierUsername: string; verifierReferrer: string | null; pairwiseCount30d: number }): { ok: true } | TreeFailure` (`self_verification` | `referral_collusion_blocked` | `collusion_pair_limit`)
    - `computeSurvivalWindow(plantedVerifiedAt: Date, stage: "SURVIVAL_90D" | "SURVIVAL_365D"): { opensAt: Date; closesAt: Date }`
    - `checkMilestoneQuorum(votes: readonly boolean[], newVote: boolean, channelMode: "OPEN_LOCAL" | "OPEN_JURY"): VerificationResult` (`2-of-3` for `OPEN_LOCAL`, `3-of-5` for `OPEN_JURY`)
    - `planR1MilestoneSettlement(snapshot: MilestoneSettlementSnapshot, now: Date): MilestoneSettlementPlan` (splits R1 bridge points `+10/+10/+10`, local `+6`, jury `+4`, Trust Score deltas, `QUICK_PLANTING` `ParticipantReward` updates, `Tree.status` update `ESTABLISHED` / `MATURED`, and schedules `SURVIVAL_90D` / `SURVIVAL_365D` window timestamps)
  - `lib/trees/rules/dispute-panel.ts`:
    - `evaluateDisputePanelVote(input: { votes: readonly ("AGREED" | "DECLINED")[]; newVote: "AGREED" | "DECLINED"; localBountyTotalPi: number | null }): { action: "pending" } | { action: "auto_resolve"; resolution: "AGREED" | "DECLINED" } | { action: "escalate_admin"; reason: "panel_split" | "high_value_bounty" }`
  - `lib/trees/rules/lifecycle.ts`: updated `evaluateTreeReportEligibility` accepting `ESTABLISHED` and `MATURED` trees with at least one verified milestone, allowing repeat reporting after a `DECLINED` report while rejecting any Tree with a `PENDING` report (`already_reported`).

- [ ] **Step 1: Write failing unit tests in `lib/trees/__tests__/rules-v2-dmrv.test.ts`**
  Include assertions pinning **Review Focus #2, #3, #5**:
  - `checkPhysicalProximity`: `149.9 m` passes, `150.1 m` fails with `outside_physical_radius`.
  - `evaluateCollusionGuards`: blocks direct referrer, direct referee, and `pairwiseCount30d === 3`; allows `pairwiseCount30d === 2`.
  - `computeTrustTier`: verifies all 5 tiers including `STEWARD` (`score >= 75`, `>= 5` accurate verifications OR `>= 3` verified trees, `>= 85%` accuracy, `>= 14d` age, not suspended) and `GUARDIAN` (`>= 90`, `>= 15`, `>= 92%`, `>= 30d`), and verifies active `stewardSuspendedUntil > now` demotes Jury eligibility to `PLANTER`.
  - `evaluateHoneypotOutcome`: 1st fail in 30d (`recentFails30d: 0`) applies `-15` score, `suspendUntil: null`; 2nd fail (`recentFails30d: 1`) sets `suspendUntil = now + 30 days`.
  - `checkMilestoneQuorum`: `OPEN_LOCAL` resolves at `2-0` or `2-1`; `OPEN_JURY` carrying `1` prior local `true` vote resolves `true` after `2` Steward `true` votes (`3-0`), and resolves `false` after `3` Steward `false` votes (`1-3`).
  - `evaluateDisputePanelVote`: `3-of-3` unanimous on non-bounty or `< 5 Pi` bounty → `auto_resolve`; `3-of-3` unanimous on `totalBounty === 5` Pi → `escalate_admin ("high_value_bounty")`; `2-1` split → `escalate_admin ("panel_split")`.
  - `evaluateTreeReportEligibility`: allows outsider report on `ESTABLISHED` tree with prior `DECLINED` report; rejects when any `PENDING` report exists.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/rules-v2-dmrv.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `trust.ts`, `milestones.ts`, `dispute-panel.ts`, and update `lifecycle.ts`, `settlement.ts`, `notices.ts`, `types/*`**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/trees; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees/types lib/trees/rules lib/trees/__tests__/rules-v2-dmrv.test.ts
  git commit -m "feat(trees): add v2 trust tier, anti-collusion, milestone quorum, and dispute panel rules"
  ```

---

### Task 5: v2 Milestone Lifecycle, Blind Local Verification, Opaque Steward Jury + Honeypots, Crons, & R1→R2 Bridge (`lib/trees/` + `lib/queries/` + `lib/payments/`)

**Files:**
- Modify: `lib/trees/core.ts`
- Modify: `lib/trees/workers.ts`
- Modify: `lib/trees/adapters/lifecycle-store.ts`
- Modify: `lib/trees/adapters/lifecycle-evidence.ts`
- Create: `lib/trees/adapters/jury-store.ts`
- Modify: `lib/trees/adapters/policing-store.ts`
- Modify: `lib/trees/adapters/workers-store.ts`
- Modify: `lib/trees/adapters/index.ts`
- Modify: `lib/trees/index.ts`
- Modify: `lib/trees/testing/` (in-memory stores for milestones, jury, honeypots, dispute panel)
- Modify: `lib/queries/trees.ts` (strip `verifications[].treeIsAuthentic` from `queryNearbyTree`; map `ESTABLISHED | MATURED` verified filter & milestone badge; update `queryTreeForReport` to `ESTABLISHED | MATURED` + pending-report check)
- Modify: `lib/payments/adapters/prisma-payouts.ts` (R1 bridge: include `ESTABLISHED` trees and `MilestoneVerification` in `eligibleAuthTrees` without synthetic `TreeVerification` dual-writes)
- Create: `inngest/functions/trees/escalate-unverified-milestones.ts`
- Create: `inngest/functions/trees/open-survival-windows.ts`
- Create: `inngest/functions/trees/expire-stale-jury-assignments.ts`
- Create: `inngest/functions/trees/expire-ai-rejected.ts`
- Modify: `app/api/inngest/route.ts` (register all 4 new cron functions)
- Test: `lib/trees/__tests__/core-v2-milestones.test.ts`
- Test: `lib/trees/__tests__/core-v2-jury-and-panel.test.ts`
- Test: `lib/trees/__tests__/workers-v2-crons.test.ts`
- Test: `lib/payments/__tests__/adapters-prisma-payouts.test.ts` (add bridge eligibility assertion)

**Interfaces:**
- Consumes: Task 1 schema & config, Task 2 `mediaStorage.inspectAndValidateUpload`, Task 3 `treeVisionScreener`, Task 4 pure rules.
- Produces (`TreeLifecycle`, `TreePolicing`, `TreeWorkers`):
  - `treeLifecycle.createTree(caller, { latitude, longitude, speciesName?, localBountyId? })` — enforces daily Trust Tier cap + effective stake + creates `Tree` & `TreeMilestone (PLANTING, AWAITING_EVIDENCE)`.
  - `treeLifecycle.submitMilestoneEvidence(caller, { milestoneId, url, type, handle?, capturedLat, capturedLng, capturedAt })` — enforces `<= 150 m` GPS on `SURVIVAL_90D`/`SURVIVAL_365D`, runs `pHash` Postgres `bit_count` duplicate gate (`<= 6`) + EXIF check, allows `1` free re-upload if `AI_REJECTED` within `48h` (`aiReuploadUsed`), transitions to `AI_SCREENING` & emits `tree/milestone.screen`.
  - `treeLifecycle.contestAiRejection(caller, { milestoneId, reason })` — debits `1` Policing Point, moves `AI_REJECTED → OPEN_JURY`.
  - `treeLifecycle.submitLocalVerification(caller, { milestoneId, latitude, longitude, isAuthentic, mediaUrl, mediaHandle, capturedLat, capturedLng, capturedAt, additionalInfo?, videoUrl? })` — server-side `<= 150 m` check, distinct `pHash (> 10)` fresh photo check, anti-collusion checks, atomic `2-of-3` settlement + Trust/Bridge reward settlement.
  - `treeLifecycle.claimNextJuryAssignment(caller)` → `TreeResult<{ assignmentId: string; stage: MilestoneStage; expiresAt: Date; mediaUrls: string[]; priorMediaUrls: string[]; latitude: number; longitude: number; exifStatus: ExifStatus; aiSummary: string | null }>` (ZERO `isHoneypot`, ZERO planter username, ZERO prior votes!).
  - `treeLifecycle.submitJuryVote(caller, { assignmentId, isAuthentic, notes? })` — scores Honeypot silently OR settles real `OPEN_JURY` `3-of-5` quorum atomically.
  - `treePolicing.claimNextDisputePanelAssignment(caller)` & `treePolicing.submitDisputePanelVote(caller, { reportId, vote, notes })` — `3-of-3` auto-resolve (if `< 5 Pi` bounty) or escalate to Admin (`escalatedToAdmin: true`).
  - `treeWorkers`: `screenMilestone(milestoneId, steps)`, `escalateUnverifiedMilestones(steps)`, `openSurvivalWindows(steps)` (explicitly filtering `legacyGrandfathered: false`!), `expireStaleJuryAssignments(steps)`, `expireAiRejectedMilestones(steps)`.

- [ ] **Step 1: Write failing integration tests across `core-v2-milestones.test.ts`, `core-v2-jury-and-panel.test.ts`, `workers-v2-crons.test.ts`, and `adapters-prisma-payouts.test.ts`**
  Pin every Review Focus invariant:
  - `submitLocalVerification` rejects `160 m` GPS, rejects `pHash` within Hamming `<= 10` of planter photo, rejects direct referrer, rejects 4th verification of same planter in 30 days, and settles atomically on 2nd matching vote.
  - `queryNearbyTree` returns zero `verifications` verdicts.
  - `claimNextJuryAssignment` DTO has no `isHoneypot` / `planter` keys; `submitJuryVote` suspends steward for 30 days on 2nd Honeypot failure in 30 days and rejects subsequent claims.
  - `screenMilestone` moves `REJECT >= 0.85` → `AI_REJECTED` (allowing 1 free re-upload inside `48h`, rejecting 2nd re-upload, expiring to `VERIFIED_FAKE` after `48h`) and fails-open to `OPEN_LOCAL` on AI provider error.
  - `openSurvivalWindows` creates `SURVIVAL_90D` at Day 75 for v2 `ESTABLISHED` trees, skips `legacyGrandfathered: true` trees (Option 1), and marks overdue `SURVIVAL_90D` past Day 120 as `EXPIRED_DEAD` while preserving Day-0 rewards.
  - `escalateUnverifiedMilestones` escalates `OPEN_LOCAL > 7d` to `OPEN_JURY` preserving 1 prior local vote; `EXPIRED_UNRESOLVED` at 90d refunds planter stake.
  - `submitDisputePanelVote` auto-resolves on 3-of-3 unanimous (`resolver: "DISPUTE_PANEL"`) and escalates on 2-1 split or `totalBounty >= 5 Pi`.
  - `prisma-payouts.ts` bridge test confirms a User who only verified via R1 `MilestoneVerification` passes `eligibleAuthTrees > 0`.

- [ ] **Step 2: Run tests to verify RED**
  Run: `pnpm test lib/trees lib/payments/__tests__/adapters-prisma-payouts.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement core methods, Prisma `Serializable` adapters (including Postgres `bit_count` `pHash` query), Inngest workers/crons, `lib/queries/trees.ts`, and `lib/payments/adapters/prisma-payouts.ts` bridge**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees lib/queries/trees.ts lib/payments/adapters/prisma-payouts.ts lib/payments/__tests__/adapters-prisma-payouts.test.ts inngest/functions/trees app/api/inngest/route.ts
  git commit -m "feat(trees): implement v2 milestones, blind local/jury verification, dispute panel, and r1 bridge"
  ```

---

### Task 6: R1 Cutover Backfill Script, Server Actions, Pi Browser UI (`capture="environment"`), & Full Verification

**Files:**
- Create: `scripts/migrate-r1-verification.ts` (idempotent R1 cutover script: drains `VERIFIED`, backfills `PLANTED → AWAITING_EVIDENCE`, `LISTED`/`VERIFYING → OPEN_LOCAL` + copies legacy `TreeVerification` rows into `MilestoneVerification`, backfills legacy `MATURED && isAuthentic` as `legacyGrandfathered: true` `"Legacy Verified"`, seeds `User.trustScore` & `trustTier`)
- Create: `actions/tree/submit-milestone-evidence.ts`
- Create: `actions/tree/contest-ai-rejection.ts`
- Create: `actions/tree/submit-local-verification.ts`
- Create: `actions/tree/jury.ts` (`claimJuryAssignment`, `submitJuryVote`)
- Create: `actions/tree/dispute-panel.ts` (`claimDisputeCase`, `submitDisputeVote`)
- Modify: `lib/validations/tree.ts`
- Modify: `app/app/tree/[treeId]/_component/cloudinary-button.tsx` (native `capture="environment"` live camera flow, `8 MB` upload limit, shutter GPS + timestamp capture)
- Modify: `app/app/tree/[treeId]/page.tsx` & `_component/tree-info-card.tsx` (3-stage milestone timeline `Planted → 90-Day → 1-Year`, survival check-in CTA when window is open, AI rejection re-upload/contest UI, `Legacy Verified` badge)
- Modify: `app/app/(geo-needed)/verify-tree/_components/verify-tree-client.tsx` & `verify-tree-form.tsx` (remove Tree Code input, add live `150 m` proximity indicator + mandatory camera photo capture; add `Steward Jury` and `Dispute Panel` tabs gated by Trust Tier)
- Modify: `app/app/(geo-needed)/trees/` & public `/trees` badge rendering (`Legacy Verified`, `Planted`, `90-Day Proven`, `1-Year Proven`)
- Test: `scripts/__tests__/migrate-r1-verification.test.ts`

**Interfaces:**
- Consumes: Task 5 `treeLifecycle`, `treePolicing`, `lib/queries/trees.ts`.
- Produces: Static `"use server"` actions for all v2 verification flows, idempotent R1 backfill CLI (`pnpm exec tsx scripts/migrate-r1-verification.ts --dry-run`), and mobile-first Pi Browser camera/Jury/Dispute UI obeying [DESIGN.md](../../../DESIGN.md).

- [ ] **Step 1: Write failing backfill idempotency tests in `scripts/__tests__/migrate-r1-verification.test.ts`**
  Assert running the backfill helper twice on mixed fixtures (`PLANTED`, `LISTED`, `VERIFYING` with 1 legacy vote, `MATURED` authentic, `MATURED` fake) produces exact single `TreeMilestone` rows, preserves the legacy vote in `MilestoneVerification`, sets `legacyGrandfathered: true` ONLY on `MATURED` authentic trees, seeds `trustScore` clamped `20..85`, and is 100% idempotent on repeat run.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test scripts/__tests__/migrate-r1-verification.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `scripts/migrate-r1-verification.ts`, Server Actions, validation schemas, and Pi Browser mobile-first UI updates**
  Follow [DESIGN.md](../../../DESIGN.md) strictly (no emojis as UI icons, no eyebrow kickers, crisp `lucide-react` icons, light/dark mode parity, 44px touch targets).

- [ ] **Step 4: Run full verification suite (including production Next.js build)**
  Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }`
  Expected: All 4 commands PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add scripts actions/tree lib/validations/tree.ts app/app app/(marketing)/trees components
  git commit -m "feat(r1): add r1 backfill script, server actions, and pi browser dmrv verification ui"
  ```
