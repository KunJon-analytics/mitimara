# Slice 2 — Local Bounty Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate Local Bounty deposit TOCTOU races and silent approval failures, hold claims/sweeps until stage finality, sweep empty `PLANTING` tranches / `QUICK_PLANTING` remainders / stroop dust cleanly, ban creator self-dealing, tighten bounty amount/date validation, lock down reward privacy and public RSC payloads, and fix UI precision/stats/copy and docs.

**Architecture:** Zero-migration Slice 2 building on Slice 1's consolidated schema (`ParticipantReward.claimedAmount`, `Payment(type, purposeId)` index). Hardens `lib/payments/` (`reserveU2A` Serializable transaction, `completeU2A`/`settleU2A` re-verification, `bounty-finality.ts`, complete idempotent `sweepExpiredBountyTranches`), `lib/pi/callbacks.ts` (error extraction + rethrow on approval failure), `lib/validations/local-bounty/` (`MAX_LOCAL_BOUNTY_PI`, 7dp stroop precision, `startOfDay`), `lib/trees/` + `lib/queries/` (creator self-dealing ban, stripped public RSC payloads, `pendingStageTrees`), `app/api/rewards/bounty-contest/[rewardId]/route.ts` (owner/admin gate), rewards/bounty UI components, and `content/docs/local-bounties-and-escrow.mdx`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7 (multi-file schema, PostgreSQL 13.4+), Inngest 4, Vitest, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-28-core-domain-tightening-design.md](../specs/2026-12-28-core-domain-tightening-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Branch:** Create `fix/tighten-local-bounty-hardening` off `develop`. Never touch `main`, never commit to `develop`, never push, never merge before Antigravity High-Stakes Merge Review.
- **No schema/deps/secrets edits:** Slice 1 already landed the consolidated migration (`ParticipantReward.claimedAmount`, `Payment(type, purposeId)` index). Do NOT edit `prisma/schema/**`, `prisma/migrations/**`, `package.json`, `pnpm-lock.yaml`, or `.env*`, and do NOT run `prisma migrate deploy` or any DB write.
- **Shell:** Windows PowerShell 5.1 (`;` + `$LASTEXITCODE` checks; never `&&` or `||`). Run SDD bash scripts with `& 'C:\Program Files\Git\bin\bash.exe'`.
- **Env-free seams:** Keep `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/payments/{types,rules,core,workers,adapters,testing}`, `lib/trees/{types,rules,core,workers,adapters,testing}`, and `lib/rewards/summary.ts` free of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, and `next/*`.
- **Exact constants:** `MAX_LOCAL_BOUNTY_PI = 100_000` in `config/rules.ts`; 7dp stroop precision check `Number(value.toFixed(7)) === value`.
- **UI rules:** Obey `DESIGN.md` (no eyebrows/kickers, no emoji icons, `lucide-react`, `tabular-nums`, `min-h-11` touch targets).
- **Privacy / Blocked models:** Never use `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`.

## Review Focus

1. **Concurrent deposit & draft edit/delete races:** Two concurrent `approveU2A` calls for the same `LOCAL_BOUNTY` or a concurrent `updateBountyHunt`/`deleteBountyHunt` racing `approveU2A` MUST serialize inside `reserveU2A` (`Serializable` isolation with P2034 retry) so at most one active `Payment` exists and edits/deletes cannot slip past approval; `settleU2A` and `completeU2A` MUST reject if `totalBounty` changed or `endDate <= now` (Task 1).
2. **Client approval failure visibility:** `onReadyForServerApproval` MUST extract `error.response.data.error`, display it in `toast.error`, invoke `hooks.onApprovalError` (isolated from throwing), and rethrow the error rather than resolving `undefined` (Task 1).
3. **Finality hold & zero-dilution / zero-stranding sweep:** Claims (`QUICK_PLANTING` and all 3 `SURVIVAL_ESCROW` stages) and sweeps MUST hold while any unarchived bounty tree in that stage (or an upstream stage for `SURVIVAL_90D`/`365D`) is in `AI_SCREENING`/`AI_REJECTED`/`OPEN_LOCAL`/`OPEN_JURY`, has an open survival window (`AWAITING_EVIDENCE` with `windowClosesAt > now`, or authenticated prior non-legacy milestone with `dateVerified + closeDays > now`), or is a pending legacy tree — while abandoned `PLANTED` (`AWAITING_EVIDENCE`, `windowClosesAt: null`) trees MUST NOT freeze bounties for 3 months; `sweepExpiredBountyTranches` MUST sweep empty `PLANTING` tranches, all-claimed tranche stroop dust without stamping `survival90SweptAt`/`survival365SweptAt` on dust-only sweeps, and empty/all-claimed `QUICK_PLANTING` remainders strictly idempotently (Task 2).
4. **Creator self-dealing ban & strict draft validation:** Bounty creators MUST be blocked (403) from planting (`createTree`), uploading verification photos, submitting local or legacy verifications, being assigned or voting on Steward Jury cases, and receiving their own bounty trees in `queryNearbyTree`; `totalBounty` MUST reject `> 100_000` Pi or `> 7` decimal places (e.g. `1.00000001`), and `startDate`/`endDate` MUST reject yesterday (`< startOfDay(new Date())`) while accepting today (Task 3).
5. **Privacy lockdown & honest bounty UI:** `/app/rewards/bounty-contest/[rewardId]` MUST NOT read private reward data in unauthenticated RSC, and `GET /api/rewards/bounty-contest/[rewardId]` MUST return `404` for non-owners (allowing owner and admin); `queryBountyHuntById` MUST strip `participantRewards` and strip `userId`/`claimedAmount` from `trancheRewards` in its return value; `stats-tab` MUST count confirmed trees from `treesPlanted` (not `treesVerified`), QUICK reward UI MUST use `formatPiAmount` (never `.toFixed(2)`), and `tranche-claims.tsx` MUST NOT instruct users to approve a Pi payment (Task 4).

---

### Task 1: Atomic U2A Deposit Reservation, Completion Re-Verification, & Client Approval Error Propagation

**Files:**
- Modify: `lib/payments/types/ports.ts`
- Modify: `lib/payments/adapters/prisma-payments.ts`
- Modify: `lib/payments/testing/stores-u2a.ts`
- Modify: `lib/payments/core/u2a.ts`
- Modify: `lib/pi/callbacks.ts`
- Modify: `types/pi.d.ts`
- Modify: `app/app/(geo-needed)/local-bounty/[bountyId]/_components/deposit-bounty-modal.tsx`
- Test: `lib/payments/__tests__/core-approve.test.ts`, `lib/payments/__tests__/core-complete.test.ts`, `lib/payments/__tests__/adapters-prisma-payments.test.ts`, `lib/payments/__tests__/adapters-prisma-bounties.test.ts`, `lib/payments/__tests__/client-callbacks.test.ts`

**Interfaces:**
- Produces:
  - `ReserveU2AInput`: optional `callerId?: string`, `now?: Date`
  - `ReserveU2AResult = "reserved" | "already_reserved" | "conflict" | "active_payment_exists" | "bounty_not_found" | "bounty_forbidden" | "bounty_already_deposited" | "bounty_amount_mismatch" | "bounty_expired"`
  - `PiPaymentCallbackHooks.onApprovalError?: (error: unknown) => void`
  - `PiCallbacks.onReadyForServerApproval: (paymentId: string) => Promise<void> | void`
  - `PiCallbacks.onReadyForServerCompletion: (paymentId: string, txid: string) => Promise<void> | void`

- [ ] **Step 1: Write/update failing tests** in `core-approve.test.ts`, `core-complete.test.ts`, `adapters-prisma-payments.test.ts`, `adapters-prisma-bounties.test.ts`, and `client-callbacks.test.ts` covering:
  - `reserveU2A` `Serializable` transaction checks for `LOCAL_BOUNTY` (active payment conflict, P2034 retry, expired bounty, amount mismatch, wrong creator, missing bounty)
  - `settleU2A` and `completeU2A` rejecting expired `endDate` and mismatched `totalBounty` without mutating DB or calling Pi `/complete`
  - `onReadyForServerApproval` extracting `response.data.error` / `response.data.message`, running `onApprovalError` (isolated from throwing), and rethrowing instead of resolving `undefined`
- [ ] **Step 2: Run `pnpm test lib/payments` (verify RED)**
- [ ] **Step 3: Implement changes across ports, Prisma adapter, in-memory store, `u2a.ts`, `callbacks.ts`, `types/pi.d.ts`, and `deposit-bounty-modal.tsx`**
  - Keep `DONATE`/`SUBSCRIBE` path in `reserveU2A` unchanged.
  - For `LOCAL_BOUNTY` `reserveU2A`, check existing payment by `paymentId`, then `localBounty` (`!bounty`, `creatorId`, `paymentId !== null`, `totalBounty` stroop tolerance, `endDate <= (input.now ?? clock())`), then active payment (`type: "LOCAL_BOUNTY", purposeId: input.purposeId, status: { not: "CANCELLED" }, paymentId: { not: input.paymentId }`), then create `INITIALIZED` `Payment` row (catching P2002 -> `findUnique` -> `classify`).
  - In `completeU2A`, select `{ totalBounty: true, creatorId: true, endDate: true, paymentId: true }` and verify `paymentId === null`, `withinStroopTolerance(payment.amount, bounty.totalBounty, AMOUNT_TOLERANCE)`, and `!(bounty.endDate instanceof Date && bounty.endDate.getTime() <= clock().getTime())`, throwing `PaymentPortError("store", "conflict", ...)` to roll back atomically.
  - In `stores-u2a.ts` `completeU2A`, validate all `LOCAL_BOUNTY` invariants before mutating `payments.set(input.paymentId, completed)`.
  - In `approveU2A`, capture `currentNow = (deps.now ?? (() => new Date()))()` once, pass `callerId: caller.id, now: currentNow`, and map every `ReserveU2AResult` to its exact HTTP status/failure/message:
    - `"active_payment_exists"` -> 409 `"payment_conflict"`, `"Another deposit payment is already in progress for this local bounty"`
    - `"bounty_not_found"` -> 404 `"not_found"`, `"Local bounty not found"`
    - `"bounty_forbidden"` -> 403 `"forbidden"`, `"Only the local bounty creator can fund this bounty"`
    - `"bounty_already_deposited"` -> 409 `"bounty_already_deposited"`, `"Local bounty already has a deposit"`
    - `"bounty_amount_mismatch"` -> 400 `"amount_mismatch"`, `"Payment amount does not match the local bounty total"`
    - `"bounty_expired"` -> 409 `"payment_conflict"`, `"Local bounty end date has already passed. Update the bounty dates before depositing."`
  - In `settleU2A`, after `verifyHorizonTransaction` and before `completeU2A`, re-check `stores.bounties.getDepositState(dbPayment.purposeId)` for `LOCAL_BOUNTY` (existence, `paymentId !== null && paymentId !== paymentId`, `totalBounty` stroop tolerance, `endDate <= now`).
  - In `callbacks.ts`, add `extractCallbackErrorMessage(error, fallback)` checking `response.data.error`, `response.data.message`, `error instanceof Error && error.message.trim().length > 0`, then `fallback`; in `onReadyForServerApproval`, log, toast extracted message, invoke isolated `hooks?.onApprovalError?.(error)`, and `throw error`. In `onReadyForServerCompletion`, use `extractCallbackErrorMessage` while keeping resolve `undefined`.
  - In `deposit-bounty-modal.tsx`, pass `onApprovalError` to `setOpen(false)`, invalidate `["bounty-draft", bountyId, session.id]` and `["my-bounty-drafts", session.id]`, and call `router.refresh()`.
- [ ] **Step 4: Run `pnpm test lib/payments; pnpm exec tsc --noEmit; pnpm lint` (verify GREEN)**
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 2: Bounty Finality Gate & Complete Remainder/Dust Sweep

**Files:**
- Create: `lib/payments/rules/bounty-finality.ts`
- Modify: `lib/payments/rules/index.ts`, `lib/payments/types/domain.ts`, `lib/payments/rules/payouts.ts`
- Modify: `lib/payments/adapters/prisma-payouts.ts`, `lib/payments/adapters/prisma-tranche-sweep.ts`
- Modify: `lib/payments/testing/stores-state.ts`, `lib/payments/testing/stores-payouts.ts`
- Modify: `lib/payments/__tests__/fixtures.ts` (default `prisma.tree.count` to `vi.fn(async () => 0)`)
- Test: `lib/payments/__tests__/bounty-finality-and-sweep.test.ts`, `lib/payments/__tests__/r2-escrow-and-payouts.test.ts`, `lib/payments/__tests__/adapters-prisma-payouts.test.ts`

**Interfaces:**
- Produces:
  - `IN_VERIFICATION_MILESTONE_STATUSES`, `LEGACY_PENDING_TREE_STATUSES`, `PENDING_STAGE_TREES_MESSAGE = "Payouts open once all trees in this stage finish verification"`
  - `buildPendingBountyStageTreesWhere(bountyId: string, stage: SurvivalTrancheStage, now: Date)`
  - `BountyClaimSnapshot["reward"]["bounty"].pendingStageTrees?: number`
  - `SurvivalTrancheClaimSnapshot["reward"]["bounty"].pendingStageTrees?: number`
  - `InMemoryBounty.pendingStageTrees?: Partial<Record<SurvivalTrancheStage, number>>`
  - `SweepEmptyBountyTranchesResult`: `{ sweptPlantingCount, swept90Count, swept365Count, sweptQuickCount, totalSweptPi }`

- [ ] **Step 1: Write/update failing tests** in `lib/payments/__tests__/bounty-finality-and-sweep.test.ts` and `lib/payments/__tests__/r2-escrow-and-payouts.test.ts` covering:
  - `decideBountyClaim` and `decideSurvivalTrancheClaim` rejecting with 409 `PENDING_STAGE_TREES_MESSAGE` when `pendingStageTrees > 0` and succeeding once `0`
  - `buildPendingBountyStageTreesWhere` clauses for `PLANTING`, `SURVIVAL_90D`, `SURVIVAL_365D` (abandoned `PLANTING` `AWAITING_EVIDENCE` with `windowClosesAt: null` is NOT matched; open `SURVIVAL_90D` window and `OPEN_JURY` milestones ARE matched)
  - `sweepExpiredBountyTranches`: holds sweep while pending verification or open survival window exists; sweeps empty `PLANTING` tranche idempotently; sweeps 7-way `PLANTING` stroop dust (`0.0000006 Pi`) idempotently without stamping `survival90SweptAt`; sweeps empty `QUICK_PLANTING` bounty (`4.5 Pi` on 5 Pi) idempotently; sweeps all-claimed `QUICK_PLANTING` remainder/dust idempotently
  - Update existing 90D-only fixture in `r2-escrow-and-payouts.test.ts` to seed a claimed `PLANTING` row (`claimedAmount: 27`, `bountyClaimed: 37`) so it isolates 90D behavior
- [ ] **Step 2: Run `pnpm test lib/payments` (verify RED)**
- [ ] **Step 3: Implement `bounty-finality.ts`, finality checks in rules/adapters/testing, and two-pass `sweepExpiredBountyTranches`**
  - Keep `lib/payments/rules/bounty-finality.ts` env-free and Prisma-free.
  - Dust sweeps MUST NOT stamp `survival90SweptAt` / `survival365SweptAt` when `activeRows.length > 0`.
  - Skip `SURVIVAL_ESCROW` bounties if any claimed tranche row has `claimedAmount === null`.
  - Use stroop-integer arithmetic (`alreadySweptStroops`, `targetCumulativeSweptStroops`, `deltaStroops`) and CAS `updateMany` with `bountyClaimed: bounty.bountyClaimed` (+ `survival90SweptAt: null` / `survival365SweptAt: null` only when stamping).
  - Allocate `alreadySweptStroops` against already-stamped stages first, then earlier newly-sweepable stages, so `sweptPlantingCount`/`swept90Count`/`swept365Count` accurately count newly swept stages.
- [ ] **Step 4: Run `pnpm test lib/payments; pnpm exec tsc --noEmit; pnpm lint` (verify GREEN)**
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 3: Creator Self-Dealing Ban & Validation Hardening

**Files:**
- Modify: `config/rules.ts`
- Modify: `lib/validations/local-bounty/create.ts`, `lib/validations/local-bounty/update.ts`
- Modify: `actions/local-bounty/create-bounty.ts`, `actions/local-bounty/update-bounty.ts`
- Modify: `lib/trees/types/domain.ts`, `lib/trees/rules/lifecycle.ts`, `lib/trees/core.ts`
- Modify: `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/adapters/lifecycle-evidence.ts`, `lib/trees/adapters/milestone-store.ts`, `lib/trees/adapters/jury-store.ts`
- Modify: `lib/trees/testing/state.ts`, `lib/trees/testing/lifecycle-store.ts`, `lib/trees/testing/milestone-store.ts`, `lib/trees/testing/jury-store.ts`
- Modify: `lib/queries/trees.ts`, `lib/queries/bounties.ts`, `lib/queries/types.ts`
- Test: `lib/validations/local-bounty/__tests__/create-bounty.test.ts`, `actions/local-bounty/__tests__/bounty-lifecycle.test.ts`, `lib/trees/__tests__/bounty-creator-ban.test.ts`, `lib/queries/__tests__/queries-trees-bounties.test.ts`

**Interfaces:**
- Produces:
  - `MAX_LOCAL_BOUNTY_PI = 100_000` in `config/rules.ts`
  - `localBountyAmountSchema` and `notBeforeTodayRefinement` exported from `lib/validations/local-bounty/create.ts`
  - `VerificationUploadAuthSnapshot.bountyCreatorId?: string | null`
  - `LocalVerificationContext.bountyCreatorId?: string | null`
  - `InMemoryLocalBounty.creatorId?: string`
  - `LocalBountySummary.creatorId?: string`

- [ ] **Step 1: Write/update failing tests** in `create-bounty.test.ts`, `bounty-lifecycle.test.ts`, `bounty-creator-ban.test.ts`, and `queries-trees-bounties.test.ts` covering:
  - `totalBounty` rejecting `> 100_000` and 8dp (`1.00000001`), accepting 7dp (`1.0000001`, `99999.9999999`)
  - `startDate`/`endDate` rejecting yesterday (`23:59:59`) and accepting today (`00:00:00`)
  - All 6 creator self-dealing paths (`createTree`, `authorizeVerificationUpload`, `submitLocalVerification`, legacy `submitVerification`, `claimNextJuryAssignment`, `submitJuryVote`) returning 403 / excluding creator bounty trees
  - `queryNearbyTree` excluding creator-owned bounty trees and `LOCAL_BOUNTY_SUMMARY_SELECT` including `creatorId`
  - `bounty-lifecycle.test.ts` expecting `"The past is not allowed"` for yesterday
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement `MAX_LOCAL_BOUNTY_PI`, strict bounty schemas, action error forwarding, creator self-dealing guards across `lib/trees/*`, and `lib/queries/{trees,bounties,types}.ts`**
  - Planting error: `failure("bounty_not_eligible", 403, "Local bounty creators cannot plant trees in their own bounty")`
  - Verification error: `failure("forbidden", 403, "Local bounty creators cannot verify trees in their own bounty")`
  - Actions return `firstIssue?.message || "Invalid params!"` on schema validation failure.
  - `claimNextJuryAssignment` filters both honeypot and `OPEN_JURY` candidates in DB `where` (`OR: [{ localBountyId: null }, { localBounty: { is: { creatorId: { not: user.id } } } }]`) and in `isCandidateEligible`.
- [ ] **Step 4: Run `pnpm test lib/validations/local-bounty actions/local-bounty lib/trees lib/queries; pnpm exec tsc --noEmit; pnpm lint` (verify GREEN)**
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**

---

### Task 4: Privacy Lockdown, Public RSC Stripping, Frontend Precision/Stats/Copy Fixes, & Docs Sync

**Files:**
- Modify: `lib/queries/bounties.ts`, `lib/queries/rewards.ts`, `lib/queries/epochs.ts`, `lib/queries/types.ts`
- Modify: `lib/rewards/summary.ts`
- Create: `app/api/rewards/bounty-contest/[rewardId]/route.ts`
- Create: `app/app/rewards/bounty-contest/[rewardId]/_components/bounty-reward-detail-shell.tsx`
- Modify: `app/app/rewards/bounty-contest/[rewardId]/page.tsx`, `app/app/rewards/bounty-contest/[rewardId]/_components/reward-footer.tsx`
- Modify: `app/app/rewards/_components/tranche-claims.tsx`
- Modify: `app/app/(geo-needed)/local-bounty/[bountyId]/_components/stats-tab.tsx`
- Modify: `app/app/(geo-needed)/local-bounty/[bountyId]/_components/general-tab.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx`
- Modify: `components/ui/date-picker.tsx`, `app/app/(geo-needed)/local-bounty/create/_components/form-b.tsx`, `form-c.tsx`, `app/app/(geo-needed)/local-bounty/[bountyId]/_components/edit-general-info.tsx`
- Modify: `content/docs/local-bounties-and-escrow.mdx`
- Test: `app/api/rewards/bounty-contest/[rewardId]/__tests__/route.test.ts`, `lib/queries/__tests__/queries-trees-bounties.test.ts`, `lib/queries/__tests__/queries-profile-rewards.test.ts`, `lib/rewards/__tests__/summary.test.ts`

**Interfaces:**
- Produces:
  - `GET /api/rewards/bounty-contest/[rewardId]` (owner/admin only, 404 otherwise)
  - `BountyHuntDetail` without `participantRewards`, `BountyHuntTrancheReward` with `{ stage, treesPlanted, treesVerified, isClaimed }` only
  - `ParticipantRewardDetail` with `claimedAmount?: number | null`, `pendingStageTrees?: number`
  - `EpochTrancheRewardQueryRow` with optional `pendingStageTrees?: number`
  - `DatePicker` optional `disabled?: React.ComponentProps<typeof Calendar>["disabled"]`
  - `RewardFooter` optional `hasPendingVerifications?: boolean`, `onClaimed?: () => void`

- [ ] **Step 1: Write/update failing tests** in `app/api/rewards/bounty-contest/[rewardId]/__tests__/route.test.ts`, `queries-trees-bounties.test.ts`, `queries-profile-rewards.test.ts`, and `summary.test.ts`
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement query privacy stripping, `pendingStageTrees` enrichment, owner/admin API + client shell, `tranche-claims`/`stats-tab`/`general-tab`/`plant-tree-form`/`date-picker`/`form-b`/`form-c`/`edit-general-info` fixes, and docs sync**
  - Keep `lib/rewards/summary.ts` env-free and Prisma-free.
  - Ensure `page.tsx` performs zero unauthenticated DB reads.
  - Use `formatPiAmount` (never `.toFixed(2)`) in `bounty-reward-detail-shell.tsx` and `form-c.tsx`.
  - Follow `DESIGN.md` (no eyebrows/kickers, no emoji icons, `lucide-react`, `tabular-nums`, `min-h-11` touch targets).
- [ ] **Step 4: Run `pnpm test app/api/rewards lib/queries lib/rewards; pnpm exec tsc --noEmit; pnpm lint` (verify GREEN)**
- [ ] **Step 5: Commit and run cross-family review (`opencode-go/muse-ember-1.1`, `medium`)**
