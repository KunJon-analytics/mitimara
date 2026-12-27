# MitiMara v2 Release 2 — Non-Dilutive Epoch Economy & Full Pot Payouts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace MitiMara's inflationary `PointsForPiExchange` model with a non-dilutive Dual-Track Economy — Track 1 pre-funded `SURVIVAL_ESCROW` Local Bounties (`30% / 35% / 35%` tranches) and Track 2 capped 28-day Reward Epochs across `WORK`, `POLICING`, and `REFERRAL` pools — while separating operational Ecosystem Points from Pi claims, making Subscriptions non-dilutive utility perks, activating zero-Sybil Referral payouts, and migrating existing Mainnet Pioneers cleanly via a one-time Genesis Epoch credit.

**Architecture:** Extend the multi-file Prisma schema (`prisma/schema/epochs.prisma`, `bounty.prisma`, `payments.prisma`, `user.prisma`), introduce a new env-free deep module `lib/epochs/` (`types`, `rules`, `core`, `adapters`, `workers`, `testing`, lazy `index.ts`), switch `lib/trees/` settlement from legacy point minting to operational refills + `EpochShare` credits (zero shares on Local Bounty trees), extend `lib/payments/` with `EPOCH_PAYOUT` A2U settlement, `SURVIVAL_ESCROW` tranche claims (never double-deducting the `10%` deposit tax), and non-dilutive `SUBSCRIBE` fulfillment, and update `/app/rewards` + `/revenue-pots` + public docs.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7.10.1 (multi-file schema, Neon Postgres), Inngest 4 (`4.28.0`), Pi SDK + `pi-backend`, Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-27-economic-and-verification-v2-design.md](../specs/2026-12-27-economic-and-verification-v2-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)
**Prerequisite:** Release 1 ([2026-12-27-release-1-verification-dmrv.md](./2026-12-27-release-1-verification-dmrv.md)) merged and verified on `develop`.

## Global Constraints

- **Ask-First gates (`AGENTS.md`):** Never run Prisma migrations or Genesis backfill against any database without explicit founder approval (`develop` testnet burn-in mandatory before `main`). Never change `package.json` / `pnpm-lock.yaml` or touch `.env*`.
- **Multi-file Prisma schema:** Add all R2 epoch models in `prisma/schema/epochs.prisma` and extend `bounty.prisma`, `payments.prisma`, and `user.prisma` without dropping any legacy columns or `PointsForPiExchange` history.
- **No double-tax deduction on Local Bounties:** Existing `completeU2A` (`lib/payments/adapters/prisma-payments.ts`) already initializes `LocalBounty.bountyClaimed = floorToStroops(totalBounty * 0.10)`. Remaining escrow `totalBounty - bountyClaimed` is ALREADY `netEscrowPi (90%)`. Never subtract `10%` twice.
- **Zero-env domain seams:** `lib/epochs/{types,rules,core,workers,adapters,testing}` and `lib/payments/{types,rules,core,workers,adapters}` MUST NOT import `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, or `next/*`.
- **Stroop-exact money math:** Floor every Pi amount via `floorToStroops` (`1e7` stroops) and guard all Pot/Claim/Bounty transitions in `Serializable` transactions with `withSerializableRetry`.
- **Preserve existing public Pots:** Keep the 4 `Pot` names (`Planter / Verifier Rewards Pot`, `Community Policing Rewards Pot`, `Referral Rewards Pot`, `Platform Development Pot`) and `70 / 5 / 5 / 20` split ratios untouched.
- **Windows PowerShell 5.1:** Use `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **Verification & High-Stakes Review:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test` (+ `pnpm build` on Task 6). Because Release 2 touches Pi money settlement, Epoch payouts, and Prisma migrations, it MUST pass cross-family review (`opencode-go/glm-5.3` `high`) AND Antigravity high-stakes merge review before merging.

## Review Focus

1. **Quiet-epoch windfall & 10% whale cap interaction:** When only 1 User plants 1 tree in an epoch with a `1,000 Pi` pot (`budget = 250 Pi`), `MAX_PI_PER_SHARE.WORK (0.005)` MUST cap their payout at `0.15 Pi` (`30 * 0.005`) leaving `249.85 Pi` untouched in the Pot; when `>= 10` earners exist and one whale holds `50%` of shares, the `10%` concentration cap MUST cap the whale at `10%` of `budgetPi` and redistribute excess proportionally without ever pushing other users above `MAX_PI_PER_SHARE` (pinned in Task 2).
2. **Dust rollover & zero-loss accounting:** A User whose epoch payout computes to `0.004 Pi` (`< 0.01 Pi`) MUST NOT produce a blockchain payout row and MUST receive an exact `ROLLOVER` `EpochShare` in `epochNumber + 1` with zero Pot decrement in the closing epoch (pinned in Tasks 2, 3).
3. **Zero double-tax & empty-tranche sweep on `SURVIVAL_ESCROW`:** A `100 Pi` `SURVIVAL_ESCROW` bounty books `10 Pi` tax to `bountyClaimed` on deposit, splits `90 Pi` (`netEscrowPi`) into `27 / 31.5 / 31.5 Pi` tranches (`bountyClaimed <= 100 Pi`), sweeps any survival tranche with `0` verified surviving trees cleanly to `Planter / Verifier Rewards Pot`, and never retroactively claws back live `QUICK_PLANTING` bounties (pinned in Task 5).
4. **Local Bounty anti-double-dipping & report revocation:** Trees linked to a `LocalBounty` MUST mint `0` Track 2 `EpochShare` rows; an upheld `TreeReport` MUST revoke all unsettled (`OPEN` epoch) `EpochShare` rows tied to that milestone without going negative or crashing if the epoch already settled (pinned in Task 4).
5. **Zero-Sybil Referral & non-dilutive `SUBSCRIBE`:** Signing up via referral grants `0` shares; first `AUTHENTIC` `PLANTING` grants `10` Referral shares exactly once (`referralActivatedAt` idempotent guard); first `AUTHENTIC` `SURVIVAL_90D` grants `5` shares once (`referralSurvivalBonusAt`); `SUBSCRIBE (1 Pi)` grants `+100` operational points + `30d` `supporterUntil` + `3` `freeAiRecsRemaining` and ZERO `EpochShare` rows (pinned in Tasks 4, 5).

---

### Task 1: Multi-File Prisma Schema R2 Additions (`epochs.prisma`, `bounty.prisma`, `payments.prisma`, `user.prisma`), `config/rules.ts`, & `GLOSSARY.md`

**Files:**
- Create: `prisma/schema/epochs.prisma`
- Modify: `prisma/schema/bounty.prisma`
- Modify: `prisma/schema/payments.prisma`
- Modify: `prisma/schema/user.prisma`
- Create: `prisma/migrations/<timestamp>_r2_epoch_economy/migration.sql` *(via `--create-only` once founder approves)*
- Modify: `config/rules.ts`
- Modify: `types/config.d.ts`
- Modify: `GLOSSARY.md`
- Test: `config/__tests__/rules-r2.test.ts`

**Interfaces:**
- Consumes: Release 1 multi-file Prisma schema (`prisma/schema/`), `config/rules.ts`, `lib/pots/constants.ts`.
- Produces:
  - `prisma/schema/epochs.prisma`: `RewardEpoch`, `EpochStatus` (`OPEN | SETTLING | SETTLED`), `EpochPool` (`WORK | POLICING | REFERRAL`), `EpochShare`, `EpochShareSource` (`MILESTONE_PLANTING | MILESTONE_90D | MILESTONE_365D | LOCAL_VERIFY | JURY_VERIFY | HONEYPOT_PASS | POLICING_REPORT | DISPUTE_PANEL | REFERRAL_ACTIVATE | REFERRAL_90D | ROLLOVER | GENESIS_MIGRATION`), `EpochShareStatus` (`ACTIVE | REVOKED`), `EpochPayoutClaim`, `EpochPayoutStatus` (`CLAIMABLE | CLAIMED | EXPIRED`).
  - `prisma/schema/bounty.prisma`: `LocalBountyMode` (`QUICK_PLANTING | SURVIVAL_ESCROW`), `LocalBounty.mode`, `survival90SweptAt`, `survival365SweptAt`, and `BountyTrancheReward` (`@@unique([localBountyId, userId, stage])`) leaving legacy `ParticipantReward` untouched.
  - `prisma/schema/payments.prisma`: `PiTransactionType.EPOCH_PAYOUT`.
  - `prisma/schema/user.prisma`: `supporterUntil`, `freeAiRecsRemaining`, `lastOperationalRefillAt`, `referralActivatedAt`, `referralSurvivalBonusAt`, plus relations to `EpochShare`, `EpochPayoutClaim`, `BountyTrancheReward`.
  - `config/rules.ts` exports: `epochEconomyConfig` (`epochDurationDays: 28`, `potReleaseFraction: 0.25`, `minActivePotPi: 0.4`, `minClaimPi: 0.01`, `claimExpiryDays: 90`, `workConcentrationCap: 0.1`, `workConcentrationMinEarners: 10`, `maxPiPerShare: { WORK: 0.005, POLICING: 0.02, REFERRAL: 0.01 }`), `epochShareWeights` (`planting: 30`, `survival90d: 35`, `survival365d: 35`, `localVerify: 8`, `juryVerify: 3`, `honeypotPass: 3`, `policingReport: 10`, `disputePanel: 3`, `referralActivate: 10`, `referral90d: 5`), `operationalPointsConfig` (`plantingRefill: 5`, `verifyRefill: 1`, `activitySoftCap: 500`, `rescueRefillAmount: 5`, `rescueRefillCooldownDays: 30`, `supporterDurationDays: 30`, `supporterFreeAiRecs: 3`), `survivalEscrowConfig` (`defaultMinPi: 10`, `trancheFractions: { PLANTING: 0.3, SURVIVAL_90D: 0.35, SURVIVAL_365D: 0.35 }`, `day90UnlockOffsetDays: 120`, `day365UnlockOffsetDays: 410`).

- [ ] **Step 1: Write failing config tests in `config/__tests__/rules-r2.test.ts`**
  Assert exact spec values: `epochDurationDays === 28`, `potReleaseFraction === 0.25`, `minActivePotPi === 0.4`, `minClaimPi === 0.01`, `claimExpiryDays === 90`, `maxPiPerShare` (`0.005`, `0.02`, `0.01`), `epochShareWeights` (`30 + 35 + 35 === 100`), `survivalEscrowConfig.trancheFractions` sum to `1.0`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test config/__tests__/rules-r2.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Create `prisma/schema/epochs.prisma`, update `bounty.prisma`, `payments.prisma`, `user.prisma`, `config/rules.ts`, `types/config.d.ts`, and `GLOSSARY.md` (`Reward Epoch`, `Epoch Share`)**

- [ ] **Step 4: Validate Prisma multi-file schema, generate client, and run tests**
  Run: `pnpm exec prisma validate; if ($LASTEXITCODE -eq 0) { pnpm exec prisma generate }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add prisma/schema config/rules.ts config/__tests__/rules-r2.test.ts types/config.d.ts GLOSSARY.md
  git commit -m "feat(schema): add r2 epoch economy and survival escrow prisma models and rules"
  ```

---

### Task 2: Env-Free `lib/epochs/` Types & Pure Settlement Math (`types.ts`, `rules.ts`)

**Files:**
- Create: `lib/epochs/types.ts`
- Create: `lib/epochs/rules.ts`
- Test: `lib/epochs/__tests__/rules.test.ts`

**Interfaces:**
- Consumes: `epochEconomyConfig`, `epochShareWeights` (`@/config/rules`), `floorToStroops` (`@/lib/payments/rules`).
- Produces (`lib/epochs/rules.ts`):
  - `computePoolBudgetPi(potBalance: number): number` (`potBalance >= 0.40 ? floorToStroops(potBalance * 0.25) : 0`)
  - `planEpochPoolSettlement(input: { pool: EpochPool; budgetPi: number; userShares: readonly { userId: string; shares: number }[]; expiresAt: Date }): EpochPoolSettlementPlan`
    - Returns `{ claims: { userId: string; shares: number; amountPi: number; expiresAt: Date }[]; rollovers: { userId: string; shares: number }[]; totalAllocatedPi: number; unspentBudgetPi: number; effectiveRate: number }`.
    - Enforces: (a) `0` shares or `0` budget → empty claims + `unspentBudgetPi = budgetPi`; (b) iterative `10%` single-user share-of-budget cap for `WORK` pool when `distinctEarners >= 10` (redistributing capped excess proportionally across uncapped earners); (c) `effectiveRate = min(budgetPi / totalShares, maxPiPerShare[pool])` (never allowing redistribution to push any user above `maxPiPerShare[pool]`); (d) stroop flooring `floorToStroops(...)`; (e) `amountPi < 0.01` routed to `rollovers` (zero claim, zero pot deduction); (f) strict invariant `totalAllocatedPi <= budgetPi`.
  - `buildEpochEventId`: deterministic event IDs for `epochSettled(epochNumber)`, `claimPayout(claimId)`, `tgEpochSettled(epochNumber)`.

- [ ] **Step 1: Write failing pure math tests in `lib/epochs/__tests__/rules.test.ts`**
  Pin **Review Focus #1 & #2**:
  - `computePoolBudgetPi(0.3999) === 0`, `computePoolBudgetPi(0.4) === 0.1`, `computePoolBudgetPi(100) === 25`.
  - Quiet-epoch windfall ceiling: `budgetPi = 250`, 1 earner with `30` `WORK` shares → `amountPi === 0.15` (`30 * 0.005`), `unspentBudgetPi === 249.85`.
  - Busy-epoch pro-rata dilution below ceiling: `budgetPi = 10`, `10,000` `WORK` shares → `effectiveRate = 0.001`, total allocated `<= 10`.
  - 10% whale concentration cap (`WORK` pool, `10` earners: 1 whale with `5,000` shares + 9 users with `500` shares each, `budgetPi = 100`): whale capped at `<= 10 Pi`, remaining 9 split remaining budget proportionally while staying `<= userShares * 0.005`.
  - Under-10 earners (`9` earners, 1 whale with `5,000` shares): concentration cap does NOT trigger; ceiling `0.005` still holds.
  - Dust rollover: earner with `userPi = 0.0049` (`< 0.01`) moves to `rollovers` with exact original `shares`, zero claim created, `totalAllocatedPi` excludes dust.
  - Multi-pool ceilings: `POLICING` caps at `0.02 Pi/share`, `REFERRAL` caps at `0.01 Pi/share`, neither applies `WORK`'s 10% concentration cap.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/epochs/__tests__/rules.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/epochs/types.ts` and `lib/epochs/rules.ts`**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/epochs; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/epochs/types.ts lib/epochs/rules.ts lib/epochs/__tests__/rules.test.ts
  git commit -m "feat(epochs): add env-free types and stroop-safe epoch settlement math"
  ```

---

### Task 3: `lib/epochs/` Core, Prisma `Serializable` Adapters, Workers, Test Harness, & Inngest Crons

**Files:**
- Create: `lib/epochs/core.ts`
- Create: `lib/epochs/adapters.ts`
- Create: `lib/epochs/workers.ts`
- Create: `lib/epochs/testing.ts`
- Create: `lib/epochs/index.ts`
- Modify: `inngest/client.ts`
- Create: `inngest/functions/epochs/close-reward-epoch.ts` (daily cron checking `endsAt <= now`)
- Create: `inngest/functions/epochs/expire-unclaimed-payouts.ts` (daily cron sweeping `CLAIMABLE` claims past `expiresAt` back to originating `Pot`)
- Modify: `app/api/inngest/route.ts` (register both crons)
- Test: `lib/epochs/__tests__/core-and-workers.test.ts`

**Interfaces:**
- Consumes: Task 2 `lib/epochs/rules.ts`, `withSerializableRetry` (`@/lib/shared/prisma-errors`), `pots` (`@/lib/pots/constants`), `payments/app-to-user` event contract.
- Produces (`EpochService`, `EpochWorkers`):
  - `epochService.claimEpochPayout(caller: PaymentCaller, claimId: string): Promise<Settled<{ claimId: string; amountPi: number }>>` — `Serializable` TX validating ownership, `CLAIMABLE`, `expiresAt > now`, flipping `CLAIMABLE → CLAIMED`, emitting deterministic `payments/app-to-user` (`type: "EPOCH_PAYOUT"`, `purpose: claimId`, `amount: amountPi`, `uid: caller.uid`).
  - `epochService.getActiveEpochSummary(userId?: string)` — live epoch number, countdown, pool budgets, total active shares per pool, and caller's estimated payout.
  - `epochWorkers.closeDueEpoch(steps)` — atomic `Serializable` transition `OPEN → SETTLING → SETTLED`, opens `epochNumber + 1` (`startsAt = old.endsAt`, `endsAt = startsAt + 28d`, snapshotting `computePoolBudgetPi` from post-deduction pot balances), creates `EpochPayoutClaim` rows, decrements each `Pot` by `totalAllocatedPi`, inserts `ROLLOVER` `EpochShare` rows in `epochNumber + 1`, and emits Telegram summary.
  - `epochWorkers.expireUnclaimedPayouts(steps)` — atomic `Serializable` batch (`take: 100`) flipping expired `CLAIMABLE → EXPIRED` and crediting `amountPi` back to originating `Pot`.

- [ ] **Step 1: Write failing core/worker tests in `lib/epochs/__tests__/core-and-workers.test.ts`**
  Pin:
  - `closeDueEpoch` is a no-op before `endsAt`, settles cleanly once `now >= endsAt`, is 100% idempotent on Inngest step replay / `failAt` crash injection, rolls dust shares into `epochNumber + 1`, and snapshots next epoch's budgets from *post-settlement* pot balances.
  - `claimEpochPayout` rejects wrong user (`403`), already claimed (`409`), expired (`409`), and emits deduplicated `payments/app-to-user` (`type: "EPOCH_PAYOUT"`) on success.
  - `expireUnclaimedPayouts` returns expired `CLAIMABLE` amounts to exact originating `Pot` (`WORK`, `POLICING`, or `REFERRAL`) without double-crediting on retry.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/epochs/__tests__/core-and-workers.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/epochs/{core,adapters,workers,testing,index}.ts`, Inngest crons, and register in `app/api/inngest/route.ts`**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/epochs; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/epochs inngest/functions/epochs inngest/client.ts app/api/inngest/route.ts
  git commit -m "feat(epochs): add epoch settlement workers, payout claiming, and expiry crons"
  ```

---

### Task 4: Switch Tree, Policing, & Referral Settlement to Three-Ledger Operational Points + Epoch Shares (`lib/trees/`)

**Files:**
- Modify: `lib/trees/rules/settlement.ts`
- Modify: `lib/trees/rules/milestones.ts`
- Modify: `lib/trees/adapters/lifecycle-evidence.ts`
- Modify: `lib/trees/adapters/jury-store.ts`
- Modify: `lib/trees/adapters/policing-store.ts`
- Modify: `lib/trees/adapters/shared.ts`
- Modify: `lib/trees/core.ts`
- Create: `actions/rewards/claim-operational-refill.ts`
- Test: `lib/trees/__tests__/settlement-r2-epochs.test.ts`

**Interfaces:**
- Consumes: `epochShareWeights`, `operationalPointsConfig` (`@/config/rules`), `RewardEpoch (status: OPEN)` & `EpochShare` Prisma models.
- Produces:
  - Updated milestone settlement planner (R2 mode):
    - Refunds operational stake + capped operational refill (`+5` authentic `PLANTING`, `+1` accurate verify, clamped so activity refill never exceeds `500` operational points).
    - **If `tree.localBountyId !== null`:** mints **`0` Track 2 `EpochShare` rows** and increments `BountyTrancheReward` (for `SURVIVAL_ESCROW`) or `ParticipantReward` (for `QUICK_PLANTING`).
    - **If `tree.localBountyId === null` (open-world):** mints `WORK` `EpochShare` rows in active `OPEN` `RewardEpoch` (`30` `PLANTING`, `35` `SURVIVAL_90D`, `35` `SURVIVAL_365D`, `8` local verify, `3` jury verify / honeypot pass) keyed by unique `(pool, sourceType, sourceId, userId)`.
    - **Zero-Sybil Referral Activation:** On planter's first `AUTHENTIC` `PLANTING` milestone when `planter.referrer !== null && planter.referralActivatedAt === null`, atomically sets `referralActivatedAt = now` and mints `10` `REFERRAL` `EpochShare` for referrer. Same pattern for first `AUTHENTIC` `SURVIVAL_90D` (`referralSurvivalBonusAt`, `5` shares).
  - Updated Dispute/Report resolution planner:
    - Upheld outsider report mints `10` `POLICING` `EpochShare` for reporter + `3` `POLICING` shares for each aligned Dispute Panelist.
    - Revokes (`status: "REVOKED"`) any `ACTIVE` `EpochShare` rows belonging to the overturned milestone in an `OPEN` epoch (no-op if epoch already `SETTLED` — Trust Score slash still applies).
  - `treeLifecycle.claimOperationalRefill(caller)`: grants `+5` operational Ecosystem Points once per `30 days` (`lastOperationalRefillAt`) ONLY when `points < 5`, `pendingTrees === 0`, and `trustTier !== "RESTRICTED"`.

- [ ] **Step 1: Write failing tests in `lib/trees/__tests__/settlement-r2-epochs.test.ts`**
  Pin **Review Focus #4 & #5**:
  - Open-world `PLANTING` authentic → mints `30` `WORK` shares + refunds stake + `+5` refill (capped at `500`).
  - Local Bounty `PLANTING` authentic → mints **`0`** `WORK` shares and increments `BountyTrancheReward (stage: PLANTING)` for `SURVIVAL_ESCROW` or `ParticipantReward` for `QUICK_PLANTING`.
  - Referred planter's 1st authentic `PLANTING` → sets `referralActivatedAt` and mints `10` `REFERRAL` shares for referrer; 2nd authentic `PLANTING` mints `0` additional referral shares. 1st authentic `SURVIVAL_90D` sets `referralSurvivalBonusAt` and mints `5` shares once.
  - Upheld outsider `TreeReport` on open-epoch milestone → marks planter's & colluding verifiers' `EpochShare` rows `REVOKED`, mints `10` `POLICING` shares for reporter and `3` per aligned panelist; on already-settled epoch → skips share revocation cleanly without error.
  - `claimOperationalRefill` rejects `RESTRICTED` tier, rejects `points >= 5`, rejects pending trees, rejects within `30d` cooldown, and credits `+5` when eligible.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/trees/__tests__/settlement-r2-epochs.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement R2 settlement updates in `lib/trees/` and `actions/rewards/claim-operational-refill.ts`**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/trees; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/trees actions/rewards/claim-operational-refill.ts
  git commit -m "feat(trees): switch settlement to three-ledger operational points, epoch shares, and zero-sybil referrals"
  ```

---

### Task 5: Track 1 `SURVIVAL_ESCROW` Tranches, `EPOCH_PAYOUT` A2U, Non-Dilutive `SUBSCRIBE`, & Legacy Exchange Sunset (`lib/payments/` + `lib/local-bounty/` + `lib/ai/`)

**Files:**
- Modify: `lib/payments/types/domain.ts`
- Modify: `lib/payments/rules/u2a.ts` (add `EPOCH_PAYOUT` to `isA2UPaymentType`)
- Modify: `lib/payments/rules/payouts.ts` (add `decideSurvivalTrancheClaim`; mark legacy `decideExchangeReserve` sunsetted)
- Modify: `lib/payments/rules/notices.ts` (display label `"Epoch Payout"` for `EPOCH_PAYOUT`)
- Modify: `lib/payments/adapters/prisma-payments.ts` (`SUBSCRIBE` grants `+100` operational points + `30d` `supporterUntil` + `3` `freeAiRecsRemaining`; zero Epoch Shares)
- Modify: `lib/payments/adapters/prisma-payouts.ts` (branch `claim` by `QUICK_PLANTING` vs `SURVIVAL_ESCROW` `BountyTrancheReward`, never double-deducting `10%` tax)
- Modify: `lib/local-bounty/utils.ts` (add `getTrancheBudgetPi(totalBounty, tax, stage)` and `getTrancheUnlockDate(endDate, stage)`)
- Modify: `actions/local-bounty/create-bounty.ts` & `lib/validations/local-bounty/` (default `SURVIVAL_ESCROW` for `totalBounty >= 10 Pi`, allow `QUICK_PLANTING` for `< 10 Pi`)
- Modify: `lib/ai/recommender.ts` & `lib/ai/adapters/persistence.ts` (consume `freeAiRecsRemaining` before debiting `2` operational points for active supporters)
- Create: `app/api/payments/epoch/[claimId]/claim/route.ts`
- Create: `app/api/payments/bounty-tranche/[trancheRewardId]/claim/route.ts`
- Create: `inngest/functions/bounties/sweep-empty-tranches.ts` (daily cron sweeping expired `SURVIVAL_ESCROW` tranches with `0` verified surviving trees into `Planter / Verifier Rewards Pot`)
- Modify: `app/api/inngest/route.ts` (register `sweepEmptyBountyTranches`)
- Modify: `actions/rewards/exchange-points.ts` (return clear sunset notice directing Users to `/app/rewards`)
- Test: `lib/payments/__tests__/r2-escrow-and-payouts.test.ts`
- Test: `lib/ai/__tests__/recommender-supporter.test.ts`

**Interfaces:**
- Consumes: Task 1 schema & `survivalEscrowConfig`, Task 3 `epochService.claimEpochPayout`.
- Produces:
  - `POST /api/payments/epoch/[claimId]/claim` (authenticated `withCaller`) → calls `epochService.claimEpochPayout`.
  - `POST /api/payments/bounty-tranche/[trancheRewardId]/claim` (authenticated `withCaller`) → settles `SURVIVAL_ESCROW` tranche claim (`PLANTING` after `endDate`, `SURVIVAL_90D` after `endDate + 120d`, `SURVIVAL_365D` after `endDate + 410d`), increments `LocalBounty.bountyClaimed` bounded by `<= totalBounty`, and emits `payments/app-to-user` (`CLAIM_REWARD`).
  - `sweepEmptyBountyTranches`: if `now > endDate + 120d` (or `+410d`) and zero `BountyTrancheReward` rows exist for that stage, atomically increments `LocalBounty.bountyClaimed` by the tranche budget, sets `survival90SweptAt` / `survival365SweptAt`, and credits `Planter / Verifier Rewards Pot`.

- [ ] **Step 1: Write failing tests in `lib/payments/__tests__/r2-escrow-and-payouts.test.ts` and `lib/ai/__tests__/recommender-supporter.test.ts`**
  Pin **Review Focus #3 & #5**:
  - `100 Pi` `SURVIVAL_ESCROW` bounty deposit books `10 Pi` tax to `bountyClaimed`; tranche budgets compute to `27 Pi` (`PLANTING`), `31.5 Pi` (`90D`), `31.5 Pi` (`365D`), sum `= 90 Pi`, `tax + tranches = 100 Pi` (never `81 Pi` double-tax).
  - Live `QUICK_PLANTING` bounty with `bountyClaimed = 10` (tax) distributes full remaining `90 Pi` untouched.
  - `SURVIVAL_ESCROW` `SURVIVAL_90D` tranche rejects claims before `endDate + 120d`, pays surviving trees proportionally after `endDate + 120d`, and sweeps `31.5 Pi` to `Planter / Verifier Rewards Pot` if `0` trees survived (idempotent on repeat cron).
  - `isA2UPaymentType("EPOCH_PAYOUT") === true` and `getPaymentDisplayLabel("EPOCH_PAYOUT") === "Epoch Payout"`.
  - `SUBSCRIBE` U2A completion increments `points + 100`, extends `supporterUntil` by `30d`, sets `freeAiRecsRemaining += 3`, and creates `0` `EpochShare` rows.
  - `treeRecommender.request` consumes `1` `freeAiRecsRemaining` (zero point debit) when `supporterUntil > now && freeAiRecsRemaining > 0`, falling back to `2` operational points once exhausted (and refunding the free rec on event emit failure).

- [ ] **Step 2: Run tests to verify RED**
  Run: `pnpm test lib/payments/__tests__/r2-escrow-and-payouts.test.ts lib/ai/__tests__/recommender-supporter.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement Track 1 `SURVIVAL_ESCROW` claiming/sweeping, `EPOCH_PAYOUT` A2U support, non-dilutive `SUBSCRIBE`, supporter free AI recommendations, and legacy exchange sunset**

- [ ] **Step 4: Run tests and static checks**
  Run: `pnpm test lib/payments lib/local-bounty lib/ai; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/payments lib/local-bounty lib/ai app/api/payments actions/local-bounty actions/rewards/exchange-points.ts inngest/functions/bounties app/api/inngest/route.ts
  git commit -m "feat(payments): add survival escrow tranches, epoch a2u payouts, and non-dilutive subscriptions"
  ```

---

### Task 6: Mainnet Genesis Migration Script, Rewards/Revenue Pots UI, & Public Copy Alignment

**Files:**
- Create: `scripts/migrate-r2-epochs.ts` (idempotent R2 cutover: creates `RewardEpoch #1` snapshotting `25%` of each open pot, mints one-time `GENESIS_MIGRATION` `EpochShare` up to `100` shares/user for active legacy Users with `points > 10` and `>= 1` verified Tree/Verification, backfills `referralActivatedAt` for already-verified referred Users)
- Modify: `app/app/rewards/page.tsx` & `_components/` (live 28-day Epoch countdown, pool budgets, user shares & estimated payout, one-tap **Claim Epoch Payout** buttons, `SURVIVAL_ESCROW` tranche claims, Trust Tier card, operational rescue refill button when eligible)
- Modify: `app/app/exchange/ecosystem/page.tsx` (read-only historical archive banner + link to `/app/rewards`)
- Modify: `app/(marketing)/revenue-pots/page.tsx` (show live 28-day Epoch cap `25%` per active pool + active Epoch # & countdown alongside live Pot balances)
- Modify: `app/app/(geo-needed)/local-bounty/create/` (add `SURVIVAL_ESCROW` vs `QUICK_PLANTING` mode selector with `SURVIVAL_ESCROW` default for `>= 10 Pi`)
- Modify: `PRODUCT.md`, `.agents/product-marketing.md`, `components/marketing/home/how-it-works.tsx`, `components/marketing/home/faqs.tsx` (align all published rules & numbers directly to `config/rules.ts`)
- Test: `scripts/__tests__/migrate-r2-epochs.test.ts`

**Interfaces:**
- Consumes: Task 3 `epochService`, Task 5 `/api/payments/epoch/[claimId]/claim` & `/api/payments/bounty-tranche/[trancheRewardId]/claim`, `config/rules.ts`.
- Produces: Idempotent Genesis migration CLI (`pnpm exec tsx scripts/migrate-r2-epochs.ts --dry-run`), updated Rewards / Revenue Pots / Local Bounty UI obeying [DESIGN.md](../../../DESIGN.md), and synchronized product/marketing copy.

- [ ] **Step 1: Write failing Genesis migration tests in `scripts/__tests__/migrate-r2-epochs.test.ts`**
  Assert:
  - Creates `RewardEpoch #1` once with exact `25%` budgets (`>= 0.40 Pi` floor).
  - Dormant User (`points: 10`, `0` verified trees) gets `0` Genesis shares.
  - Active User (`points: 340`, `2` verified trees) gets `min(100, Math.floor((340 - 10) / 3)) === 100` Genesis shares and keeps `User.points === 340` operational points.
  - Active User (`points: 40`, `1` verified verification) gets `Math.floor((40 - 10) / 3) === 10` Genesis shares.
  - Referred User with `>= 1` verified Tree gets `referralActivatedAt` backfilled (preventing duplicate future credit).
  - Running script twice produces zero duplicate epochs or `EpochShare` rows (`@@unique` idempotent).

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test scripts/__tests__/migrate-r2-epochs.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `scripts/migrate-r2-epochs.ts`, Rewards/Revenue Pots/Bounty Creation UI updates, and public copy updates**
  Follow [DESIGN.md](../../../DESIGN.md) strictly (no emojis as UI icons, no eyebrows, light/dark mode parity, `tabular-nums` for Pi & share counts).

- [ ] **Step 4: Run full verification suite (including production Next.js build)**
  Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }`
  Expected: All 4 commands PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add scripts app components PRODUCT.md .agents/product-marketing.md
  git commit -m "feat(r2): add genesis migration script, epoch rewards ui, and updated public copy"
  ```
