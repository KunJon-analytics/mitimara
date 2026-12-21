# Pi Payment Settlement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate all Pi payment approval, Horizon verification, idempotent completion/recovery, cancellation, Bounty Claim, Points Exchange, and app-to-user payout logic into one deep, env-free testable `lib/payments/` module, closing all 8 verified money/security bugs with zero Prisma migrations.

**Architecture:** Hybrid Design 3 skeleton + Design 2 hardening under `lib/payments/`: pure rules and types (`types.ts`, `rules.ts`), sync use cases (`core.ts`), step-orchestrated worker use cases (`workers.ts`), thin HTTP wrappers (`http.ts`), env-free adapter factories (`adapters.ts`), one lazy production composition root (`index.ts`), and in-memory/replayable test stand-ins (`testing.ts`). All 5 HTTP routes, 1 static Server Action, 4 Inngest workers, and client callbacks cross this single seam.

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7, Inngest 4 (`4.28.0`), `pi-backend` (`0.1.3`), Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-21-pi-payment-settlement-design.md](../specs/2026-12-21-pi-payment-settlement-design.md) · [GLOSSARY.md](../../../GLOSSARY.md)

## Global Constraints

- **Zero Prisma migrations, zero dep changes, zero `.env*` access:** Do NOT modify `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, or read/modify `.env*`.
- **Preserve untouched files:** Keep `lib/pi/platform-api-client.ts` untouched (`lib/auth/__tests__/admin-and-action-regression.test.ts:80` asserts its default export), and keep `lib/services/profile.ts`, `lib/services/stats.ts`, and `inngest/functions/payments/testnet-reward.ts` intact.
- **Zero-env core:** `lib/payments/types.ts`, `lib/payments/rules.ts`, `lib/payments/core.ts`, `lib/payments/workers.ts`, `lib/payments/http.ts`, `lib/payments/adapters.ts`, and `lib/payments/testing.ts` MUST have ZERO runtime imports of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `next/*` (except `next/server` type imports if needed), or `@/lib/auth/index`. Only `lib/payments/index.ts` wires production dependencies lazily.
- **Next.js `"use server"` compatibility:** `actions/rewards/exchange-points.ts` MUST keep a statically declared `export async function exchangePoints(accessToken: string)` (never `export const`).
- **Keep Inngest function exports intact:** Preserve exported names `completePayment`, `finishBountyDeposit`, `appToUserPayment`, and `exchangeCreated` so `app/api/inngest/route.ts` continues serving them unchanged.
- **Inngest v4 event send & function options:** Pass TWO arguments to `step.sendEvent(stepId, { id, name, data })`, keep `concurrency: PAYOUT_CONCURRENCY` (`{ limit: 1 }`) on `appToUserPayment`, and use `idempotency` expressions on `completePayment`, `finishBountyDeposit`, and `exchangeCreated`.
- **Windows PowerShell 5.1:** Use `;` and check `$LASTEXITCODE` (never `&&`/`||`).
- **Verification before claiming any task done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` (plus `pnpm build` on Task 6 and final review).
- **Branch:** Execute on `refactor/pi-payment-settlement` off `develop`; never commit to `main`.

## Review Focus

1. **Horizon SSRF & Underpayment / Wrong-Recipient Forgery:** Request body `txURL`/`amount`/`metadata` are ignored; `txURL` from Pi Platform must be HTTPS, credential-free, no query/hash, `redirect: "error"`, allowlisted Pi Horizon origin (`api.mainnet.minepi.com` / `api.testnet.minepi.com`), `/^\/transactions\/[a-f0-9]+$/i` path, `successful === true`, `memoType === "text"` matching `paymentId`, native `payment` op `to === expectedAppWallet` matching `piPayment.toAddress`, and `Number(op.amount) >= dbPayment.amount - 1e-7` (pinned in Tasks 1, 2, 4).
2. **DB-First Completion Recovery & `/cancel` Protection:** Transient Pi `/complete` outage after atomic `INITIALIZED → COMPLETED` + fulfillment returns retryable `503` with `committed: true` without double-fulfilling on retry and still reconciles Pi `/complete`; `/cancel` checks DB `COMPLETED` first (`409` without touching Pi) and only soft-transitions `INITIALIZED → CANCELLED` (never deletes rows) (pinned in Task 2).
3. **Concurrent Multi-Claimant Bounty Over-Drain & Stroop Precision:** Concurrent `claimReward` calls under `Serializable` isolation retry `P2034`, floor payout via `Math.floor(amount * 1e7 + 1e-7) / 1e7` (handling IEEE-754 `1.14`, `0.29`, `100/3`), increment `bountyClaimed` atomically bounded by `totalBounty`, reject unfunded/zero-reward bounties, and `finishDeposit` never re-applies the 10% tax (pinned in Tasks 1, 2, 3).
4. **Points-Exchange Mid-Flight Spend & Points Preservation:** `settleExchange` atomically decrements `user.points` by `pointsTraded` (preserving points earned/bought mid-flight), transitions to `DENIED` with zero debits if `user.points < pointsTraded + STARTER_POINTS` or `pot.balance < amount`, and `initiateExchange` rejects `amount <= 0` and concurrent duplicate exchanges (`P2034`) (pinned in Tasks 1, 2, 3).
5. **A2U Crash-Replay Safety, Unawaited Cancel Elimination, & Client Callback Auth:** `payout` drains ALL incomplete server payments in deterministic `paymentId` order, returns submit failure as data so cancel runs in a top-level awaited `step.run` (zero `step.run` inside `.catch`), deduplicates `(type, purposeId)` against non-`CANCELLED` rows across crashes at every step, and client `createPiPaymentCallbacks(accessToken)` sends Bearer auth and awaits `/complete` before showing success toast (pinned in Tasks 3, 5, 6).

---

### Task 1: Pure Types, In-Process Domain Rules, & Payment Display Labels

**Files:**
- Create: `lib/payments/types.ts`
- Create: `lib/payments/rules.ts`
- Modify: `lib/pots/utils.ts`
- Test: `lib/payments/__tests__/rules.test.ts`

**Interfaces:**
- Consumes: `@/config/rules` (`subscriptionConfig`, `localBountyLogicConfig`, `STARTER_POINTS`, `MIN_EXCHANGE_POINTS`, `REWARD_COOLDOWN_DAYS`), `@/lib/local-bounty/utils` (`getUserRewards`), `date-fns` (`addDays`, `isAfter`, `isFuture`, `subDays`), `import type` from `@/lib/auth/core` (`Caller`) and `@/generated/prisma/enums` (`PiTransactionType`).
- Produces (`lib/payments/types.ts`):
  - `U2APaymentType = "DONATE" | "SUBSCRIBE" | "LOCAL_BOUNTY"`
  - `A2UPaymentType = "CLAIM_REWARD" | "POINTS_EXCHANGE"`
  - `PaymentType = U2APaymentType | A2UPaymentType`
  - `PaymentStatus = "INITIALIZED" | "COMPLETED" | "CANCELLED"`
  - `ExchangeStatus = "INITIATED" | "VERIFIED" | "PAYMENT_CREATED" | "DENIED"`
  - `PaymentCaller = Readonly<Pick<Caller, "id" | "uid">>`
  - `PiPaymentSnapshot = Readonly<{ paymentId: string; uid: string; amount: number; direction: "user_to_app" | "app_to_user"; type: string; purposeId: string; toAddress: string; status: Readonly<{ developerApproved: boolean; transactionVerified: boolean; developerCompleted: boolean; cancelled: boolean; userCancelled: boolean }>; transaction: Readonly<{ txid: string; verified: boolean; txUrl: string }> | null }>`
  - `HorizonOperation = Readonly<{ type: string; assetType: string; to: string; amount: string }>`
  - `HorizonTransaction = Readonly<{ hash: string; successful: boolean; memoType: string; memo: string; operations: readonly HorizonOperation[] }>`
  - `StoredPayment = Readonly<{ paymentId: string; amount: number; type: string; purposeId: string; status: PaymentStatus; txId: string | null; isRefunded: boolean }>`
  - `LocalBountyDepositState = Readonly<{ id: string; totalBounty: number; paymentId: string | null; creatorId: string }>`
  - `DepositBountyRecord = Readonly<{ id: string; title: string; totalBounty: number; centerLatitude: number; centerLongitude: number; radius: number; location: string | null; paymentId: string | null }>`
  - `BountyClaimSnapshot = Readonly<{ reward: null | Readonly<{ id: string; userId: string; uid: string; isClaimed: boolean; treesPlanted: number; treesVerified: number; bounty: Readonly<{ id: string; totalBounty: number; bountyClaimed: number; paymentId: string | null; endDate: Date; unclaimed: readonly Readonly<{ treesPlanted: number; treesVerified: number }>[] }> }> }>`
  - `BountyClaimDecision = { readonly action: "claim"; readonly amount: number; readonly uid: string } | { readonly action: "reject"; readonly code: "not_found" | "forbidden" | "not_claimable" | "no_reward"; readonly status: 403 | 404 | 409; readonly message: string }`
  - `ExchangeReserveSnapshot = Readonly<{ user: null | Readonly<{ points: number; createdAt: Date; lastExchangeAt: Date | null; eligibleAuthTrees: number }>; pendingExchangeCount: number; potBalance: number; totalUserPoints: number }>`
  - `ExchangeReserveDecision = { readonly action: "reserve"; readonly amount: number; readonly pointsTraded: number; readonly lastExchange: Date; readonly type: "PLANTER_VERIFIER" } | { readonly action: "reject"; readonly code: "not_found" | "insufficient_points" | "pending_exchange" | "cooldown" | "no_eligible_trees" | "invalid_amount"; readonly status: 400 | 404 | 409; readonly message: string }`
  - `ExchangeSettleSnapshot = Readonly<{ exchange: null | Readonly<{ id: string; status: ExchangeStatus; amount: number; pointsTraded: number; userId: string; userPoints: number; potBalance: number; uid: string; username: string }> }>`
  - `ExchangeSettleDecision = { readonly action: "debit"; readonly id: string; readonly amount: number; readonly pointsTraded: number; readonly userId: string; readonly uid: string; readonly username: string } | { readonly action: "deny"; readonly id: string; readonly reason: "insufficient_points" | "insufficient_pot" } | { readonly action: "ignore" }`
  - `PayoutRequest = Readonly<{ amount: number; memo: string; purpose: string; uid: string; type: A2UPaymentType }>`
  - `PaymentPortError extends Error` with `readonly port: "pi_platform" | "pi_payouts" | "horizon" | "geocoder" | "store" | "events"` and `readonly reason: "not_found" | "unavailable" | "conflict"`
  - `PaymentFailureCode` union (`"invalid_request" | "not_found" | "forbidden" | "unsupported_type" | "amount_mismatch" | "purpose_mismatch" | "bounty_already_deposited" | "payment_conflict" | "wrong_status" | "transaction_missing" | "unverified_transaction" | "unknown_payment" | "provider_unavailable" | "insufficient_points" | "pending_exchange" | "cooldown" | "no_eligible_trees" | "not_claimable" | "no_reward" | "invalid_amount"`)
  - `PaymentFailure = Readonly<{ ok: false; failure: PaymentFailureCode; status: 400 | 403 | 404 | 409 | 503; message: string; retryable?: boolean; committed?: boolean }>`
  - `Settled<T> = ({ readonly ok: true } & T) | PaymentFailure`
  - `PaymentEvent` (discriminated union matching `inngest/client.ts` `Events` for `payments/payment-completed`, `payments/app-to-user`, `payments/bounty-deposited`, `pots/balance-updated`, `points/exchange.added`, `notifications/telegram.post`, every variant having `readonly id: string`)
  - Ports: `PiPlatformPort`, `PiPayoutPort`, `HorizonPort`, `GeocoderPort`, `PiPaymentStorePort`, `LocalBountyStorePort`, `BountyClaimStorePort`, `PointsExchangeStorePort`, `PaymentStores`, `PaymentEventPort`, `StepPort` (`run<T>(id: string, fn: () => Promise<T>): Promise<T>` and `emit(stepId: string, event: PaymentEvent): Promise<void>`), `PaymentConfig`, `PaymentSettlementDeps`, `PaymentSettlement`, `PaymentWorkers`
- Produces (`lib/payments/rules.ts`):
  - `STROOP_SCALE = 1e7`, `AMOUNT_TOLERANCE = 1e-7`, `ALLOWED_HORIZON_ORIGINS = ["https://api.mainnet.minepi.com", "https://api.testnet.minepi.com"] as const`
  - `floorToStroops(amount: number): number`
  - `withinStroopTolerance(a: number, b: number, tolerance?: number): boolean`
  - `isU2APaymentType(value: string): value is U2APaymentType`
  - `isA2UPaymentType(value: string): value is A2UPaymentType`
  - `validateHorizonTxUrl(rawUrl: string, allowedOrigins?: readonly string[]): { ok: true; url: string } | { ok: false; reason: string }`
  - `verifyU2AApproval(input: { piPayment: PiPaymentSnapshot; caller: PaymentCaller; bounty: LocalBountyDepositState | null }): { ok: true; type: U2APaymentType; amount: number; purposeId: string } | PaymentFailure`
  - `verifyHorizonTransaction(input: { piPayment: PiPaymentSnapshot; dbPayment: StoredPayment; horizonTx: HorizonTransaction; expectedAppWallet: string; expectedTxid?: string }): { ok: true; txid: string } | { ok: false; reason: string }`
  - `decideBountyClaim(snapshot: BountyClaimSnapshot, callerId: string, now: Date): BountyClaimDecision`
  - `decideExchangeReserve(snapshot: ExchangeReserveSnapshot, now: Date): ExchangeReserveDecision`
  - `decideExchangeSettle(snapshot: ExchangeSettleSnapshot): ExchangeSettleDecision`
  - `buildEventId`: object/helper generating deterministic IDs:
    - `paymentCompleted(paymentId)` → `payments/payment-completed:${paymentId}`
    - `appToUser(type, purposeId)` → `payments/app-to-user:${type}:${purposeId}`
    - `bountyDeposited(paymentId)` → `payments/bounty-deposited:${paymentId}`
    - `potsUpdatedForPayment(paymentId)` → `pots/balance-updated:payment:${paymentId}`
    - `potsUpdatedForBountyTax(paymentId)` → `pots/balance-updated:bounty-tax:${paymentId}`
    - `exchangeAdded(exchangeId)` → `points/exchange.added:${exchangeId}`
    - `tgPaymentCompleted(paymentId)` → `notifications/telegram.post:payment-completed:${paymentId}`
    - `tgBountyDeposited(paymentId)` → `notifications/telegram.post:bounty-deposited:${paymentId}`
    - `tgExchangeCreated(exchangeId)` → `notifications/telegram.post:exchange-created:${exchangeId}`
    - `tgPayoutSent(paymentId)` → `notifications/telegram.post:payout-sent:${paymentId}`
  - `getPaymentDisplayLabel(type: string): string` (`DONATE` → `"Donation"`, `SUBSCRIBE` → `"Subscription"`, `LOCAL_BOUNTY` → `"Local Bounty Hunt Deposit"`, `CLAIM_REWARD` → `"Reward Claim"`, `POINTS_EXCHANGE` → `"Points Exchange"`, fallback → `"Payment"`)
  - `formatCompletedPaymentNotice`, `formatBountyDepositNotice`, `formatExchangeCreatedNotice`, `formatPayoutSentNotice`
- Modifies `lib/pots/utils.ts`: delegates `getTGPaymentType(type: $Enums.PiTransactionType)` to `getPaymentDisplayLabel(type)`.

- [ ] **Step 1: Write failing unit tests in `lib/payments/__tests__/rules.test.ts`**
  Pin:
  1. `floorToStroops`: `1.14` → `1.14`, `0.29` → `0.29`, `100/3` → `33.3333333`, `0.0000001` → `0.0000001`, `0.00000009` → `0`, `NaN`/`Infinity`/`-1`/`0` → `0`.
  2. `withinStroopTolerance`: `1.0` vs `1.00000005` → `true`; `1.0` vs `1.000001` → `false`.
  3. `validateHorizonTxUrl`: allows `https://api.mainnet.minepi.com/transactions/abc123def` and testnet equivalent; rejects `http://`, embedded credentials (`user:pass@`), query/hash (`?a=1`, `#x`), non-allowlisted host (`evil.example.com`), non-hex transaction path (`/transactions/../../etc`), malformed URL.
  4. `verifyU2AApproval`: rejects `direction === "app_to_user"`, `uid !== caller.uid`, `CLAIM_REWARD`/`POINTS_EXCHANGE`/`UNKNOWN`; accepts `DONATE` with `amount > 0` + `purposeId === caller.id` (rejects `<= 0` / `NaN` / wrong purpose); `SUBSCRIBE` exact `subscriptionConfig.fee` ± `1e-7` (rejects under/overpayment); `LOCAL_BOUNTY` exact `totalBounty` + `paymentId === null` + `creatorId === caller.id` (rejects already deposited / wrong creator / amount mismatch).
  5. `verifyHorizonTransaction`: **inverted-check regression** (`dbPayment.amount = 10`, op `amount = "0.01"` → rejected); rejects `transaction.verified === false`, mismatched `expectedTxid`, `horizonTx.hash !== txid`, `successful === false`, `memoType !== "text"`, `memo !== paymentId`, `piPayment.toAddress !== expectedAppWallet`, non-native or wrong-recipient op, mismatched `type`/`purposeId`/`piPayment.amount`; accepts valid native payment op (including when tx has multiple ops).
  6. `decideBountyClaim`: rejects missing reward, wrong `callerId`, already claimed, unfunded (`paymentId === null`), active bounty (`endDate > now`), zero share; floors payout to stroops and clamps epsilon overshoot so `bountyClaimed + amount <= totalBounty`.
  7. `decideExchangeReserve`: enforces `MIN_EXCHANGE_POINTS`, `pendingExchangeCount === 0`, cooldown (`REWARD_COOLDOWN_DAYS`), `eligibleAuthTrees > 0`, positive floored `amount = floorToStroops((points - STARTER_POINTS) * (potBalance / totalUserPoints))` (rejects `potBalance < 1` or `amount <= 0`).
  8. `decideExchangeSettle`: preserves mid-flight points (`userPoints = 200, pointsTraded = 100` → `action: "debit"`, NOT reset); returns `deny: "insufficient_points"` if `userPoints < pointsTraded + STARTER_POINTS`; returns `deny: "insufficient_pot"` if `potBalance < amount`; returns `ignore` for non-`INITIATED`.
  9. `buildEventId` determinism & uniqueness across all 10 keys.
  10. `getTGPaymentType("POINTS_EXCHANGE")` === `"Points Exchange"` and notice formatters return expected key links/amounts.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/rules.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `lib/payments/types.ts`, `lib/payments/rules.ts`, and update `lib/pots/utils.ts`**
  Keep zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next/*`, or `@/inngest/client`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/payments/types.ts lib/payments/rules.ts lib/payments/__tests__/rules.test.ts lib/pots/utils.ts
  git commit -m "feat(payments): add env-free payment types, pure settlement rules, and labels"
  ```

---

### Task 2: Core `PaymentSettlement` (`core.ts`) & In-Memory Test Harness (`testing.ts`)

**Files:**
- Create: `lib/payments/core.ts`
- Create: `lib/payments/testing.ts`
- Test: `lib/payments/__tests__/settlement-core.test.ts`

**Interfaces:**
- Consumes: `lib/payments/types.ts`, `lib/payments/rules.ts`.
- Produces (`lib/payments/core.ts`): `createPaymentSettlement(deps: PaymentSettlementDeps): PaymentSettlement` implementing:
  - `approveU2A(caller: PaymentCaller, paymentId: string): Promise<Settled<{ paymentId: string; alreadyApproved: boolean }>>`
  - `completeU2A(caller: PaymentCaller, input: { paymentId: string; txid?: string }): Promise<Settled<{ paymentId: string; alreadyCompleted: boolean }>>`
  - `cancelU2A(caller: PaymentCaller, paymentId: string): Promise<Settled<{ paymentId: string; alreadyCancelled: boolean }>>`
  - `recoverIncomplete(paymentId: string): Promise<Settled<{ paymentId: string; outcome: "completed" | "already_completed" | "cancelled" }>>`
  - `claimReward(caller: PaymentCaller, rewardId: string): Promise<Settled<{ rewardId: string; amount: number }>>`
  - `initiateExchange(caller: PaymentCaller): Promise<Settled<{ exchangeId: string }>>`
- Produces (`lib/payments/testing.ts`):
  - `createFakePiPlatform`, `createFakePiPayouts`, `createFakeHorizon`, `createFakeGeocoder`
  - `createInMemoryPaymentStores` (shared state across `payments`, `bounties`, `claims`, `exchanges`, `users`, `pots`; exposes `failNextWithP2034()` & `snapshot()`)
  - `createRecordingPaymentEvents` (dedups by `event.id`, records `sent[]` and `attempted[]`, supports `failNext(error)`)
  - `createSimulatedStepPort` (memoizes `run` and `emit` by ID, supports `failAt` crash injection & `runCounts`)
  - `createTestPaymentHarness(overrides)` returning `{ settlement, workers? (optional in Task 2, or add helper in Task 3), stores, piPlatform, piPayouts, horizon, geocoder, events, config, now, setNow, revalidatedCount }`

- [ ] **Step 1: Write failing tests in `lib/payments/__tests__/settlement-core.test.ts`**
  Cover:
  1. `approveU2A`: happy paths for `DONATE`, `SUBSCRIBE`, `LOCAL_BOUNTY`; idempotent re-approve (and skips Pi call if already `developerApproved`); rejects wrong `uid`, non-U2A type, amount mismatch, already-funded bounty, `COMPLETED`/`CANCELLED` conflict (`409`).
  2. `completeU2A` & `recoverIncomplete` sharing `settleU2A`:
     - `SUBSCRIBE` credits `userPointsPerPi` once; `LOCAL_BOUNTY` sets `paymentId`, credits creator `minCreatorPoints * 3`, and increments `bountyClaimed` by `floorToStroops(totalBounty * tax)` once.
     - Underpayment (`horizon = 0.01` vs `db = 10`), wrong recipient, invalid Horizon URL/origin, failed tx, wrong memo fail without DB mutation or Pi `/complete`.
     - **DB-first recovery:** Pi `/complete` throws `unavailable` after DB commits `COMPLETED` + fulfillment → returns `{ ok: false, failure: "provider_unavailable", status: 503, retryable: true, committed: true }`; retrying `completeU2A` reconciles Pi `/complete`, does NOT double-credit points or double-increment `bountyClaimed`, and emits no duplicate event.
     - `recoverIncomplete` with `transaction === null` cancels on Pi & marks `INITIALIZED → CANCELLED` (creates no row if absent; rejects `409` if DB is `COMPLETED`).
     - `recoverIncomplete` with non-null transaction & no DB row returns `404` (`not_found`) without calling Pi `/complete` or fulfilling.
     - Event send failure after commit invokes `onEventError` and still returns `ok: true`.
  3. `cancelU2A`: **checks DB `COMPLETED` FIRST** and returns `409` without calling `piPlatform.cancel` or `piPlatform.getPayment` if DB is already `COMPLETED`; checks `uid` match; rejects `409` if Pi shows `developerCompleted || transactionVerified`; cancels on Pi and soft-transitions `INITIALIZED → CANCELLED` (row remains in store).
  4. `claimReward`: happy path marks `isClaimed = true`, increments `bountyClaimed`, emits deduplicated `payments/app-to-user`; retries cleanly on injected `P2034`; rejects unfunded bounty, active bounty, wrong owner, double-claim, zero reward.
  5. `initiateExchange`: happy path creates `INITIATED` exchange, emits deduplicated `points/exchange.added`, calls `revalidateApp`; retries cleanly on injected `P2034`; rejects insufficient points, pending exchange, cooldown, no authentic trees, and zero/empty pot (`amount <= 0`).

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/settlement-core.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/payments/core.ts` and `lib/payments/testing.ts`**
  Enforce exact ordering specified in the design spec: `PaymentPortError` maps to typed `PaymentFailure` (`not_found` → `404`, `conflict` → `409`, `unavailable` → `503` with `retryable: true`).

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/payments/core.ts lib/payments/testing.ts lib/payments/__tests__/settlement-core.test.ts
  git commit -m "feat(payments): implement core PaymentSettlement and in-memory test harness"
  ```

---

### Task 3: Step-Orchestrated `PaymentWorkers` (`workers.ts`) & Replay/Crash Tests

**Files:**
- Create: `lib/payments/workers.ts`
- Test: `lib/payments/__tests__/workers.test.ts`

**Interfaces:**
- Consumes: `lib/payments/types.ts`, `lib/payments/rules.ts`, `lib/payments/testing.ts` (tests).
- Produces (`lib/payments/workers.ts`):
  - `PAYOUT_CONCURRENCY = { limit: 1 } as const`
  - `createPaymentWorkers(deps: PaymentSettlementDeps): PaymentWorkers`:
    - `settleExchange(exchangeId: string, steps: StepPort): Promise<{ outcome: "payment_created" | "denied" | "ignored" }>`
    - `payout(request: PayoutRequest, steps: StepPort): Promise<{ outcome: "paid" | "already_paid"; paymentId: string; txid: string | null }>`
    - `afterCompletion(paymentId: string, steps: StepPort): Promise<{ handled: boolean }>`
    - `finishDeposit(input: { paymentId: string; localBountyId: string }, steps: StepPort): Promise<{ handled: boolean; location: string | null }>`

- [ ] **Step 1: Write failing tests in `lib/payments/__tests__/workers.test.ts`**
  Cover:
  1. `settleExchange`: mid-flight points preserved (`userPoints = 200, pointsTraded = 100` → remaining `100`, pot decremented by `amount`, emits deduplicated `payments/app-to-user` + `DEV_MODE` TG notice); insufficient points or pot marks `DENIED` with zero debits and zero events; already `PAYMENT_CREATED` / `DENIED` returns `ignored`.
  2. `payout`:
     - Floors `amount` via `floorToStroops`, rejects `<= 0` or non-A2U type.
     - Existing `COMPLETED` row for `(type, purpose)` returns `already_paid` with zero Pi calls.
     - Drains ALL incomplete server payments (multiple items, sorted by `paymentId`!): item with `txid` completes & syncs `COMPLETED`; item without `txid` submits, persists `txId` while `INITIALIZED`, completes, then marks `COMPLETED`.
     - **Submit-failure cancel safety:** When `submitPayment` fails, submit step returns `{ ok: false, error }` as data; a top-level awaited `step.run` calls `piPayouts.cancelPayment` and syncs DB to `CANCELLED` (verified via call trace & final DB status).
     - **Crash-replay tests via `createSimulatedStepPort({ failAt })`:** Simulate crash after `payout.create`, after `payout.submit`, after `payout.persist-submitted`, and after `payout.complete`; replaying with the same `steps` instance resumes cleanly with `createPayment` called at most once and zero double-payouts.
     - Reconciles stale `INITIALIZED` DB row missing from incomplete list via `getPayment` without calling `createPayment` a second time.
  3. `afterCompletion`: emits deduplicated `pots/balance-updated` for `DONATE`/`SUBSCRIBE` or `payments/bounty-deposited` for `LOCAL_BOUNTY` plus deduplicated TG broadcast; ignores missing/refunded/uncompleted rows.
  4. `finishDeposit`: **never increments `bountyClaimed`** (assert `bountyClaimed` before === after); updates `location` on geocoder success; gracefully keeps `location: null` and still emits deduplicated tax `pots/balance-updated` + TG broadcast when geocoder fails or returns `null`; ignores mismatched `(localBountyId, paymentId)`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/workers.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/payments/workers.ts`**
  Keep every I/O call inside `steps.run(id, ...)` or `steps.emit(stepId, event)` with deterministic IDs keyed by `paymentId`/`exchangeId`/`localBountyId` (never list index). Never call `steps.run` inside `.catch`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/payments/workers.ts lib/payments/__tests__/workers.test.ts
  git commit -m "feat(payments): implement step-orchestrated PaymentWorkers with crash-replay tests"
  ```

---

### Task 4: HTTP Transport (`http.ts`), Production Adapters (`adapters.ts`), & Composition Root (`index.ts`)

**Files:**
- Create: `lib/payments/http.ts`
- Create: `lib/payments/adapters.ts`
- Create: `lib/payments/index.ts`
- Test: `lib/payments/__tests__/http-and-adapters.test.ts`

**Interfaces:**
- Consumes: `lib/payments/types.ts`, `lib/payments/rules.ts`, `lib/payments/core.ts`, `lib/payments/workers.ts`, `lib/auth/http.ts` (`HttpAuth` type only in `http.ts`).
- Produces (`lib/payments/http.ts`):
  - `parsePaymentIdBody(body: unknown): string`
  - `parseCompletePaymentBody(body: unknown): { paymentId: string; txid?: string }`
  - `parseIncompletePaymentBody(body: unknown): string` (accepts `{ paymentId: string }` OR `{ payment: { identifier: string } }`, ignoring all other properties)
  - `createPaymentHttp(getSettlement: () => PaymentSettlement, getHttpAuth: () => Pick<HttpAuth, "withCaller">)` returning `{ withPayment, withAnonymousPayment }`
- Produces (`lib/payments/adapters.ts`):
  - `createPiPlatformAdapter({ apiKey, baseUrl, fetchImpl?, timeoutMs? }): PiPlatformPort`
  - `createHorizonAdapter({ fetchImpl?, timeoutMs? }): HorizonPort` (uses `redirect: "error"`, fetches tx + `${txUrl}/operations?limit=200`)
  - `createPiPayoutAdapter({ apiKey, walletSecret, createClient? }): PiPayoutPort` (lazy `PiNetwork` init, unwraps `{ incomplete_server_payments }` vs array defensively, maps `completePayment` transaction confirmation)
  - `createLocationIqGeocoder({ token, fetchImpl?, timeoutMs? }): GeocoderPort` (returns `null` on timeout/error/non-2xx)
  - `withSerializableRetry<T>(fn: () => Promise<T>, maxRetries?: number): Promise<T>` (retries Prisma `P2034` up to 3 times)
  - `createPrismaPaymentStores(prisma, { treeRewardPotName, starterPoints, localBountyTax, minCreatorPoints, subscriptionPoints }): PaymentStores`
  - `createInngestPaymentEvents(send: (payload: PaymentEvent) => Promise<unknown>): PaymentEventPort`
  - `createInngestStepPort(step: { run<T>(id: string, fn: () => Promise<T>): Promise<T>; sendEvent(id: string, payload: PaymentEvent): Promise<unknown> }): StepPort`
- Produces (`lib/payments/index.ts`):
  - Lazy cached singletons/wrappers: `getPaymentSettlement`, `getPaymentWorkers`, `paymentWorkers` (proxy/object delegating lazily to `getPaymentWorkers()`), `initiatePointsExchange`, `withPayment`, `withAnonymousPayment`, `PAYOUT_CONCURRENCY`, `createInngestStepPort`, `parsePaymentIdBody`, `parseCompletePaymentBody`, `parseIncompletePaymentBody`.
  - ONLY file in `lib/payments/` importing `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `next/cache`, `pi-backend`, or `@/lib/auth`.

- [ ] **Step 1: Write failing tests in `lib/payments/__tests__/http-and-adapters.test.ts`**
  Cover:
  1. Body parsers: `parsePaymentIdBody`, `parseCompletePaymentBody`, `parseIncompletePaymentBody` accept valid shapes (including both `{ paymentId }` and legacy `{ payment: { identifier } }` on `/incomplete`), strip extra fields (`txURL`, `amount`, `metadata`), and reject missing/blank/non-object payloads with `400`.
  2. `createPaymentHttp`: `withPayment` delegates auth to `httpAuth.withCaller`, parses JSON, maps `ok: true` → `200 { success: true, ... }`, maps `PaymentFailure` → `{ success: false, error, retryable?, committed? }` with exact `failure.status`, catches unexpected errors as `500`. `withAnonymousPayment` runs without `withCaller`.
  3. `createHorizonAdapter`: verifies `fetch` is called with `redirect: "error"` and `/operations?limit=200`, parses `hash`, `successful`, `memo_type`, `memo`, and `operations[]`, maps 404 → `PaymentPortError("horizon", "not_found")` and network/5xx → `unavailable`.
  4. `createPiPayoutAdapter`: unwraps `{ incomplete_server_payments: [...] }` runtime shape, maps `completePayment` without `transaction.txid` to `{ txid: null }`, validates/rejects malformed responses.
  5. `createLocationIqGeocoder`: returns `display_name` on 200, returns `null` on 500 or network throw.
  6. `withSerializableRetry`: retries `P2034` up to max retries and succeeds; rethrows non-`P2034` immediately.
  7. `createInngestStepPort`: passes TWO arguments `(stepId, { id: event.id, name: event.name, data: event.data })` to `step.sendEvent`.
  8. Runtime import isolation: assert `lib/payments/{types,rules,core,workers,http,adapters}.ts` contain zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, or `@/lib/auth/index`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/http-and-adapters.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/payments/http.ts`, `lib/payments/adapters.ts`, and `lib/payments/index.ts`**
  Double-check `createPrismaPaymentStores`:
  - `completeU2A`: interactive `$transaction`: `payment.updateMany({ where: { paymentId, status: "INITIALIZED" }, data: { status: "COMPLETED", txId: txid } })` → if `count === 1`: for `SUBSCRIBE` increment `user.points` by `subscriptionPoints`; for `LOCAL_BOUNTY` read bounty, run conditional `localBounty.updateMany({ where: { id: purposeId, paymentId: null }, data: { paymentId, bountyClaimed: { increment: floorToStroops(bounty.totalBounty * localBountyTax) } } })` (throw conflict to roll back if `count === 0`!), and increment creator `user.points` by `minCreatorPoints * 3`.
  - `claims.claim`: `withSerializableRetry` + `Serializable` tx; conditional `participantReward.updateMany({ where: { id: rewardId, userId: callerId, isClaimed: false }, data: { isClaimed: true } })` + `localBounty.update({ where: { id: bountyId }, data: { bountyClaimed: { increment: amount } } })`.
  - `exchanges.reserve`: `withSerializableRetry` + `Serializable` tx; computes `eligibleAuthTrees` & `lastExchangeAt` matching `lib/services/profile.ts` semantics, creates `PointsForPiExchange`.
  - `exchanges.settle`: `withSerializableRetry` + `Serializable` tx; on `deny` conditional `updateMany({ where: { id, status: "INITIATED" }, data: { status: "DENIED" } })`; on `debit` conditional `user.updateMany({ where: { id: userId, points: { gte: pointsTraded + starterPoints } }, data: { points: { decrement: pointsTraded } } })`, conditional `pot.updateMany({ where: { name: treeRewardPotName, balance: { gte: amount } }, data: { balance: { decrement: amount } } })`, and conditional `pointsForPiExchange.updateMany({ where: { id, status: "INITIATED" }, data: { status: "PAYMENT_CREATED" } })` (throw conflict to roll back if any count !== 1!).
  - Notice: in `lib/payments/index.ts`, check how `withCaller` from `@/lib/auth` works — wrap it directly via `{ withCaller: (handler) => withCaller(handler) }` so `lib/payments/http.ts` stays free of `@/lib/auth/index`!

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/payments/http.ts lib/payments/adapters.ts lib/payments/index.ts lib/payments/__tests__/http-and-adapters.test.ts
  git commit -m "feat(payments): add HTTP transport, env-free production adapters, and lazy composition root"
  ```

---

### Task 5: Migrate 5 HTTP Routes, Server Action, 4 Inngest Workers, & Delete Shallow Helpers

**Files:**
- Modify: `app/api/payments/approve/route.ts`
- Modify: `app/api/payments/complete/route.ts`
- Modify: `app/api/payments/incomplete/route.ts`
- Modify: `app/api/payments/cancel/route.ts`
- Modify: `app/api/payments/reward/[rewardId]/claim/route.ts`
- Modify: `actions/rewards/exchange-points.ts`
- Modify: `inngest/functions/payments/complete-payment.ts`
- Modify: `inngest/functions/payments/finish-bounty-deposit.ts`
- Modify: `inngest/functions/payments/app-to-user.ts`
- Modify: `inngest/functions/points/exchange-created.ts`
- Modify: `config/__tests__/env-isolation.test.ts` (add `"lib/payments/types.ts"` and `"lib/payments/rules.ts"` to `PURE_SEAM_FILES`)
- Delete: `app/api/payments/approve/utils.ts`
- Delete: `app/api/payments/complete/utils.ts`
- Delete: `app/api/payments/complete/complete-critical-tasks.ts`
- Test: `lib/payments/__tests__/route-and-worker-wiring.test.ts`

**Interfaces:**
- Consumes: `lib/payments/index.ts`, `lib/auth` (`requireCaller`), `inngest/client.ts`.
- Produces: Thin transport wrappers (5–15 lines each) preserving route URLs, `export const maxDuration = 60` on `/claim`, static `export async function exchangePoints(accessToken: string)`, and Inngest function IDs/exports (`completePayment`, `finishBountyDeposit`, `appToUserPayment`, `exchangeCreated`).

- [ ] **Step 1: Write failing regression test in `lib/payments/__tests__/route-and-worker-wiring.test.ts`**
  Assert:
  1. Deleted shallow helpers do not exist (`approve/utils.ts`, `complete/utils.ts`, `complete/complete-critical-tasks.ts`).
  2. `/approve`, `/complete`, `/cancel`, `/reward/[rewardId]/claim` use `withPayment`; `/claim` preserves `export const maxDuration = 60`; `/incomplete` uses `withAnonymousPayment`.
  3. `actions/rewards/exchange-points.ts` begins with `"use server"`, declares static `export async function exchangePoints`, calls `requireCaller(accessToken)`, and calls `initiatePointsExchange`.
  4. Inngest workers: `app-to-user.ts` sets `concurrency: PAYOUT_CONCURRENCY` and `retries: 2`, contains zero `.catch` calling `step.run`, and calls `paymentWorkers.payout`; `complete-payment.ts` sets `idempotency: "event.data.paymentId"` and calls `paymentWorkers.afterCompletion`; `finish-bounty-deposit.ts` sets `idempotency: "event.data.paymentId"`, never references `bountyClaimed`, and calls `paymentWorkers.finishDeposit`; `exchange-created.ts` sets `idempotency: "event.data.id"`, never references `STARTER_POINTS`, and calls `paymentWorkers.settleExchange`.
  5. `lib/pi/platform-api-client.ts` still exists with default export.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/route-and-worker-wiring.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Migrate all 5 routes, `exchange-points.ts`, all 4 Inngest workers, update `config/__tests__/env-isolation.test.ts`, and delete the 3 shallow helpers**
  - On `app-to-user.ts`, narrow `event.data.type` to `CLAIM_REWARD | POINTS_EXCHANGE` before calling `paymentWorkers.payout` (rejecting unsupported types loudly).
  - Double-check `exchange-points.ts` returns `{ success: true, exchangeId }` or `{ success: false, error }` matching `ExchangePointsModal`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**
  Run: `pnpm test; if ($LASTEXITCODE -eq 0) { pnpm exec tsc --noEmit }; if ($LASTEXITCODE -eq 0) { pnpm lint }`
  Expected: PASS, exit 0.

- [ ] **Step 5: Commit**
  ```powershell
  git add app/api/payments actions/rewards/exchange-points.ts inngest/functions/payments/complete-payment.ts inngest/functions/payments/finish-bounty-deposit.ts inngest/functions/payments/app-to-user.ts inngest/functions/points/exchange-created.ts config/__tests__/env-isolation.test.ts lib/payments/__tests__/route-and-worker-wiring.test.ts
  git commit -m "refactor(payments): migrate payment routes, action, and Inngest workers to lib/payments"
  ```

---

### Task 6: Client Callback Factory (`lib/pi/callbacks.ts`) & Payment UI Callers + Full Verification

**Files:**
- Modify: `lib/pi/callbacks.ts`
- Modify: `components/payments/donate.tsx`
- Modify: `components/payments/subscribe.tsx`
- Modify: `app/app/(geo-needed)/local-bounty/[bountyId]/_components/deposit-bounty-modal.tsx`
- Test: `lib/payments/__tests__/client-callbacks.test.ts`

**Interfaces:**
- Consumes: `lib/axios-client.ts`, `types/pi.d.ts`, `sonner` (`toast`).
- Produces (`lib/pi/callbacks.ts`):
  - `createPiPaymentCallbacks(accessToken: string): PiCallbacks<PaymentDTOMemo>` (replaces singleton `piPaymentCallbacks`)
  - `onIncompletePaymentFound: OnIncompletePaymentFound` (bearer-free, sends `{ paymentId: payment.identifier }` only)

- [ ] **Step 1: Write failing test in `lib/payments/__tests__/client-callbacks.test.ts`**
  Cover:
  1. `onReadyForServerApproval(paymentId)` sends `POST /payments/approve` with `{ paymentId }` and `Authorization: Bearer <accessToken>` header and returns the promise.
  2. `onReadyForServerCompletion(paymentId, txid)` sends `POST /payments/complete` with `{ paymentId, txid }` and `Authorization: Bearer <accessToken>`, **awaits resolution before calling `toast.success("Payment successfully completed")`**, and calls `toast.error` (not `toast.success`) when the request rejects.
  3. `onCancel(paymentId)` sends `POST /payments/cancel` with `{ paymentId }` and `Authorization: Bearer <accessToken>`, toasts `"Payment was cancelled"`, and returns the promise.
  4. `onIncompletePaymentFound(payment)` posts ONLY `{ paymentId: payment.identifier }` to `/payments/incomplete` with NO `Authorization` header (never forwards `transaction._link`).
  5. Static repo scan asserts zero remaining references to removed `piPaymentCallbacks` under `app/`, `components/`, `hooks/`, `lib/`.

- [ ] **Step 2: Run test to verify RED**
  Run: `pnpm test lib/payments/__tests__/client-callbacks.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `lib/pi/callbacks.ts` and update `donate.tsx`, `subscribe.tsx`, and `deposit-bounty-modal.tsx`**
  Each component destructures `accessToken` from `useCurrentSession()` and passes `createPiPaymentCallbacks(accessToken)` to `window.Pi.createPayment`. (Check `deposit-bounty-modal.tsx` also guards `if (!session.isLoggedIn || !accessToken)` cleanly without breaking render behavior, or passes `accessToken`.)

- [ ] **Step 4: Run full verification including `pnpm build`**
  Run: `pnpm exec tsc --noEmit; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm build }`
  Expected: All four exit 0 with zero errors and all tests passing.

- [ ] **Step 5: Commit**
  ```powershell
  git add lib/pi/callbacks.ts components/payments/donate.tsx components/payments/subscribe.tsx "app/app/(geo-needed)/local-bounty/[bountyId]/_components/deposit-bounty-modal.tsx" lib/payments/__tests__/client-callbacks.test.ts
  git commit -m "fix(payments): send bearer auth and await server completion in Pi callbacks"
  ```
