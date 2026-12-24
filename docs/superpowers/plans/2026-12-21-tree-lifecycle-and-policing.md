# Tree Lifecycle & Policing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate all Tree lifecycle mutations, verification settlement, evidence gating/cleanup, report policing, and tree Inngest workers into one deep, env-free testable `lib/trees/` module, closing all 6 verified defect classes with zero Prisma migrations.

**Architecture:** 7-file hybrid under `lib/trees/` combining `lib/payments/`'s compact layout (`types.ts`, `rules.ts`, `core.ts`, `workers.ts`, `adapters.ts`, `index.ts`, `testing.ts`) with clean `TreeLifecycle` (6 methods), `TreePolicing` (2 methods), and `TreeWorkers` (8 methods) seams, balance-free `TreeCaller` / typed `TreeAdminCaller`, pure settlement planners (`planVerificationMaturity`, `planReportResolution`), and backward-compatible event enrichment. All 7 Server Actions, 1 Cloudinary signing route, and 8 Inngest workers cross this seam; thin read-only page queries stay in place with `archivedAt: null` fixes.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7, Inngest 4 (`4.28.0`), Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-21-tree-lifecycle-and-policing-design.md](../specs/2026-12-21-tree-lifecycle-and-policing-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Zero Prisma migrations, zero dep changes, zero `.env*` access:** Do NOT modify `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, or read/modify `.env*`.
- **Untouched files:** Do NOT modify `lib/payments/**`, `actions/tree/recommend-tree.ts`, `actions/admin/reward-user.ts`, `inngest/functions/cloudinary/delete-file.ts`, or `inngest/functions/uploadthing/delete-file.ts`.
- **Zero-env seam:** `lib/trees/types.ts`, `lib/trees/rules.ts`, `lib/trees/core.ts`, `lib/trees/workers.ts`, `lib/trees/adapters.ts`, and `lib/trees/testing.ts` MUST have ZERO runtime imports of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `next/*`, `@/components/*`, or `@/lib/tree/constants`. Only `lib/trees/index.ts` wires production dependencies lazily.
- **Next.js `"use server"` compatibility:** Every file in `actions/**` MUST keep static `export async function <name>(...)` declarations (never `export const`).
- **Preserve Inngest function exports:** Keep exported names `treePlantedEvent`, `treeInfoUpdatedEvent`, `newEvidenceEvent`, `treeVerificationAddedEvent`, `treeVerificationCompleted`, `treeReportedEvent`, `reportResolvedEvent`, and `archiveOutdatedTrees` so `app/api/inngest/route.ts` continues serving them unchanged.
- **Inngest v4 2-arg `step.sendEvent`:** Always call `step.sendEvent(stepId, { id, name, data })` with deterministic IDs from `buildTreeEventId`.
- **Routing policy:** Follow [AGENTS.md](../../../AGENTS.md): `opencode-go/deepseek-v4.1-flash` (`high`) for implementation; `opencode-go/glm-5.3` (`high`) heavy and `opencode-go/kimi-k3.1-pro` (`high`) alternate reviews; `opencode-go/glm-5.3-flash` for targeted re-reviews; never use `glm-5.4`; escalate to Antigravity `gemini-helium` / `claude-sonnet-5-5` only on blockers.
- **Windows PowerShell 5.1:** Use `;` and check `$LASTEXITCODE` (never `&&`/`||`).
- **Verification before claiming any task done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` (plus `pnpm build` on Task 5).
- **Branch:** Execute on `refactor/tree-lifecycle-and-policing` off `develop`; never commit to `main`.

## Review Focus

1. **Orphan Cloudinary deletion abuse vs race cleanup:** `addTreeEvidence` emits `cloudinary/file.delete` ONLY when verified `tree.planterId === caller.id` is rejected for `max_evidence_reached` or `tree_not_editable` with `type === "IMAGE"` and a non-empty `handle` — never on `duplicate_evidence` (`P2002`), `forbidden`, or `not_found` (pinned in Tasks 2, 4).
2. **Concurrent verification, code-suffix bypass, & rollback on `P2002` media URL:** `submitVerification` requires trimmed exact 6-char suffix or full UUID (case-insensitive), debits `minVerifierPoints (3)` atomically inside a `Serializable` tx with `P2034` retry, rolls back the debit and tree status if optional verification `Media` insert hits `P2002`, and emits `tree/verification.completed` only when quorum completes (pinned in Tasks 1, 2, 4).
3. **Report resolution idempotency, balance clamping, & bounty claim guards:** `resolveReport` locks `status: "PENDING"` atomically inside a `Serializable` tx (preventing double-resolution), clamps **Ecosystem Points** penalties and `ParticipantReward` counts at `>= 0`, skips `ParticipantReward` changes when `isClaimed === true` or row is absent on decrement, maintains `Tree.rewardClaimed` and `TreeVerification.rewardClaimed`, and writes `AdminLogAction` in the same tx (pinned in Tasks 1, 2, 4).
4. **Post-flip `tree/report.resolved` copy, legacy payload fallback, `MATURED` verification notice, & repeat-edit dedup:** `notifyReportResolved` uses `treeWasAuthentic` when enriched and inverts post-flip `tree.isAuthentic` only when `resolution === "AGREED"` on legacy fallback payloads; `notifyVerificationAdded` still sends Telegram notice if the tree already progressed to `MATURED`; `buildTreeEventId.infoUpdated(treeId, updatedAt)` keys by ISO timestamp so subsequent edits are not suppressed (pinned in Tasks 1, 2, 3).
5. **Archive exclusion of `PENDING` reports & `archivedAt: null` everywhere:** `archiveOutdated` never archives a fake **Tree** with a `PENDING` **Tree Report**; every mutable tree action plus `findNearbyTree`, `getTreeCode`, and `sign-cloudinary-params` enforces `archivedAt: null` (pinned in Tasks 2, 3, 4, 5).

---

### Task 1: Env-Free Types, Pure Tree/Policing Rules, & Legacy Rule Cleanup

**Files:**
- Create: `lib/trees/types.ts`
- Create: `lib/trees/rules.ts`
- Modify: `lib/tree/constants.ts`
- Modify: `lib/tree/utils.ts`
- Modify: `app/app/tree/[treeId]/_component/tree-info-card.tsx`
- Modify: `app/app/tree/[treeId]/report/_components/report-form-container.tsx`
- Modify: `actions/tree/submit-verification.ts` (update `checkVerificationComplete` import only)
- Modify: `inngest/functions/trees/new-verification.ts` (update `isTreeVerficationEnded` import/name only)
- Delete: `lib/tree/is-verification-complete.ts`
- Delete: `app/app/tree/[treeId]/report/authorization.ts`
- Delete: `lib/tree/__tests__/is-verification-complete.test.ts`
- Delete: `lib/tree/__tests__/report-authorization.test.ts`
- Test: `lib/trees/__tests__/rules.test.ts`

**Interfaces:**
- Consumes: `@/config/rules` (`getVerificationQuorum`, `treeLogicConfig`, `localBountyLogicConfig`, `MIN_POLICING_POINTS`, `POLICING_REWARDS`, `PLANTER_ECOSYSTEM_REWARD`, `VERIFIER_ECOSYSTEM_REWARD`, `MONTHS_BEFORE_TREES_ARCHIVE`), `@/lib/utils` (`calculateDistance`), `import type` from `@/generated/prisma/enums` (`MediaType`, `TreeReportStatus`, `TreeStatus`), `import type` from `@/lib/auth/core` (`Caller`).
- Produces (`lib/trees/types.ts`):
  - `TreeCaller = Readonly<Pick<Caller, "id" | "username">>` (deliberately omits stale `points` / `policingPoints`)
  - `TreeAdminCaller = TreeCaller & { readonly isAdmin: true }`
  - `TreeStatus`, `EditableTreeStatus = "PLANTED" | "LISTED"`, `VerifiableTreeStatus = "LISTED" | "VERIFYING"`
  - `TreeFailureCode = "not_found" | "forbidden" | "bounty_not_eligible" | "tree_not_editable" | "max_evidence_reached" | "duplicate_evidence" | "insufficient_points" | "wrong_tree_code" | "self_verification" | "already_verified" | "verification_closed" | "insufficient_policing_points" | "already_reported" | "report_not_pending" | "provider_unavailable"`
  - `TreeFailure = Readonly<{ ok: false; failure: TreeFailureCode; status: 400 | 403 | 404 | 409 | 503; message: string; retryable?: boolean }>`
  - `TreeResult<T> = ({ readonly ok: true } & T) | TreeFailure`
  - `TreePortName = "store" | "events"`, `TreePortError extends Error` (`port`, `reason: "not_found" | "conflict" | "duplicate" | "unavailable"`)
  - `TreeConfig = Readonly<{ appUrl: string; siteName: string }>`
  - `TreeEvent` (discriminated union matching `inngest/client.ts` events for `tree/tree.planted`, `tree/info.updated`, `tree/evidence.added`, `tree/verification.added`, `tree/verification.completed`, `tree/tree.reported`, `tree/report.resolved`, `cloudinary/file.delete`, `uploadthing/file.delete`, `notifications/telegram.post`, every variant carrying `readonly id: string`)
  - `TreeStepPort = Readonly<{ run<T>(id: string, fn: () => Promise<T>): Promise<T>; emit(stepId: string, event: TreeEvent): Promise<void> }>`
  - `TreeEventPort = Readonly<{ send(event: TreeEvent): Promise<void> }>`
  - Decision/snapshot types: `ReportableTree`, `Reporter`, `TreeReportAuthorization`, `EvidenceAuthSnapshot`, `VerificationSubmissionSnapshot`, `VerificationMaturitySnapshot`, `VerificationMaturityPlan`, `ReportResolutionSnapshot`, `ReportResolutionPlan`, `UserPointAdjustment`, `BountyRewardAdjustment`, `VerifierClaimUpdate`, `AdminLogEntry`
  - Store ports: `TreeLifecycleStorePort`, `TreePolicingStorePort`, `TreeWorkerStorePort`, `TreeStores`
  - Module interfaces: `TreeLifecycle`, `TreePolicing`, `TreeWorkers`, `TreeDeps`
- Produces (`lib/trees/rules.ts`):
  - `EDITABLE_TREE_STATUSES = ["PLANTED", "LISTED"] as const`
  - `VERIFIABLE_TREE_STATUSES = ["LISTED", "VERIFYING"] as const`
  - `isTreeVerificationEnded(status: TreeStatus): boolean` (`VERIFIED`, `PLANTERS_PAID`, `VERIFIERS_PAID`, `MATURED`)
  - `matchesTreeCode(storedCode: string, submittedCode: string): boolean` (trimmed, exact 6-char suffix or full UUID, case-insensitive)
  - `checkVerificationComplete(submissions: readonly boolean[], newSubmission: boolean, policy?: { maxVerifications?: number }): { status: "complete"; result: boolean } | { status: "incomplete" }`
  - `getTreeEvidenceAuthorization(snapshot: EvidenceAuthSnapshot | null, callerId: string): TreeResult<{ treeId: string }>` (precedence: `not_found` → `forbidden` → `tree_not_editable` → `max_evidence_reached`)
  - `evaluateTreeReportEligibility(tree: (ReportableTree & { status?: TreeStatus; archivedAt?: Date | null }) | null, user: Reporter): { ok: true; kind: "outsider_report" | "planter_contest" } | TreeFailure`
  - `getTreeReportAuthorization(tree: ReportableTree, user: Reporter): TreeReportAuthorization` (exact UI precedence and denial strings)
  - `planVerificationMaturity(snapshot: VerificationMaturitySnapshot): VerificationMaturityPlan | null` (returns `null` when `status !== "VERIFIED"`; authentic credits planter `+PLANTER_ECOSYSTEM_REWARD` & sets `treeRewardClaimed: true` + bounty `treesPlanted + 1` if `!isClaimed`; winning verifiers get `+VERIFIER_ECOSYSTEM_REWARD`, `rewardClaimed: true`, bounty `treesVerified + 1` if `!isClaimed`)
  - `planReportResolution(snapshot: ReportResolutionSnapshot, resolution: "AGREED" | "DECLINED", adminUsername: string, notes: string, now: Date): ReportResolutionPlan` (all 4 branches using pre-flip `snapshot.tree.isAuthentic`, clamping user points and bounty counts `>= 0`, skipping bounty changes when `isClaimed === true` or row missing on decrement, always including `adminLog`)
  - `buildTreeEventId`: `treePlanted(treeId)`, `infoUpdated(treeId, updatedAt)`, `evidenceAdded(evidenceId)`, `verificationAdded(verificationId)`, `verificationCompleted(treeId)`, `treeReported(reportId)`, `reportResolved(reportId)`, `deleteCloudinary(handle)`, `deleteUploadthing(handle)`, and `tg.*` for each of the 7 notification types
  - Telegram HTML formatters: `formatTreePlantedNotice`, `formatTreeInfoUpdatedNotice`, `formatEvidenceAddedNotice`, `formatVerificationAddedNotice`, `formatTreeMaturedNotice`, `formatTreeReportedNotice`, `formatReportResolvedNotice`

- [ ] **Step 1: Write failing unit tests in `lib/trees/__tests__/rules.test.ts`**
  Cover:
  1. Port all existing assertions from `is-verification-complete.test.ts` (including no-mutation and 1–1 / 2–2 / overflow tie cases) and `report-authorization.test.ts` (exact precedence & denial copy).
  2. `matchesTreeCode`: accepts trimmed exact last 6 chars (any case) and full UUID (any case); rejects empty, whitespace-only, 1–5 char suffix, 7-char partial suffix, wrong char.
  3. `getTreeEvidenceAuthorization`: rejects missing (`404`), non-planter (`403`), archived (`409 tree_not_editable`), `VERIFYING` (`409 tree_not_editable`), `mediaCount >= 2` (`409 max_evidence_reached`); allows `PLANTED`/`LISTED` with `< 2`.
  4. `evaluateTreeReportEligibility`: rejects non-`MATURED` and `archivedAt !== null`, distinguishes `outsider_report` vs `planter_contest`, returns typed `TreeFailure`.
  5. `planVerificationMaturity`: returns `null` if not `VERIFIED`; authentic tree credits planter `+30`, winning verifiers `+6`, marks `treeRewardClaimed: true` and winning verifier flags `true`, skips bounty increments where `isClaimed === true`; fake tree skips planter reward and sets `treeRewardClaimed: false` while rewarding `false` verifiers `+6`.
  6. `planReportResolution`:
     - `DECLINED` + `REAL`: no tree/point/bounty change, writes `adminLog`.
     - `DECLINED` + `FAKE`: sets `archivedAt = now`, no point/bounty change, writes `adminLog`.
     - `AGREED` + `FAKE`: sets `isAuthentic: true`, `archivedAt: null`, `treeRewardClaimed: true`, planter `+30` eco / `+1` policing / bounty `+1` (if `!isClaimed`), `true` verifiers `+6` / `rewardClaimed: true` / bounty `+1`, `false` verifiers `-6` clamped `>= 0` (e.g. `2 → 0`) / `rewardClaimed: false` / bounty `-1` only if row exists and `!isClaimed` (clamped `>= 0`), writes `adminLog`.
     - `AGREED` + `REAL`: sets `isAuthentic: false`, `archivedAt: now`, `treeRewardClaimed: false`, reporter `+2` policing, planter `-30` clamped `>= 0` (e.g. `10 → 0`) / bounty `-1` guarded, `false` verifiers `+6` / `rewardClaimed: true` / bounty `+1`, `true` verifiers `-6` clamped `>= 0` / `rewardClaimed: false` / bounty `-1` guarded, writes `adminLog`.
  7. `buildTreeEventId.infoUpdated(treeId, t1) !== buildTreeEventId.infoUpdated(treeId, t2)` for distinct `updatedAt`; determinism across all IDs.
  8. `formatReportResolvedNotice` renders the pre-resolution verdict accurately for all 4 combinations (`AGREED`/`DECLINED` × `treeWasAuthentic: true/false`), and `formatTreeMaturedNotice` includes evidence links and report URL only for authentic trees.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/rules.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `lib/trees/types.ts` and `lib/trees/rules.ts`, update `lib/tree/constants.ts`, `lib/tree/utils.ts`, `tree-info-card.tsx`, `report-form-container.tsx`, `actions/tree/submit-verification.ts`, `inngest/functions/trees/new-verification.ts`, and delete the 4 legacy files**
  In `lib/tree/constants.ts`, define `verificationNotStartedStatus: $Enums.TreeStatus[] = [...EDITABLE_TREE_STATUSES]` (no UI-icon import in `lib/trees/rules.ts`). In `lib/tree/utils.ts`, re-export `isTreeVerificationEnded` from `@/lib/trees/rules` (removing typo `isTreeVerficationEnded`).

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees/types.ts lib/trees/rules.ts lib/trees/__tests__/rules.test.ts lib/tree/constants.ts lib/tree/utils.ts app/app/tree/[treeId]/_component/tree-info-card.tsx app/app/tree/[treeId]/report/_components/report-form-container.tsx actions/tree/submit-verification.ts inngest/functions/trees/new-verification.ts
  git rm lib/tree/is-verification-complete.ts app/app/tree/[treeId]/report/authorization.ts lib/tree/__tests__/is-verification-complete.test.ts lib/tree/__tests__/report-authorization.test.ts
  git commit -m "feat(trees): add env-free types, pure tree/policing rules, and settlement planners"
  ```

---

### Task 2: Core `TreeLifecycle` & `TreePolicing` (`core.ts`) + In-Memory Test Harness (`testing.ts`)

**Files:**
- Create: `lib/trees/core.ts`
- Create: `lib/trees/testing.ts`
- Test: `lib/trees/__tests__/core.test.ts`

**Interfaces:**
- Consumes: `lib/trees/types.ts`, `lib/trees/rules.ts`.
- Produces (`lib/trees/core.ts`):
  - `createTreeLifecycle(deps: TreeDeps): TreeLifecycle`:
    - `createTree(caller: TreeCaller, input: { latitude: number; longitude: number; localBountyId?: string }): Promise<TreeResult<{ treeId: string }>>`
    - `editTreeInfo(caller: TreeCaller, input: { treeId: string; additionalInfo?: string }): Promise<TreeResult<{ treeId: string }>>`
    - `authorizeEvidenceUpload(caller: TreeCaller, treeId: string): Promise<TreeResult<{ treeId: string }>>`
    - `addTreeEvidence(caller: TreeCaller, input: { treeId: string; url: string; type: MediaType; handle?: string }): Promise<TreeResult<{ treeId: string; evidenceId: string }>>`
    - `deleteTreeEvidence(caller: TreeCaller, input: { evidenceId: string }): Promise<TreeResult<{ evidenceId: string }>>`
    - `submitVerification(caller: TreeCaller, input: { treeId: string; code: string; isAuthentic: boolean; additionalInfo?: string; type?: MediaType; url?: string }): Promise<TreeResult<{ verificationId: string; treeStatus: "VERIFYING" | "VERIFIED" }>>`
  - `createTreePolicing(deps: TreeDeps): TreePolicing`:
    - `createTreeReport(caller: TreeCaller, input: { treeId: string; report: string }): Promise<TreeResult<{ reportId: string }>>`
    - `resolveReport(admin: TreeAdminCaller, input: { reportId: string; resolution: "AGREED" | "DECLINED"; notes: string }): Promise<TreeResult<{ reportId: string }>>`
- Produces (`lib/trees/testing.ts`):
  - `createInMemoryTreeStores(seed?)` (full transactional rollback on throw, `P2034` injection via `failNextWithP2034()`, `P2002` duplicate media URL enforcement, `snapshot()`)
  - `createRecordingTreeEvents()` (dedups by `event.id`, tracks `sent[]`/`attempted[]`, supports `failNext(error)`)
  - `createSimulatedTreeStepPort()` (memoizes `run`/`emit` by ID, supports `failAt` crash injection & `runCounts`)
  - `createTestTreeHarness(overrides?)` returning `{ lifecycle, policing, stores, events, config, now, setNow, revalidatedPaths, eventErrors }`

- [ ] **Step 1: Write failing tests in `lib/trees/__tests__/core.test.ts`**
  Cover:
  1. `createTree`: debits `5` points atomically, returns exact newly created `treeId` even when multiple trees exist, validates active+funded `LocalBounty` radius/dates/`paymentId !== null`, emits deduplicated `tree/tree.planted`, revalidates `/app`, rejects insufficient points without emitting.
  2. `editTreeInfo`: enforces `planterId`, `archivedAt: null`, `status in [PLANTED, LISTED]`; two sequential edits with distinct `updatedAt` emit **two** distinct `tree/info.updated` event IDs.
  3. `authorizeEvidenceUpload` & `addTreeEvidence`: enforces editability/`archivedAt: null`/`< 2` cap; transitions `PLANTED → LISTED`; **Review Focus #1:** emits `cloudinary/file.delete` ONLY when verified planter's `IMAGE` with `handle` fails with `max_evidence_reached` or `tree_not_editable` — zero delete event for `duplicate_evidence`, `forbidden`, `not_found`, `VIDEO`, or missing `handle`.
  4. `deleteTreeEvidence`: deletes media, transitions `LISTED → PLANTED` only when remaining count is `0` and status is `LISTED`, rejects archived/`VERIFYING` trees, emits `uploadthing/file.delete` for `ufs.sh/f` URLs and `cloudinary/file.delete` otherwise.
  5. `submitVerification`: **Review Focus #2:** debits `3` points atomically, rejects 1–5 char suffix / self-verification / duplicate verifier / archived / `VERIFIED` tree, retries injected `P2034`, rolls back debit & status on duplicate verification `Media.url`, emits `tree/verification.added` on `VERIFYING`, and emits both `tree/verification.added` and `tree/verification.completed` on quorum completion.
  6. `createTreeReport`: uses `evaluateTreeReportEligibility` against fresh DB state, rejects archived/non-`MATURED`/already-reported/0-policing-points, retries `P2034`, atomically debits `1` policing point and emits enriched `tree/tree.reported` (`reportId`, `reporterUsername`, `treeIsAuthentic`).
  7. `resolveReport`: **Review Focus #3:** requires `PENDING` (double-resolve returns `409 report_not_pending`), retries `P2034`, applies all 4 resolution branches atomically with clamped balances, `!isClaimed`/missing bounty guards, `rewardClaimed` flags, `AdminLogAction`, and enriched `tree/report.resolved` carrying pre-flip `treeWasAuthentic`.
  8. Post-commit event emission or `revalidateApp` failure invokes `onEventError` and still returns `{ ok: true }`. Store failure returns `{ ok: false, failure: "provider_unavailable", status: 503, retryable: true }`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/core.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/trees/core.ts` and `lib/trees/testing.ts`**
  Enforce zero runtime imports of env/Prisma/Inngest/Next/UI. Use `withSerializableRetry` inside store adapters (keeping `core.ts` cleanly focused on ordering: store tx → best-effort events → best-effort revalidate → typed `TreeResult`).

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees/core.ts lib/trees/testing.ts lib/trees/__tests__/core.test.ts
  git commit -m "feat(trees): implement core TreeLifecycle, TreePolicing, and in-memory test harness"
  ```

---

### Task 3: Step-Replayed `TreeWorkers` (`workers.ts`) & Backward-Compatible Inngest Events

**Files:**
- Create: `lib/trees/workers.ts`
- Modify: `inngest/client.ts`
- Modify: `lib/trees/testing.ts` (wire `workers` into `createTestTreeHarness`)
- Test: `lib/trees/__tests__/workers.test.ts`

**Interfaces:**
- Consumes: `lib/trees/types.ts`, `lib/trees/rules.ts`, `lib/trees/testing.ts`.
- Produces (`lib/trees/workers.ts`):
  - `treeStepId`: deterministic step IDs keyed by entity ID (`treeId`, `evidenceId`, `verificationId`, `reportId`)
  - `createTreeWorkers(deps: TreeDeps): TreeWorkers`:
    - `completeVerification(treeId: string, steps: TreeStepPort): Promise<{ outcome: "matured" | "ignored" }>`
    - `archiveOutdated(steps: TreeStepPort): Promise<{ archivedCount: number }>`
    - `notifyTreePlanted(treeId: string, steps: TreeStepPort): Promise<{ sent: boolean }>`
    - `notifyTreeInfoUpdated(treeId: string, steps: TreeStepPort): Promise<{ sent: boolean }>`
    - `notifyEvidenceAdded(evidenceId: string, steps: TreeStepPort): Promise<{ sent: boolean }>`
    - `notifyVerificationAdded(verificationId: string, steps: TreeStepPort): Promise<{ sent: boolean }>`
    - `notifyTreeReported(payload, steps: TreeStepPort): Promise<{ sent: boolean }>`
    - `notifyReportResolved(payload, steps: TreeStepPort): Promise<{ sent: boolean }>`
- Modifies `inngest/client.ts` `Events`:
  - `"tree/tree.reported"`: add optional `reportId?: string; reporterUsername?: string; treeIsAuthentic?: boolean`
  - `"tree/report.resolved"`: add optional `treeId?: string; resolution?: "AGREED" | "DECLINED"; resolver?: string; treeWasAuthentic?: boolean`

- [ ] **Step 1: Write failing tests in `lib/trees/__tests__/workers.test.ts`**
  Cover:
  1. `completeVerification`: single atomic `VERIFIED → MATURED` transaction (sets `rewardClaimed`, credits planter `+30` & winning verifiers `+6`, skips `isClaimed` bounty rows), emits deterministic Telegram broadcast; replay after simulated crash at `emit` step never re-runs the DB mutation or duplicates the broadcast; returns `{ outcome: "ignored" }` on non-`VERIFIED` tree.
  2. `archiveOutdated`: **Review Focus #5:** archives `updatedAt < now - 3 months` for `PLANTED`/`LISTED` and `MATURED & !isAuthentic`, skips already archived, skips authentic matured trees, and **skips fake matured trees with a `PENDING` `TreeReport`**.
  3. `notifyTreePlanted`, `notifyTreeInfoUpdated`, `notifyEvidenceAdded`: emit expected formatted Telegram messages; return `{ sent: false }` on missing entity.
  4. `notifyVerificationAdded`: **Review Focus #4:** still sends Telegram broadcast when tree status has already moved to `MATURED` (not just `VERIFYING`/`VERIFIED`), and emits fallback `tree/verification.completed` only when status is still `VERIFIED`.
  5. `notifyTreeReported`: uses enriched payload with zero DB read; falls back to DB read when `reportId`/`reporterUsername`/`treeIsAuthentic` are absent (legacy in-flight event).
  6. `notifyReportResolved`: **Review Focus #4:** uses enriched payload (`treeWasAuthentic`) with zero DB read; on legacy payload without `treeWasAuthentic`, falls back to DB read and computes `treeWasAuthentic = resolution === "AGREED" ? !tree.isAuthentic : tree.isAuthentic`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/workers.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/trees/workers.ts`, extend `inngest/client.ts`, and expose `workers` from `createTestTreeHarness` in `lib/trees/testing.ts`**
  Keep `inngest/client.ts` env-free (zero new runtime imports).

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees/workers.ts inngest/client.ts lib/trees/testing.ts lib/trees/__tests__/workers.test.ts
  git commit -m "feat(trees): add step-replayed TreeWorkers and backward-compatible event fields"
  ```

---

### Task 4: Env-Free Production Adapters (`adapters.ts`) & Lazy Composition Root (`index.ts`)

**Files:**
- Create: `lib/trees/adapters.ts`
- Create: `lib/trees/index.ts`
- Test: `lib/trees/__tests__/adapters.test.ts`

**Interfaces:**
- Consumes: `lib/trees/types.ts`, `lib/trees/rules.ts`, `lib/trees/core.ts`, `lib/trees/workers.ts`; `index.ts` additionally consumes `@/config/site`, `@/env.mjs`, `@/inngest/client`, `@/lib/prisma`, `next/cache`.
- Produces (`lib/trees/adapters.ts`, env-free):
  - `withSerializableRetry<T>(run: () => Promise<T>, maxRetries?: number): Promise<T>` (retries Prisma `P2034` up to `maxRetries = 3`)
  - `createPrismaTreeStores(prisma: PrismaClient): TreeStores`
  - `createInngestTreeEvents(send: (event: TreeEvent) => Promise<unknown>): TreeEventPort`
  - `createInngestTreeStepPort(step: InngestStepLike): TreeStepPort` (strictly calls 2-arg `step.sendEvent(stepId, event)`)
- Produces (`lib/trees/index.ts`, lazy composition root):
  - `getTreeLifecycle()`, `getTreePolicing()`, `getTreeWorkers()`
  - `treeLifecycle`, `treePolicing`, `treeWorkers` (lazy delegating proxies)
  - `createInngestTreeStepPort` re-export

- [ ] **Step 1: Write failing tests in `lib/trees/__tests__/adapters.test.ts`**
  Cover:
  1. `withSerializableRetry`: retries `P2034` up to 3 times and succeeds; rethrows non-`P2034` immediately; rethrows after exhaustion.
  2. `createPrismaTreeStores` (with minimal mock Prisma client capturing `where`/`data`/`isolationLevel`):
     - `create` uses conditional `points: { gte: 5 }` and exact `tx.tree.create` ID.
     - `editInfo` includes `planterId`, `archivedAt: null`, `status: { in: ["PLANTED", "LISTED"] }`.
     - `addEvidence` checks `archivedAt: null` + editable status + `mediaEvidence` count `< 2`, sets `LISTED`, and maps `P2002` to `duplicate_evidence` (no cleanup flag).
     - `deleteEvidence` includes `archivedAt: null`, counts remaining, flips `LISTED → PLANTED` only with `where: { id, status: "LISTED" }` when count is `0`.
     - `submitVerification` runs `Serializable`, checks `archivedAt: null`, debits `points: { gte: 3 }`, maps `P2002` on verification media URL cleanly.
     - `completeVerification` runs `Serializable`, transitions `VERIFIED → MATURED` conditionally, sets `rewardClaimed`, updates user points and `!isClaimed` `ParticipantReward` rows.
     - `createReport` runs `Serializable`, queries `archivedAt: null`, `status: "MATURED"`, debits `policingPoints: { gte: 1 }`.
     - `resolveReport` runs `Serializable`, conditionally updates `treeReport` with `where: { id, status: "PENDING" }`, clamps decrements against fresh DB balance, guards missing/`isClaimed` `ParticipantReward`, creates `AdminLogAction` in the same tx.
     - `archiveOutdated` includes `report: { none: { status: "PENDING" } }` (or Prisma 1-to-1 relation `OR: [{ report: { is: null } }, { report: { is: { status: { not: "PENDING" } } } }]`).
  3. `createInngestTreeStepPort`: invokes 2-arg `step.sendEvent(stepId, event)` verbatim.
  4. **Zero-env isolation:** dynamically importing `lib/trees/{types,rules,core,workers,adapters,testing}` succeeds with no `@/env.mjs` / `@/lib/prisma` / `@/inngest/client` / `next/cache` / `@/lib/tree/constants` runtime imports (verify by source scan inside the test, matching `config/__tests__/env-isolation.test.ts`).

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/adapters.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/trees/adapters.ts` and `lib/trees/index.ts`**
  Double-check Prisma 1-to-1 optional relation filter syntax for `Tree.report` (`TreeReport?`): use `{ OR: [{ report: { is: null } }, { report: { is: { status: { not: "PENDING" } } } }] }` so Prisma accepts it strictly. Confirm `index.ts` reads `env.NEXT_PUBLIC_PINET_URL` and `siteConfig.name` lazily inside `getTreeDeps()`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees/adapters.ts lib/trees/index.ts lib/trees/__tests__/adapters.test.ts
  git commit -m "feat(trees): add env-free Prisma/Inngest adapters and lazy composition root"
  ```

---

### Task 5: Migrate Actions, HTTP Routes, Inngest Workers, Read Guards, UI Copy & Regression Tests

**Files:**
- Modify: `actions/tree/create-tree.ts`
- Modify: `actions/tree/edit-tree-info.ts`
- Modify: `actions/tree/add-evidence.ts`
- Modify: `actions/tree/delete-evidence.ts`
- Modify: `actions/tree/submit-verification.ts`
- Modify: `actions/tree/create-tree-report.ts`
- Modify: `actions/admin/resolve-report.ts`
- Modify: `inngest/functions/trees/tree-planted.ts`
- Modify: `inngest/functions/trees/info-updated.ts`
- Modify: `inngest/functions/trees/new-evidence.ts`
- Modify: `inngest/functions/trees/new-verification.ts`
- Modify: `inngest/functions/trees/verification-completed.ts`
- Modify: `inngest/functions/trees/new-report.ts`
- Modify: `inngest/functions/trees/report-resolved.ts`
- Modify: `inngest/functions/trees/archive-outdated-trees.ts`
- Modify: `app/api/sign-cloudinary-params/route.ts`
- Modify: `app/api/trees/[treeId]/code/route.ts`
- Modify: `lib/tree/services.ts`
- Modify: `lib/validations/tree.ts`
- Modify: `app/app/reports/[id]/_components/resolution-form-container.tsx`
- Modify: `lib/auth/__tests__/action-atomic-debit.test.ts`
- Modify: `lib/auth/__tests__/admin-and-action-regression.test.ts`
- Delete: `inngest/utils/update-verfier-points.ts`
- Create: `lib/trees/__tests__/wiring.test.ts`

**Interfaces:**
- Consumes: `lib/trees/index.ts` (`treeLifecycle`, `treePolicing`, `treeWorkers`, `createInngestTreeStepPort`), `lib/auth` (`requireCaller`, `withCaller`).
- Preserves: exact public return shapes of all 7 Server Actions (`{ success: true, treeId }` / `{ success: true, updatedTreeId }` / `{ success: true, treeId: evidenceId }` on `addTreeEvidence` — preserving existing UI contract! / `{ success: true, evidenceId }` / `{ success: true, verificationId }` / `{ success: true }` on report create & resolve / `{ success: false, error }`), exact HTTP status codes on `sign-cloudinary-params`, and all 8 exported Inngest functions.

- [ ] **Step 1: Write failing wiring & regression tests in `lib/trees/__tests__/wiring.test.ts` and update the 2 `lib/auth/__tests__/*` tests**
  In `wiring.test.ts`:
  - Verify all 7 actions remain static `export async function` declarations calling `requireCaller` (`requireAdmin: true` on `resolveReport`) and delegating directly to `treeLifecycle` / `treePolicing` with zero direct `prisma.` or `inngest.` calls.
  - Verify `sign-cloudinary-params` delegates its gate to `treeLifecycle.authorizeEvidenceUpload(caller, treeId)` before signing and preserves `400`/`403` error shapes.
  - Verify all 8 `inngest/functions/trees/*.ts` workers keep their exact export names and delegate to `treeWorkers.*` with zero direct `prisma.` calls.
  - Verify `lib/tree/services.ts#findNearbyTree` and `app/api/trees/[treeId]/code/route.ts` filter `archivedAt: null`, `lib/validations/tree.ts` uses `import type` for `lib/tree/services.ts`, `inngest/utils/update-verfier-points.ts` does not exist, and `resolution-form-container.tsx` no longer mentions `+ penalty`.
  In `lib/auth/__tests__/action-atomic-debit.test.ts`: remove `createTree` from the direct `prisma.user.update` mock matrix (keeping `createBounty` and `recommendTree` intact — `createTree` atomic debit is now pinned in `lib/trees/__tests__/core.test.ts` and `adapters.test.ts`).
  In `lib/auth/__tests__/admin-and-action-regression.test.ts`: remove `actions/tree/create-tree.ts` from the regex assertion for direct `prisma.user.update` inside `actions/`, keeping `create-bounty.ts` and `recommend-tree.ts`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/wiring.test.ts lib/auth/__tests__/action-atomic-debit.test.ts lib/auth/__tests__/admin-and-action-regression.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Migrate all 7 actions, 8 workers, 2 HTTP routes, `lib/tree/services.ts`, `lib/validations/tree.ts`, `resolution-form-container.tsx`, and delete `inngest/utils/update-verfier-points.ts`**
  Notes:
  - Preserve `addTreeEvidence` returning `{ success: true, treeId: result.evidenceId }` (matches existing action return contract).
  - Add `idempotency: "event.data.treeId"` on `treeVerificationCompleted`, `idempotency: "event.data.reportId"` on `treeReportedEvent` and `reportResolvedEvent` only where the event field is guaranteed present — since `reportId` is optional on legacy `tree/tree.reported`, omit function-level `idempotency` there (step/event IDs already deduplicate!). Use `idempotency: "event.data.treeId"` on `treeVerificationCompleted` and `idempotency: "event.data.reportId"` on `reportResolvedEvent`.
  - In `lib/validations/tree.ts`, change `import { findNearbyTree, getTreesAwaitingVerification } from "../tree/services";` to `import type { ... }`.

- [ ] **Step 4: Run full verification suite (fresh)**
  Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }`
  Expected: ALL pass, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add actions/tree actions/admin/resolve-report.ts inngest/functions/trees app/api/sign-cloudinary-params/route.ts app/api/trees/[treeId]/code/route.ts lib/tree/services.ts lib/validations/tree.ts app/app/reports/[id]/_components/resolution-form-container.tsx lib/auth/__tests__/action-atomic-debit.test.ts lib/auth/__tests__/admin-and-action-regression.test.ts lib/trees/__tests__/wiring.test.ts
  git rm inngest/utils/update-verfier-points.ts
  git commit -m "refactor(trees): migrate tree actions, routes, workers, and read guards to lib/trees"
  ```
