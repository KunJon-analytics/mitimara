# Slice 1 — Economic & Payout Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate silent A2U payout stranding and expiry head-of-line blocking, add stroop-exact pot splitting with `potCreditedAt` idempotency, refactor epoch settlement/summary reads to DB `groupBy`, close Track-1/Track-2 referral and overturn asymmetries, enforce operational point caps and atomic admin adjustments, and surface accurate payout/rollover/referral/pool transparency in the frontend and docs.

**Architecture:** Land one consolidated strictly-additive PG 13.4-compatible Prisma migration covering Slices 1–4; extend `lib/payments/` (quick claim rollback, pure stroop-exact pot splitter, uncredited-pot reconciliation adapter), `lib/epochs/` (unblocked expiry pagination, stranded-claim reconciliation, `groupBy` aggregation, late-close anchor, backlog drain), `lib/trees/` (open-world-only referrals, overturn symmetry + referral revocation, soft-capped activity credits, fresh rescue refill balance), `actions/admin/reward-user.ts`, and `/app/rewards` + `/revenue-pots` + `/app/referrals` + `/app/exchange/ecosystem` + docs.

**Tech Stack:** Next.js 16 App Router, TypeScript, Prisma 7 (multi-file schema, PostgreSQL 13.4+), Inngest 4, Vitest, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-28-core-domain-tightening-design.md](../specs/2026-12-28-core-domain-tightening-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- Branch: `fix/tighten-economic-payout-reliability` off `develop`; never touch `main`, never push, never merge before High-Stakes Merge Review.
- Never read/modify/commit `.env*` files or modify `package.json`/`pnpm-lock.yaml`.
- Offline Prisma checks only (`prisma validate` + `prisma generate`); do NOT run `prisma migrate deploy` or any DB write.
- PostgreSQL 13.4 compatible SQL only (no PG 14+ syntax/functions).
- PowerShell 5.1 command chaining with `;` and `$LASTEXITCODE` checks (never `&&` or `||`).
- Keep `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/epochs/{types,rules,core,workers,adapters,testing}`, `lib/payments/{types,rules,core,workers,adapters}`, and `lib/trees/{types,rules,core,workers,adapters}` free of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, and `next/*`.
- Exact config constants: `epochEconomyConfig.claimReconcileGraceMinutes = 15`, `MAX_ADMIN_ECOSYSTEM_ADJUSTMENT = 500`, `MAX_ADMIN_POLICING_ADJUSTMENT = 50`.
- Obey `DESIGN.md` on all UI changes (no eyebrows/kickers, no emoji icons, `lucide-react`, `tabular-nums`, `min-h-11` touch targets).

## Review Focus

1. **`QUICK_PLANTING` claim emit failure:** When `events.send` throws, `isClaimed`, `claimedAmount`, and `localBounty.bountyClaimed` MUST roll back cleanly; rollback MUST refuse if any non-`CANCELLED` `CLAIM_REWARD` `Payment` exists (pinned in Task 2).
2. **Expiry queue wedge & stranded `CLAIMED` rows:** When >100 overdue `CLAIMABLE` rows are blocked by `INITIALIZED` payments, unblocked overdue claims behind them MUST still expire; `CLAIMABLE` rows with a `COMPLETED` `Payment` MUST reconcile to `CLAIMED` without returning Pi to the Pot; stranded `CLAIMED` rows past `15m` grace with no active payment MUST revert to `CLAIMABLE` (or `EXPIRED` + pot credit if past `expiresAt`) (pinned in Task 2).
3. **Pot conservation & duplicate event safety:** `splitAmountAcrossOpenPots` MUST conserve exact stroops (`sum === floorToStroops(amount)`), route dust to highest-fraction pot, reject fractions not summing to `1.0 ± 1e-6`, and `updatePots` MUST treat duplicate events for the same `paymentId` as no-ops via `potCreditedAt` CAS (pinned in Task 3).
4. **Track-1/Track-2 referral & overturn symmetry:** Bounty trees MUST mint `0` `REFERRAL` shares; overturning an authentic open-world `PLANTING`/`SURVIVAL_90D` milestone with no other qualifying open-world milestone MUST revoke `REFERRAL_ACTIVATE`/`REFERRAL_90D` in `OPEN` epochs and clear `referralActivatedAt`/`referralSurvivalBonusAt`; overturning `FAKE -> AUTHENTIC` MUST restore open-world `WORK` shares without exceeding the `500` operational soft cap or granting third-party-reported planters a policing point (pinned in Task 4).
5. **Small-amount formatting & payment state honesty:** `0.005` Pi MUST NOT round to `0.01` in `formatPiAmount`; epoch claim UI MUST report `"Claim submitted"` (never claiming Pi arrived before `paymentStatus === "COMPLETED"`) and gracefully handle missing optional fields (pinned in Task 5).

---

### Task 1: Consolidated Additive Prisma Schema, Migration SQL, & Config Constants

**Files:**
- Modify: `prisma/schema/payments.prisma`, `prisma/schema/epochs.prisma`, `prisma/schema/bounty.prisma`, `prisma/schema/tree.prisma`, `prisma/schema/policing.prisma`, `prisma/schema/user.prisma`
- Create: `prisma/migrations/20261228190000_tighten_core_domains/migration.sql`
- Modify: `config/rules.ts`, `types/config.d.ts`
- Test: `config/__tests__/rules-r2.test.ts`

**Interfaces:**
- Produces:
  - `Payment.potCreditedAt: DateTime?` + `@@index([type, purposeId])`
  - `RewardEpoch_one_open_epoch` partial unique SQL index (`WHERE "status" = 'OPEN'`)
  - `ParticipantReward.claimedAmount: Float?`
  - `TreeMilestone.contestReason: String?`, `TreeMilestone.rejectedAt: DateTime?`
  - `DisputePanelAssignment` model + relations on `TreeReport` (`panelAssignments`) and `User` (`disputePanelAssignments`)
  - `RecommendationDebitKind` enum (`FREE_CREDIT | POINTS`), `TreeRecommendation.debitKind`, `TreeRecommendation.pointsDebited`
  - `epochEconomyConfig.claimReconcileGraceMinutes: 15`, `MAX_ADMIN_ECOSYSTEM_ADJUSTMENT = 500`, `MAX_ADMIN_POLICING_ADJUSTMENT = 50`

- [ ] **Step 1: Add failing config assertions in `config/__tests__/rules-r2.test.ts`**
- [ ] **Step 2: Run `pnpm test config/__tests__/rules-r2.test.ts` (verify RED)**
- [ ] **Step 3: Apply additive Prisma schema edits, author PG 13.4 `migration.sql`, and update `config/rules.ts` + `types/config.d.ts`**
- [ ] **Step 4: Run `pnpm exec prisma validate`, `pnpm exec prisma generate`, `pnpm exec tsc --noEmit`, `pnpm test config/__tests__/` (verify GREEN)**
- [ ] **Step 5: Commit schema, migration SQL, and config**

---

### Task 2: Quick-Bounty Emit Rollback, Stranded-Claim Reconciliation Cron, & Unblocked Expiry Pagination

**Files:**
- Modify: `lib/payments/types/ports.ts`, `lib/payments/core/payouts.ts`, `lib/payments/adapters/prisma-payouts.ts`, `lib/payments/testing/stores-payouts.ts`, `lib/payments/testing/stores-state.ts`
- Modify: `lib/epochs/types.ts`, `lib/epochs/adapters.ts`, `lib/epochs/workers.ts`, `lib/epochs/testing.ts`, `lib/epochs/index.ts`
- Create: `inngest/functions/epochs/reconcile-stranded-claims.ts`
- Modify: `app/api/inngest/route.ts`
- Test: `lib/payments/__tests__/core-claim-reward.test.ts`, `lib/epochs/__tests__/reconcile-and-expiry.test.ts`

**Interfaces:**
- Produces: `BountyQuickClaimRollbackInput`, `BountyClaimStorePort.rollbackQuickClaim`, `EpochReconcileResult`, `EpochStore.reconcileStrandedClaims`, `EpochWorkers.reconcileStrandedClaims`, Inngest function `reconcileStrandedClaims` (`id: "epochs/stranded-claims.reconcile"`, cron `"30 */2 * * *"`).

- [ ] **Step 1: Write failing tests covering quick-bounty rollback, active-payment rollback refusal, expiry pagination past >100 `INITIALIZED`-blocked claims, `COMPLETED`-payment reconciliation inside expiry, and stranded claim recovery (epoch, tranche, quick)**
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement rollback, unblocked expiry pagination, `reconcileStrandedClaims`, testing mirrors, and Inngest cron registration**
- [ ] **Step 4: Run `pnpm test lib/payments lib/epochs`, `tsc`, `lint` (verify GREEN)**
- [ ] **Step 5: Commit & run cross-family review (`muse-ember-1.1`, `medium`)**

---

### Task 3: Stroop-Exact Pot Splits, `potCreditedAt` Idempotency, `groupBy` Epoch Scale, & Backlog Close Fix

**Files:**
- Create: `lib/payments/rules/pots.ts`, `lib/payments/adapters/prisma-pot-reconcile.ts`, `inngest/functions/pots/reconcile-uncredited-pots.ts`
- Modify: `lib/payments/rules/index.ts`, `inngest/client.ts`, `lib/payments/types/domain.ts`, `lib/payments/workers/post-completion.ts`, `inngest/functions/pots/update-pots.ts`, `app/api/inngest/route.ts`
- Modify: `lib/epochs/types.ts`, `lib/epochs/core.ts`, `lib/epochs/adapters.ts`, `lib/epochs/workers.ts`, `lib/epochs/testing.ts`
- Test: `lib/payments/__tests__/rules-pots.test.ts`, `lib/payments/__tests__/workers-post-completion.test.ts`, `lib/epochs/__tests__/scale-and-close.test.ts`

**Interfaces:**
- Produces: `splitAmountAcrossOpenPots`, `reconcileUncreditedPots`, Inngest cron `pots/uncredited-payments.reconcile` (`0 */4 * * *`), `EpochActiveEpochSummary.effectiveRatePi`, `EpochActiveEpochSummary.user.rolloverShares`, `EpochActiveEpochSummary.user.willRollOver`.

- [ ] **Step 1: Write failing tests for stroop conservation/dust/sum-to-1 invariant, `paymentId` on `pots/balance-updated`, `groupBy` adapter path, rollover/rate summary fields, late-close `startsAt = now`, and multi-epoch backlog drain (`MAX_CLOSE_PER_RUN = 5`)**
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement pot rules, `updatePots` CAS transaction, pot reconciliation cron, `groupBy` epoch reads, late-close anchor, and backlog drain**
- [ ] **Step 4: Run `pnpm test lib/payments lib/epochs`, `tsc`, `lint` (verify GREEN)**
- [ ] **Step 5: Commit & run cross-family review (`muse-ember-1.1`, `medium`)**

---

### Task 4: Track-1/Track-2 Referral Isolation, Overturn Symmetry, Soft-Cap Enforcement, Atomic Admin Adjustments, & Rescue Refill Freshness

**Files:**
- Modify: `lib/trees/rules/milestones.ts`, `lib/trees/rules/settlement.ts`, `lib/trees/adapters/shared.ts`, `lib/trees/adapters/policing-store.ts`, `lib/trees/testing/policing-store.ts`, `lib/trees/testing/state-ops.ts`, `lib/trees/types/domain.ts`, `lib/trees/adapters/lifecycle-store.ts`
- Modify: `lib/payments/adapters/prisma-payments.ts`, `lib/payments/testing/stores-u2a.ts`
- Modify: `lib/validations/admin/reward-user.ts`, `actions/admin/reward-user.ts`
- Test: `lib/trees/__tests__/rules-v2-dmrv.test.ts`, `lib/trees/__tests__/settlement-r2-epochs.test.ts`, `lib/trees/__tests__/core-policing-resolve-agreed-real.test.ts`, `lib/payments/__tests__/adapters-prisma-bounties.test.ts`, `actions/admin/__tests__/reward-user.test.ts`

- [ ] **Step 1: Write/update failing tests pinning open-world-only referral activation, referral share revocation on overturn (plus keeping when another authentic open-world milestone exists), `FAKE -> AUTHENTIC` `WORK` share restoration, `500` soft cap on maturity/overturn credits, planter policing refund only when reporter === planter, exact `minCreatorPoints` (5) bounty deposit refund, capped atomic `admin/reward-user`, and fresh post-increment rescue refill balance**
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement domain rule/adapter/action updates and update affected test expectations**
- [ ] **Step 4: Run `pnpm test lib/trees lib/payments actions/admin`, `tsc`, `lint` (verify GREEN)**
- [ ] **Step 5: Commit & run cross-family review (`muse-ember-1.1`, `medium`)**

---

### Task 5: Frontend Economic Transparency, Precision, Verified Referrals, & Docs Sync

**Files:**
- Modify: `lib/queries/types.ts`, `lib/queries/epochs.ts`, `lib/queries/stats.ts`, `lib/queries/profile.ts`, `lib/queries/index.ts`
- Modify: `app/api/epochs/summary/route.ts`, `lib/validations/epoch-rewards.ts`, `lib/validations/profile.ts`
- Modify: `app/app/rewards/_components/rewards-format.ts`, `rewards-dashboard.tsx`, `epoch-panel.tsx`, `account-card.tsx`
- Modify: `app/(marketing)/revenue-pots/_components/pots.tsx`
- Modify: `app/app/referrals/_components/user-referrals.tsx` (+ referral leaderboard caller)
- Modify: `app/app/exchange/ecosystem/_components/exchange-data-table.tsx`
- Modify: `content/docs/points-and-rewards.mdx`, `content/docs/local-bounties-and-escrow.mdx`
- Test: `lib/queries/__tests__/*`, `app/app/rewards/_components/__tests__/rewards-format.test.ts`

- [ ] **Step 1: Write failing tests for `formatPiAmount` (`0.005` -> `"0.005"`, `0` -> `"0.00"`, `1.25` -> `"1.25"`), `queryReservedEpochClaimsPi`, and verified referral counts/leaderboard**
- [ ] **Step 2: Run targeted tests (verify RED)**
- [ ] **Step 3: Implement API enrichment, rewards/pots/referrals/exchange UI updates, and docs sync**
- [ ] **Step 4: Run targeted tests, `tsc`, `lint`, commit, and run cross-family review (`muse-ember-1.1`, `medium`)**
- [ ] **Step 5: Run whole-branch cross-family review (`glm-5.3`, `high`) against `git diff develop..HEAD`, fix findings, run full verification (`prisma validate`, `prisma generate`, `tsc --noEmit`, `lint`, `test`, `build`), and hand back for Antigravity High-Stakes Merge Review**
