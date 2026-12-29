# Slice 3 — Tree Lifecycle & Policing Tightening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve planting authenticity when survival milestones fail/expire with explicit badges, wire explicit `TreeReport.milestoneId` targeting and target-milestone resolution, freeze all actions on `FLAGGED` trees, harden Dispute Panels with persisted `DisputePanelAssignment` leases, collusion guards, blinding, and policing-point fallback parity, harden Steward Jury with `rejectedAt`, `contestReason`, vote eligibility re-checks, blinding, randomized honeypots, lease release, and blind nearby verification, and tighten public/owner visibility, video evidence locking, delete/signing parity, dynamic quorum display, small hygiene, and docs.

**Architecture:** Zero-migration Slice 3 building on Slice 1's consolidated schema (`TreeMilestone.contestReason`, `TreeMilestone.rejectedAt`, `DisputePanelAssignment`, relations on `TreeReport` and `User`). Hardens `lib/trees/` (`types/`, `rules/`, `core.ts`, `adapters/`, `testing/`), `lib/queries/{trees,reports,types}.ts`, `lib/validations/tree.ts`, `actions/tree/`, `lib/app/status-mappers.ts`, `lib/trees/map-utils.ts`, tree/verify/report/my-trees/public-trees UI components, and `content/docs/{policing-and-disputes,verification-and-survival}.mdx`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7 (multi-file schema, PostgreSQL 13.4+), Inngest 4, Vitest, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-28-core-domain-tightening-design.md](../specs/2026-12-28-core-domain-tightening-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Branch:** Create `fix/tighten-tree-lifecycle-policing` off `develop` (`5211bc6`). Never commit to `develop`, never touch `main`, never push to `origin`.
- **Zero schema/deps/secrets edits:** All required Prisma columns/tables (`TreeMilestone.contestReason`, `TreeMilestone.rejectedAt`, `DisputePanelAssignment`, relations on `TreeReport` and `User`) already landed in `20261228190000_tighten_core_domains`. Do **NOT** edit `prisma/schema/**`, `prisma/migrations/**`, `package.json`, `pnpm-lock.yaml`, or `.env*`, and do **NOT** run `prisma migrate deploy` or any DB write.
- **Keep `STRIPPED` EXIF allowed:** Intentional Pi Browser inclusivity constraint; do not change EXIF policy.
- **Shell:** Windows PowerShell 5.1 (`;` + `$LASTEXITCODE` checks; never `&&` or `||`). Run bash SDD scripts with `& 'C:\Program Files\Git\bin\bash.exe'`. Note: when searching paths containing `[treeId]` in PowerShell, pipe `Get-ChildItem ... | Select-String` instead of passing bracketed paths to `-Path`.
- **Env-free seams:** Keep `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/trees/{types,rules,core,workers,adapters,testing}`, and `lib/queries/{trees,reports,types,rules}` free of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, and `next/*`.
- **UI rules:** Obey `DESIGN.md` (no eyebrows/kickers above headings, no emoji icons, `lucide-react`, `tabular-nums`, `min-h-11` touch targets).
- **Regression traps to preserve:** Do NOT delete `app/app/tree/[treeId]/_component/cloudinary-button.tsx` or alter `capture="environment"`, `accept="image/*"`, `8 * 1024 * 1024`, `/api/sign-cloudinary-params`, `Authorization: \`Bearer ${accessToken}\``, or `addTreeEvidence({ accessToken, ... })` (`lib/auth/__tests__/admin-and-action-regression.test.ts` & `lib/media/__tests__/wiring.test.ts` assert on those strings).
- **Privacy / Blocked models:** Never use `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`.

## Review Focus

1. **Survival-milestone report resolution & `FLAGGED` freeze:** Reporting a `SURVIVAL_90D`/`365D` milestone MUST target that exact `milestoneId`, allow planter contest when that milestone is `VERIFIED_FAKE` even though `tree.isAuthentic === true`, keep `PLANTING` authenticity intact when survival fails/expires or is overturned (no `isAuthentic: false`, `archivedAt`, `rewardClaimed: false`, or `QUICK_PLANTING` reversal), and freeze evidence upload, free re-upload, AI contest, local verify, jury claims/votes, and `OPEN_LOCAL -> OPEN_JURY` escalation while `tree.status === "FLAGGED"` (Task 1).
2. **Dispute Panel lease atomicity, collusion checks, blinding, & fallback parity:** Every dispute vote MUST hold an active unexpired `DisputePanelAssignment` lease, enforce bounty-creator / planter-referral / pairwise-30d / reporter-referral collusion checks, strip `treeIsAuthentic` from DTO and UI, expose exact `reportDueAt` (`createdAt + 72h`), support lease release, expire leases on escalation/resolution/stale cron, and grant `+1` policing point to aligned panelists when `openEpochId === null` in BOTH `submitDisputePanelVote` and admin `resolveReport` (Task 2).
3. **Steward Jury blinding, eligibility re-check, honeypot randomization, `rejectedAt`, `contestReason`, & blind nearby tree:** `applyMilestoneScreen` MUST persist `rejectedAt` and grace clocks MUST use `rejectedAt ?? updatedAt`; `contestAiRejection` MUST persist `contestReason` and expose it to jurors while `aiSummary` is stripped from both DTO and UI; `submitJuryVote` MUST re-check `trustTier`/`stewardSuspendedUntil`/stake balance; honeypot selection MUST randomize instead of picking oldest-50; `releaseJuryAssignment` MUST release active leases; `queryNearbyTree` MUST exclude `FLAGGED` trees and strip `planter.username` (Task 3).
4. **Public/owner visibility & video evidence bypass closure:** Public `/trees` and sitemap MUST hide `PLANTED`, `FLAGGED`, and fake `MATURED` trees by default while counting `ESTABLISHED && isAuthentic` in `"Confirmed Real"`; `/trees/[treeId]` MUST `notFound()` on `PLANTED` drafts and `noindex` + omit canonical/`JsonLd` on `FLAGGED`/fake trees; `My Trees` MUST include `VERIFYING`, `FLAGGED`, and active/failed `ESTABLISHED` trees; v2 `VIDEO` uploads MUST be locked to `PLANTING` `AWAITING_EVIDENCE` with zero verifications; `getEvidenceAuthSnapshot` and `evidence-modal.tsx` MUST match backend grace/window/delete rules without duplicating v2 photo upload tabs (Task 4).
5. **Dynamic quorum strip, regression invariants, & hygiene:** Tree detail pages MUST render the active milestone's actual quorum (`2-of-3` local vs `3-of-5` jury) instead of hardcoded `2-of-3`; `add-evidence.ts` MUST return `treeId` and `evidenceId` accurately; `validateYouTubeUrl` MUST reject empty strings cleanly; `camera-capture-button.tsx` MUST stamp `capturedAt` before geolocation wait; `cloudinary-button.tsx` regression assertions MUST remain green (Task 4).

---

### Task 1: Survival-Failure Badges, Explicit `TreeReport.milestoneId`, Target-Milestone Resolution, & `FLAGGED` Tree Freeze

**Files:**
- Modify: `lib/trees/types/domain.ts`
- Modify: `lib/trees/rules/lifecycle.ts`, `lib/trees/rules/settlement.ts`
- Modify: `lib/trees/core.ts`
- Modify: `lib/trees/adapters/policing-store.ts`, `lib/trees/adapters/milestone-store.ts`, `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/adapters/jury-store.ts`, `lib/trees/adapters/workers-v2.ts`
- Modify: `lib/trees/testing/policing-store.ts`, `lib/trees/testing/milestone-store.ts`, `lib/trees/testing/state-ops.ts`, `lib/trees/testing/jury-store.ts`, `lib/trees/testing/workers-v2-store.ts`
- Modify: `lib/validations/tree.ts`, `actions/tree/create-tree-report.ts`
- Modify: `lib/queries/types.ts`, `lib/queries/trees.ts`, `lib/queries/reports.ts`, `lib/app/status-mappers.ts`
- Modify: `app/app/tree/[treeId]/page.tsx`, `app/app/tree/[treeId]/_component/tree-info-card.tsx`, `app/app/tree/[treeId]/_component/planter-report-tree-link.tsx`, `app/app/tree/[treeId]/_component/milestone-timeline.tsx`
- Modify: `app/app/tree/[treeId]/report/_components/tree-report-content.tsx`, `app/app/tree/[treeId]/report/_components/report-form-container.tsx`, `app/app/tree/[treeId]/report/_components/tree-report-form.tsx`
- Modify: `app/app/reports/[id]/_components/report-detail-content.tsx`
- Create/Update Tests: `lib/trees/__tests__/survival-reports-and-flagged-freeze.test.ts`, `lib/trees/__tests__/rules-report-resolution.test.ts`, `lib/trees/__tests__/adapters-policing.test.ts`, `lib/queries/__tests__/queries-trees-bounties.test.ts`

**Interfaces:**
- Produces:
  - `ReportableTargetMilestone = Readonly<{ id: string; stage: MilestoneStage; status: MilestoneStatus; verifications?: readonly Readonly<{ verifierId: string }>[] }>`
  - `ReportableTree.targetMilestone?: ReportableTargetMilestone | null`
  - `ReportResolutionSnapshot["report"].milestoneStatus?: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" | null`
  - `VerificationUploadAuthSnapshot.treeStatus?: TreeStatus`, `MilestoneEvidenceContext.treeStatus?: TreeStatus`
  - `getVerificationBadgeTone(badge: string | null): StatusTone` in `lib/app/status-mappers.ts`
  - `treeReportFormSchema` optional `milestoneId: z.string().min(1).optional()`
  - `TreeForReportRecord.milestones?: { id: string; stage: MilestoneStage; status: MilestoneStatus; verifiedAt: Date | null; verifications: { verifierId: string }[] }[]`
  - `ReportDetails.milestone?: { id: string; stage: MilestoneStage; status: MilestoneStatus } | null`

- [ ] **Step 1: Write/update failing tests** in `lib/trees/__tests__/survival-reports-and-flagged-freeze.test.ts`, `lib/trees/__tests__/rules-report-resolution.test.ts`, `lib/trees/__tests__/adapters-policing.test.ts`, and `lib/queries/__tests__/queries-trees-bounties.test.ts` covering:
  - `deriveTreeVerificationBadge` returning `"90-Day Failed"`, `"90-Day Missed"`, `"1-Year Failed"`, `"1-Year Missed"`, `"90-Day Proven"`, `"1-Year Proven"`, `"Planted"`, `"Legacy Verified"`, and falling through unsettled statuses to the prior verified stage
  - `getTreeReportAuthorization` & `evaluateTreeReportEligibility` honoring `targetMilestone` (rejecting unsettled milestones, allowing planter contest on `VERIFIED_FAKE` survival milestone when `tree.isAuthentic === true`, blocking verifiers of `targetMilestone`)
  - `createReport` rejecting unsettled `milestoneId` with 400 `"Only settled milestones can be reported"` and preserving `"Invalid milestone"` for foreign `milestoneId`
  - `planReportResolution` branching on `targetWasAuthentic`, preserving `PLANTING` authenticity on `SURVIVAL_90D`/`365D` `AGREED`+authentic->fake and `DECLINED`+fake, maturing to `MATURED` when `SURVIVAL_365D` flips authentic, reverting to `ESTABLISHED` when `SURVIVAL_365D` flips fake, skipping `QUICK_PLANTING` `bountyRewards` for survival milestones, and revoking open-epoch shares for downstream `VERIFIED_AUTHENTIC` survival milestones when `PLANTING` flips authentic->fake
  - `FLAGGED` freeze across `getTreeEvidenceAuthorization`, `getEvidenceAuthSnapshot`, `getTreeVerificationUploadAuthorization`, `submitMilestoneEvidence`, `attachMilestoneEvidence`, `contestAiRejection`, `submitLocalVerification`, `claimNextJuryAssignment`, `submitJuryVote` (non-honeypot), and `escalateUnverifiedMilestones`
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/trees lib/queries lib/app`
- [ ] **Step 3: Implement Task 1 changes across types, rules, core, adapters, testing mirrors, validations, actions, queries, status-mappers, and UI**
  - Update `deriveTreeVerificationBadge`, `TREE_MAP_SELECT`, `queryRecentVerifiedTrees`, and `getVerificationBadgeTone`.
  - Wire `targetMilestone` into `getTreeReportAuthorization`, `evaluateTreeReportEligibility`, `createReport`, `treeReportFormSchema`, `actions/tree/create-tree-report.ts`, `queryTreeForReport`, `queryReportDetails`, `planter-report-tree-link.tsx`, `tree-info-card.tsx`, `tree-report-content.tsx`, `report-form-container.tsx`, `tree-report-form.tsx`, and `report-detail-content.tsx`.
  - Update `planReportResolution` and `resolveRestoredTreeStatus` to branch on `targetWasAuthentic` and `isSurvivalMilestone`, load `targetMilestone` on both `"AGREED"` and `"DECLINED"` in both `resolveReport` and `submitDisputePanelVote`, pass `targetWasAuthentic` into `loadAdditionalTrancheReversals`, and revoke downstream open-epoch shares when `PLANTING` flips `VERIFIED_AUTHENTIC -> VERIFIED_FAKE`.
  - Freeze `FLAGGED` trees across all evidence/verification/jury/escalation paths and pass `treeStatus={tree.status}` to `milestone-timeline.tsx`.
  - Preserve `STRIPPED` EXIF allowed, env-free domain seams, and `DESIGN.md` rules.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test lib/trees lib/queries lib/app; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 2: Dispute Panel Hardening (`DisputePanelAssignment` Leases, Collusion Checks, Blinding, & Point Fallback Parity)

**Files:**
- Modify: `lib/trees/types/domain.ts`, `lib/trees/types/ports.ts`
- Modify: `lib/trees/core.ts`, `lib/trees/index.ts`
- Modify: `lib/trees/adapters/policing-store.ts`, `lib/trees/adapters/workers-v2.ts`
- Modify: `lib/trees/testing/state.ts`, `lib/trees/testing/stores.ts`, `lib/trees/testing/policing-store.ts`, `lib/trees/testing/workers-v2-store.ts`
- Modify: `lib/validations/tree.ts`, `actions/tree/dispute-panel.ts`
- Modify: `app/app/(geo-needed)/verify-tree/_components/dispute-panel-tab.tsx`
- Modify/Create Tests: `lib/trees/__tests__/fixtures.ts`, `lib/trees/__tests__/core-v2-jury-and-panel.test.ts`, `lib/trees/__tests__/settlement-r2-epochs.test.ts`, `lib/trees/__tests__/adapters-policing.test.ts`, `lib/trees/__tests__/dispute-panel-hardening.test.ts`

**Interfaces:**
- Consumes: Task 1's `targetMilestone` loading and `targetWasAuthentic` resolution logic in `policing-store.ts`.
- Produces:
  - `DisputePanelAssignmentDto` WITHOUT `treeIsAuthentic`, WITH `reportDueAt: Date`
  - `TreePolicingStorePort.releaseDisputePanelAssignment(input: { panelistId: string; reportId: string }, now: Date): Promise<TreeResult<{ reportId: string }>>`
  - `TreePolicing.releaseDisputePanelAssignment(caller: TreeCaller, input: { reportId: string }): Promise<TreeResult<{ reportId: string }>>`
  - `InMemoryDisputePanelAssignment` & `disputePanelAssignments` on `InMemoryTreeState` / `InMemoryTreeStores`
  - `makeDisputePanelAssignment` & `disputePanelAssignment` model ops in `lib/trees/__tests__/fixtures.ts`
  - `disputePanelReleaseSchema` in `lib/validations/tree.ts`
  - `releaseDisputeCase(params: unknown)` in `actions/tree/dispute-panel.ts`

- [ ] **Step 1: Write/update failing tests** in `lib/trees/__tests__/dispute-panel-hardening.test.ts`, `core-v2-jury-and-panel.test.ts`, `settlement-r2-epochs.test.ts`, and `adapters-policing.test.ts` covering:
  - Persisted `DisputePanelAssignment` leases on claim (one active lease per panelist, seat cap `panelVotes + activeAssigned < 3`, no timed-out reports, no re-assignment of previously assigned reports)
  - `submitDisputePanelVote` rejecting missing/expired/released leases (`409 assignment_not_active`), timed-out reports (`409 report_escalated`), demoted/suspended panelists (`403`), and bounty-creator / planter-referral / pairwise-30d / reporter-referral collusion
  - Blind DTO omitting `treeIsAuthentic` and returning `reportDueAt = report.createdAt + 72h` with `expiresAt = min(now + 20m, reportDueAt)`
  - `releaseDisputePanelAssignment` transitioning `ASSIGNED -> EXPIRED` cleanly
  - Remaining `ASSIGNED` leases expiring on auto-resolve, escalation, admin `resolveReport`, `expireStaleJuryAssignments`, and `escalateTimedOutDisputes`
  - Admin `resolveReport` granting `+1` policing point to aligned panelists when `openEpochId === null` (matching `submitDisputePanelVote`)
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/trees actions`
- [ ] **Step 3: Implement Task 2 changes across types, ports, core, index, adapters, testing mirrors, fixtures, validations, action, and `dispute-panel-tab.tsx`**
  - Implement `evaluatePanelistCollusion` reusing `evaluateCollusionGuards` for planter referral + 30d pairwise count, reporter referral, and bounty creator exclusion.
  - Persist and enforce `DisputePanelAssignment` leases inside `Serializable` transactions; update `expireStaleJuryAssignments` and `escalateTimedOutDisputes` to expire stale/escalated panel leases.
  - Remove `treeIsAuthentic` from DTO, action, and UI; show both lease expiry (`expiresAt`) and 72h deadline (`reportDueAt`); wire `"Release Case"` button to `releaseDisputeCase`.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test lib/trees actions; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 3: Steward Jury Hardening (`rejectedAt`, `contestReason`, Eligibility Re-check, Blinding `aiSummary`, Randomized Honeypots, Lease Release, & Blind Nearby Tree)

**Files:**
- Modify: `lib/trees/types/domain.ts`, `lib/trees/types/ports.ts`
- Modify: `lib/trees/core.ts`, `lib/trees/index.ts`
- Modify: `lib/trees/adapters/workers-v2.ts`, `lib/trees/adapters/milestone-store.ts`, `lib/trees/adapters/jury-store.ts`
- Modify: `lib/trees/testing/state.ts`, `lib/trees/testing/workers-v2-store.ts`, `lib/trees/testing/milestone-store.ts`, `lib/trees/testing/jury-store.ts`, `lib/trees/testing/lifecycle-store.ts`
- Modify: `lib/validations/tree.ts`, `actions/tree/jury.ts`
- Modify: `lib/queries/trees.ts`, `lib/queries/types.ts`
- Modify: `app/app/(geo-needed)/verify-tree/_components/jury-tab.tsx`, `app/app/(geo-needed)/verify-tree/_components/tree-modal-container.tsx`
- Modify: `app/app/tree/[treeId]/_component/milestone-timeline.tsx`
- Modify/Create Tests: `lib/trees/__tests__/fixtures.ts`, `lib/trees/__tests__/core-v2-jury-and-panel.test.ts`, `lib/trees/__tests__/adapters-v2.test.ts`, `lib/trees/__tests__/jury-hardening.test.ts`, `lib/queries/__tests__/queries-trees-bounties.test.ts`

**Interfaces:**
- Produces:
  - `JuryAssignmentDto` WITHOUT `aiSummary`, WITH `contestReason: string | null`
  - `TreeLifecycleStorePort.releaseJuryAssignment(input: { stewardId: string; assignmentId: string }, now: Date): Promise<TreeResult<{ assignmentId: string }>>`
  - `TreeLifecycle.releaseJuryAssignment(caller: TreeCaller, input: { assignmentId: string }): Promise<TreeResult<{ assignmentId: string }>>`
  - `InMemoryTreeMilestone.contestReason?: string | null` and `rejectedAt?: Date | null`
  - `TreeMilestoneSummary.rejectedAt?: Date | null` and `escalatedJuryAt?: Date | null`
  - `juryReleaseSchema` in `lib/validations/tree.ts`
  - `releaseJuryAssignment(params: unknown)` in `actions/tree/jury.ts`
  - `NearbyTree` without `planter`

- [ ] **Step 1: Write/update failing tests** in `lib/trees/__tests__/jury-hardening.test.ts`, `core-v2-jury-and-panel.test.ts`, `adapters-v2.test.ts`, and `queries-trees-bounties.test.ts` covering:
  - `applyMilestoneScreen` setting `rejectedAt: rejected ? now : null`
  - `getMilestoneEvidenceContext`, `attachMilestoneEvidence`, `contestAiRejection`, and `expireAiRejectedMilestones` anchoring the 48h grace window on `rejectedAt ?? updatedAt`
  - `attachMilestoneEvidence` clearing `rejectedAt: null` and `contestReason: null` on re-upload; `contestAiRejection` persisting trimmed `contestReason`
  - `claimNextJuryAssignment` omitting `aiSummary`, returning `contestReason` identically for real and honeypot DTOs, and randomizing honeypot selection using `input.random()`
  - `submitJuryVote` rejecting demoted or suspended stewards (`403`) and checking stake balance before mutations on both honeypot and real paths
  - `releaseJuryAssignment` releasing an active `ASSIGNED` lease (`ASSIGNED -> EXPIRED`) with 404/403/409 guards
  - `queryNearbyTree` filtering `status: { not: "FLAGGED" }` and omitting `planter`
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/trees lib/queries actions`
- [ ] **Step 3: Implement Task 3 changes across types, ports, core, index, adapters, testing mirrors, validations, action, queries, `jury-tab.tsx`, `tree-modal-container.tsx`, and `milestone-timeline.tsx`**
  - Note: in `jury-store.ts`, randomize honeypot pool with `count(honeypotWhere)`, `skip = ...` over `pageSize = 25` (one fallback to `skip: 0, take: 50` if sampled page has no eligible candidates after collusion/voted filtering), and random pick via `input.random()`.
  - Update `jury-tab.tsx` to drop `aiSummary`, render `"Planter Contest Note"` when `assignment.contestReason` is non-empty, and wire `"Release Case"` to `releaseJuryAssignment`.
  - Update `tree-modal-container.tsx` to show active milestone stage (`MILESTONE_STAGE_LABELS[stage]`) + `"Blind local verification"`.
  - Update `milestone-timeline.tsx` to use `milestone.rejectedAt ?? milestone.updatedAt`.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test lib/trees lib/queries actions; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 4: Public & Owner Visibility, Video Evidence Lock, Delete/Signing Parity, Dynamic Quorum Strip, Hygiene, & Docs Sync

**Files:**
- Modify: `lib/queries/trees.ts`, `lib/queries/types.ts`
- Modify: `lib/trees/map-utils.ts`
- Modify: `lib/trees/adapters/lifecycle-evidence.ts`, `lib/trees/adapters/lifecycle-store.ts`
- Modify: `lib/trees/testing/lifecycle-store.ts`, `lib/trees/testing/state-ops.ts`
- Modify: `app/(marketing)/trees/_components/public-trees-content.tsx`, `app/(marketing)/trees/[treeId]/page.tsx`
- Modify: `app/app/tree/[treeId]/page.tsx`, `app/app/tree/[treeId]/_component/evidence-modal.tsx`
- Modify: `app/app/my-trees/_components/my-trees.tsx`
- Modify: `actions/tree/add-evidence.ts`, `lib/validations/tree.ts`, `components/app/camera-capture-button.tsx`, `lib/app/status-mappers.ts`, `lib/tree/constants.ts`
- Modify: `content/docs/policing-and-disputes.mdx`, `content/docs/verification-and-survival.mdx`
- Modify/Create Tests: `lib/queries/__tests__/queries-trees-bounties.test.ts`, `lib/trees/__tests__/core-v2-milestones.test.ts`, `lib/trees/__tests__/adapters-lifecycle.test.ts`, `lib/trees/__tests__/visibility-evidence-and-hygiene.test.ts`

**Interfaces:**
- Produces:
  - `isPubliclyVisibleTree(tree)` and `isPubliclyIndexableTree(tree)` exported from `lib/queries/trees.ts`
  - `deriveActiveQuorumDisplay(tree, mergedVerifications)` exported from `lib/queries/trees.ts`
  - `TreeMilestoneSummary.verificationCount?: number`
  - `UnverifiedTreeSummary.isAuthentic?: boolean` and `failedMilestoneStage?: MilestoneStage | null`
  - `addTreeEvidence` returning `{ success: true, treeId: result.treeId, evidenceId: result.evidenceId }`

- [ ] **Step 1: Write/update failing tests** in `lib/trees/__tests__/visibility-evidence-and-hygiene.test.ts`, `lib/queries/__tests__/queries-trees-bounties.test.ts`, `lib/trees/__tests__/core-v2-milestones.test.ts`, and `lib/trees/__tests__/adapters-lifecycle.test.ts` covering:
  - `queryTrees` default filter and `queryPublicTreeSitemapItems` applying `OR: [{ status: { in: ["LISTED", "VERIFYING"] } }, { status: { in: ["ESTABLISHED", "MATURED"] }, isAuthentic: true }]`
  - `isPubliclyVisibleTree` / `isPubliclyIndexableTree` and `getTreeMarkerStatus` handling `ESTABLISHED` and `FLAGGED`
  - `queryTreesAwaitingVerification` including `VERIFYING`, `FLAGGED`, and active/failed `ESTABLISHED` trees, plus returning `isAuthentic` and `failedMilestoneStage`
  - `addEvidence` locking v2 `VIDEO` uploads to `PLANTING` `AWAITING_EVIDENCE` with zero verifications (`409 tree_not_editable` once `AI_SCREENING`, `OPEN_LOCAL`, `OPEN_JURY`, or voted)
  - `getEvidenceAuthSnapshot` enforcing `rejectedAt ?? updatedAt` 48h grace and `windowClosesAt` for `AI_REJECTED`
  - `queryTreeById` exposing `verificationCount` on milestones without leaking open-milestone `verifications` arrays
  - `deriveActiveQuorumDisplay` returning `2-of-3` for local, `3-of-5` for jury, and legacy fallback counts
  - `add-evidence.ts` returning both `treeId` and `evidenceId`, `validateYouTubeUrl("") === false`, `camera-capture-button.tsx` stamping `capturedAt` before `getShutterPosition()`, and `lib/tree/constants.ts` removing dead `mitimaraTreeStages` / `treeVerifications`
- [ ] **Step 2: Run targeted tests (verify RED)**
  Run: `pnpm test lib/trees lib/queries actions lib/media lib/auth`
- [ ] **Step 3: Implement Task 4 changes across queries, map-utils, lifecycle adapters/testing, public & app pages, `evidence-modal.tsx`, `my-trees.tsx`, `add-evidence.ts`, `lib/validations/tree.ts`, `camera-capture-button.tsx`, `status-mappers.ts`, `constants.ts`, and docs**
  - Preserve `cloudinary-button.tsx` and every string asserted by `lib/auth/__tests__/admin-and-action-regression.test.ts` and `lib/media/__tests__/wiring.test.ts`.
  - On v2 trees in `evidence-modal.tsx`, omit duplicate photo tabs (`showPhotoTab = false`), show `<TreeCode />` when owner and not flagged and `(canAddVideo || uploadablePlanting !== null)`, show `<AddEvidenceTabs showPhotoTab={false} />` only when `canAddVideo`, and point users to **Tree Checks** above for live camera photos.
  - Keep `PLANTERS_PAID` / `VERIFIERS_PAID` runtime cases in `lib/app/status-mappers.ts` with legacy/deprecated comment so existing tests stay green.
  - Sync `content/docs/policing-and-disputes.mdx` and `content/docs/verification-and-survival.mdx` concisely for milestone-targeted disputes, 20m panel claim leases / 72h escalation, survival-failed/missed badges preserving planting authenticity, and pre-screening video lock.
- [ ] **Step 4: Verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**
