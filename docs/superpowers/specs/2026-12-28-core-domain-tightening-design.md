# MitiMara Core Domain Tightening — Master Design Spec

**Date:** 2026-12-28
**Status:** Approved (4 Sequential Slices + 1 Consolidated Additive Prisma Migration)
**Target Branch Strategy:** Sequential branches off `develop` (Testnet rehearsal before any `main` merge)
**Scope:** Economic & Payout Reliability (Slice 1) · Local Bounty Hardening (Slice 2) · Tree Lifecycle & Policing Tightening (Slice 3) · Tree Recommendation Hardening (Slice 4)
**Glossary:** [GLOSSARY.md](../../../GLOSSARY.md)

---

## 1. Intent & Verified Audit Findings

Four parallel read-only audits across frontend and backend on `develop` (`83017f9`) verified strong core primitives (serializable transactions on milestone/epoch writes, stroop-exact epoch settlement math, PII-free AI vision allowlist, draft bounty privacy, and legacy `410` Points Exchange sunset), while uncovering concrete accounting, race, privacy, and FE/BE mismatches across four domains:

### Economic Model & Payouts (Slice 1)
- `QUICK_PLANTING` `claimReward` commits `isClaimed = true` + `bountyClaimed` then calls `emitSafely`, swallowing emit failures with zero rollback.
- `EpochPayoutClaim`, `BountyTrancheReward`, and `ParticipantReward` rows committed as claimed can strand forever if Inngest emission fails or the A2U payout worker cancels/exhausts retries.
- `expireUnclaimedPayouts` can permanently wedge behind a single stuck `INITIALIZED` payment because it does not paginate past blocked claims, and does not reconcile `COMPLETED`-payment `CLAIMABLE` rows.
- `updatePots` uses raw float `amount * revenueFraction` without stroop conservation, a sum-to-1 invariant, or `Payment.potCreditedAt` idempotency/reconciliation.
- `getActiveEpochSnapshot` and `settleDueEpoch` load all `EpochShare` rows into memory instead of DB `groupBy`; `Payment` lacks a `(type, purposeId)` index; `RewardEpoch` lacks a single-`OPEN`-epoch partial unique index.
- `closeDueEpoch` processes only one due epoch per daily run and pins `nextEpoch.startsAt` to the prior `endsAt`, shrinking the next cycle after downtime.
- Track-2 `REFERRAL` shares activate on Local Bounty trees (contradicting Track-1/Track-2 isolation); overturn revocations omit `REFERRAL_ACTIVATE`/`REFERRAL_90D`; overturning `FAKE -> AUTHENTIC` emits zero `WORK` shares.
- Operational `500` activity soft cap is bypassed by legacy maturity, report resolution, and undocumented `+15` (`minCreatorPoints * 3`) bounty creator points; `admin/reward-user` is non-atomic with no max cap; `claimOperationalRefill` returns stale pre-read `+ amount`; planter receives `+1` policing point on `AGREED`+fake even when someone else reported.
- Frontend gaps: epoch claim toast promises completion on submit without payment status or Pi Explorer link; `rewards-format.ts` rounds `0.005` to `0.01`; dust rollover and `"Settling soon"` state are hidden; banked `freeAiRecsRemaining` are hidden when inactive; `/revenue-pots` omits reserved `CLAIMABLE` epoch Pi; `noOfReferrals` counts unverified signups; legacy exchange empty-state still promises conversion.

### Local Bounty (Slice 2)
- `approveU2A` checks active payments outside a transaction (duplicate deposit and edit/delete TOCTOU races); `settleU2A` does not re-verify `endDate`/amount; client `onReadyForServerApproval` swallows axios errors.
- `sweepExpiredBountyTranches` runs at `endDate + 120/410d` even when trees planted near `endDate` still have open/in-jury survival milestones; claims open before late settlements finalize, enabling early-claimer dilution.
- `QUICK_PLANTING` remainders and `PLANTING` tranche dust strand forever; `ParticipantReward` lacks `claimedAmount` until Slice 1 adds it.
- `/app/rewards/bounty-contest/[rewardId]` lacks an owner check and `ParticipantReward.id` leaks in public bounty RSC payloads.
- `totalBounty` lacks 7dp stroop quantization and upper bound; yesterday-start drafts are creatable; creators can plant/verify in their own bounties; `stats-tab` sums `treesVerified` only; QUICK reward page rounds with `.toFixed(2)`; tranche claim copy instructs a Pi approval that never happens.

### Tree Lifecycle & Policing (Slice 3)
- `SURVIVAL_90D`/`365D` `VERIFIED_FAKE` or `EXPIRED_DEAD` leaves `Tree` as `ESTABLISHED` + `isAuthentic: true` with `"Planted"` badge.
- `createTreeReport` drops `milestoneId` and auto-picks the latest settled milestone, causing `AGREED` report resolution to flip the milestone and global `tree.isAuthentic` inconsistently.
- `FLAGGED` trees remain operable for local verification, jury claims, and survival evidence uploads.
- Dispute Panel lacks referral/pairwise collusion checks, has no persisted claim lease (`DisputePanelAssignment`), does not enforce expiry on vote, and displays `claim + 72h` while cron escalates on `createdAt + 72h`.
- Jury vote does not re-check steward suspension/tier; paid `contestReason` is discarded; `aiSummary` and `treeIsAuthentic` leak into blind review UIs; honeypot pool is fixed to the oldest 50 rows; `"Close Case"` does not release the 20m lease; `rejectedAt` is proxied from `updatedAt`.
- Public `/trees` lacks a default status filter (exposing `PLANTED` drafts, `FLAGGED`, and fake trees) and misses `ESTABLISHED` in `"Confirmed Real"`; `My Trees` omits `VERIFYING`, `FLAGGED`, and in-verification `ESTABLISHED` trees; video evidence can bypass milestone guards; delete/signing gates diverge between FE and BE; tree detail quorum strip hardcodes 2-of-3.

### Tree Recommendation (Slice 4)
- `/app/recommended-tree/[id]` lacks an auth/owner check (IDOR).
- `debitKind` lives only in the Inngest payload (omitted from `inngest/client.ts`), defaulting missing payloads to points refund instead of free credit; no client idempotency key; no pending cap or stuck-`PENDING` sweeper; no LLM timeout/`maxOutputTokens`; shape-only output schema.
- `"Local Nurseries"` renders permanently empty; `recommendedClimate` is generated but unused; toast falsely promises notification; polling silently stops at 10m with stale copy; retry does not clarify refund; `"Plant"` handoff drops recommended coordinates.

---

## 2. Approaches Considered & Selected

1. **Approach A — 4 Sequential Slices + 1 Consolidated Additive Prisma Migration *(Selected)*:**
   Land one clean, strictly additive, PG 13.4-compatible Prisma migration in Slice 1 covering all 4 slices, then ship Slice 1 (Economic & Payout Reliability) -> Slice 2 (Local Bounty Hardening) -> Slice 3 (Tree Lifecycle & Policing Tightening) -> Slice 4 (Tree Recommendation Hardening) on separate reviewable branches off `develop`.
   - *Why chosen:* Eliminates money/refund/lease bugs at the DB layer without four separate migrations, keeps each review/merge tightly scoped, and isolates high-stakes settlement review in Slice 1.
2. **Approach B — Zero-Schema Band-Aids *(Rejected)*:**
   Avoid schema changes by inferring `debitKind`, `rejectedAt`, `potCreditedAt`, and dispute leases from timestamps or event payloads. Rejected because missing payloads and concurrent retries already cause real financial/refund drift.
3. **Approach C — Single Monolithic Branch *(Rejected)*:**
   Fix all four domains in one branch. Rejected because diff size would hinder thorough cross-family and high-stakes review.

---

## 3. Locked Product & Architectural Decisions

1. **Track-1 / Track-2 Referral Isolation:** Track-2 `REFERRAL` shares activate strictly on open-world trees (`localBountyId === null`). Local Bounty trees mint zero Track-2 `WORK` or `REFERRAL` shares.
2. **Overturn Symmetry & Referral Revocation:** Overturning an authentic open-world `PLANTING` or `SURVIVAL_90D` milestone to `VERIFIED_FAKE` revokes `REFERRAL_ACTIVATE` / `REFERRAL_90D` in `OPEN` epochs and clears `referralActivatedAt` / `referralSurvivalBonusAt` **only when an `OPEN`-epoch referral share was actually revoked** (settled referral shares keep the flag intact so a later milestone cannot double-pay) and when the planter has no other authentic unarchived open-world milestone at that stage. Overturning `FAKE -> AUTHENTIC` restores symmetric `WORK` shares (reactivating `REVOKED` rows in place) in the open epoch for open-world trees.
3. **Operational Point Hygiene:** Enforce the `500` activity soft cap across milestone refills, legacy maturity, and report-resolution restoration credits. Bounty deposit completion refunds the creator's exact `minCreatorPoints` (`5`) stake (not `+15`). Only refund `MIN_POLICING_POINTS` when the reporter is the planter contesting a fake verdict.
4. **Survival-Stage Failure (Slice 3):** Keep `PLANTING` authenticity intact when `SURVIVAL_90D`/`365D` fails or expires, display an explicit survival-failed/expired badge, and make `TreeReport` target an explicit `milestoneId`.
5. **Bounty Creator & Finality (Slice 2):** Block creators from planting/verifying in their own bounties, and hold bounty claims/empty-tranche sweeps until no trees in that stage remain pending verification.
6. **Privacy & Visibility (Slices 2, 3, 4):** Lock `/app/recommended-tree/[id]` and `/app/rewards/bounty-contest/[rewardId]` to owner/admin; strip leaked `ParticipantReward.id`s from public bounty RSC payloads; hide `PLANTED`/`FLAGGED`/fake trees from public `/trees` by default while counting `ESTABLISHED` in `"Confirmed Real"`.
7. **Intentional Inclusivity Constraint:** Keep `STRIPPED` EXIF allowed on Pi Browser live camera captures so budget phones are never hard-blocked.

---

## 4. Consolidated Additive Prisma Schema (`20261228190000_tighten_core_domains`)

Strictly additive, PostgreSQL 13.4-compatible DDL (no drops, no destructive alters):
- `Payment`: add `potCreditedAt DateTime?` and `@@index([type, purposeId])`, plus a migration backfill setting `potCreditedAt = updatedAt` for pre-migration `COMPLETED`, non-refunded `DONATE`/`SUBSCRIBE`/`LOCAL_BOUNTY` rows so the reconciliation cron never double-credits historical revenue.
- `RewardEpoch`: companion SQL partial unique index `CREATE UNIQUE INDEX "RewardEpoch_one_open_epoch" ON "RewardEpoch" ("status") WHERE "status" = 'OPEN';`.
- `ParticipantReward`: add `claimedAmount Float?`.
- `TreeMilestone`: add `contestReason String?` and `rejectedAt DateTime?`.
- `DisputePanelAssignment`: new model tracking persisted 3-member dispute panel leases (`@@unique([reportId, panelistId])`, `@@index([panelistId, status])`, `@@index([status, expiresAt])`), linked from `TreeReport` and `User`.
- `TreeRecommendation`: add enum `RecommendationDebitKind { FREE_CREDIT POINTS }` plus `debitKind RecommendationDebitKind?` and `pointsDebited Float?`.

### Pre-Flight Deploy Check Before Applying `20261228190000_tighten_core_domains`
- Run read-only `SELECT count(*) FROM "RewardEpoch" WHERE "status" = 'OPEN';` and confirm the result is `<= 1` (otherwise resolve duplicate open epochs before running migration).
- Confirm pre-migration `COMPLETED` inbound payments are backfilled (`potCreditedAt IS NOT NULL`) after migration before the `pots/uncredited-payments.reconcile` cron fires.

---

## 5. Verification, Safety & Review Gates

- **Hard rules:** Never read/modify `.env*`; never modify `package.json`/`pnpm-lock.yaml`; never run DB migrations against local PG or Neon without explicit approval (offline `prisma validate` + `prisma generate` only during implementation); preserve env-free seams (`config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/epochs/*`, `lib/payments/*`, `lib/trees/*`).
- **Tests:** Fresh `pnpm exec prisma validate`, `pnpm exec prisma generate`, `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` per slice.
- **Reviews:** Per-task cross-family review (`opencode-go/muse-ember-1.1`, `medium`), whole-branch cross-family review (`opencode-go/glm-5.3`, `high`), and Antigravity High-Stakes Merge Review before merging any money/settlement/auth/schema slice.
