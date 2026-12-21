# Split Pure Domain Rules from `config/site.ts` — Design Spec

**Branch:** `refactor/split-domain-rules` (off `develop`)
**Architecture Review Reference:** Candidate 3 (`in-process` seam)

## Goal

Decouple pure MitiMara domain rules, static brand metadata, and the Inngest client from `@/env.mjs`; fix the input-mutation and 1–1 tie bugs in `checkVerificationComplete`; deepen `lib/local-bounty/utils.ts` and `app/app/tree/[treeId]/report/authorization.ts`; unlock zero-mock in-process Vitest suites; and remove the obsolete `config/site.ts` testing gotcha from repo docs.

## Architecture & Seam (`in-process`)

Everything behind the pure seam has **zero runtime imports** of `@/env.mjs`, `@/lib/prisma`, `next/*`, or `@/lib/notifications/telegram`. No fake adapters or dependency-injection containers are introduced because nothing behind this seam performs I/O.

### 1. `config/rules.ts` (new, zero-env)

Exports `Object.freeze` + `Readonly<...>` objects (explicitly **not** `as const`, preserving `number` types for client `useState` callers) and constants using only `import type` from `@/types/config`:

- `subscriptionConfig: Readonly<SubscriptionConfig>` — `{ userPointsPerPi: 100, fee: 1, treesPlantedPerPi: 9 }`
- `treeLogicConfig: Readonly<TreeLogicConfig>` — `{ maxNoOfTreeEvidences: 2, maxNoOfTreeVerifications: 3, maxVerifierDistance: 2, minPlanterPoints: 5, minVerifierPoints: 3, planterRewardFactor: 6, verifierRewardFactor: 2 }`
- `localBountyLogicConfig: Readonly<LocalBountyLogicConfig>` — `{ minCreatorPoints: 5, tax: 10 / 100 }`
- `STARTER_POINTS = 10`
- `MONTHS_BEFORE_TREES_ARCHIVE = 3`
- `MIN_POLICING_POINTS = 1`
- `POLICING_REWARDS = 2 * MIN_POLICING_POINTS`
- `REWARD_COOLDOWN_DAYS = 28`
- `TREE_RECOMMENDATION_COST = 2`
- `MIN_EXCHANGE_POINTS = subscriptionConfig.userPointsPerPi + STARTER_POINTS` (`110`)
- `getVerificationQuorum(maxVerifications: number): number` — `Math.floor(maxVerifications / 2) + 1`; throws `RangeError` if `!Number.isInteger(maxVerifications) || maxVerifications < 1`.
- `CUTOFF_VERIFICATIONS = getVerificationQuorum(treeLogicConfig.maxNoOfTreeVerifications)` (`2`)
- `PLANTER_ECOSYSTEM_REWARD = treeLogicConfig.minPlanterPoints * treeLogicConfig.planterRewardFactor` (`30`)
- `VERIFIER_ECOSYSTEM_REWARD = treeLogicConfig.minVerifierPoints * treeLogicConfig.verifierRewardFactor` (`6`)

### 2. `config/site.ts` & `types/config.d.ts` (modified, zero-env)

- `config/site.ts` removes `@/env.mjs`, `baseUrl`, `url`, `ogImage`, and all domain constants with **no compatibility re-exports**.
- Keeps frozen `siteConfig: Readonly<SiteConfig>` (`name`, `description`, `admin`, `links`) and `ACTIVE_COUNTRIES = 29`.
- `types/config.d.ts` drops `url` and `ogImage` from `SiteConfig`.

### 3. `config/site-url.ts` (new, env-backed edge helper outside the pure seam)

- Exports `getSiteUrl(): string`, preserving `process.env.VERCEL_URL ? \`https://${process.env.VERCEL_URL}\` : env.NEXT_PUBLIC_APP_URL`.
- Consumed only by `app/(marketing)/blog/feed.xml/route.ts`.

### 4. `inngest/client.ts` (modified, zero-env)

- Switches `TelegramEventType` to `import type { TelegramEventType } from "@/lib/notifications/telegram"` so importing `inngest` never pulls in `@/env.mjs`.
- Keeps `siteConfig.name` (now zero-env).

### 5. `lib/tree/is-verification-complete.ts` (deepened, pure)

- `VerificationResult = { status: "complete"; result: boolean } | { status: "incomplete" }`
- `VerificationPolicy = { maxVerifications?: number }` (defaults to `treeLogicConfig.maxNoOfTreeVerifications`)
- `checkVerificationComplete(submissions: readonly boolean[], newSubmission: boolean, policy?: VerificationPolicy): VerificationResult`
- Never mutates `submissions`.
- Computes `cutoff = getVerificationQuorum(maxVerifications)` and requires **both** strict quorum and strict lead:
  - `realCount >= cutoff && realCount > fakeCount` → `{ status: "complete", result: true }`
  - `fakeCount >= cutoff && fakeCount > realCount` → `{ status: "complete", result: false }`
  - Otherwise → `{ status: "incomplete" }`
- Guarantees 1–1 ties (`max = 3`), 2–2 ties (`max = 4`), and concurrent overflow ties (`4` votes at `2–2` under `max = 3`) remain `"incomplete"`.

### 6. `lib/local-bounty/utils.ts` (deepened, narrowed interface)

- Narrows public exports from 5 functions to 2 (`isWithinEvent`, `getUserRewards`) plus types (`WithinEventParams`, `GetUserRewardsParams`).
- Un-exports `getHuntRewardRate`, `getUserClaimmableReward`, and `getBountyTotals` (zero external callers).
- Adds optional `now?: Date` to `GetUserRewardsParams` (default `new Date()`).
- Unifies the weighted share formula (`planted * planterRewardFactor + verified * verifierRewardFactor`) in one private helper while preserving payout math bit-identically:
  - `endDate.getTime() > now.getTime()` → `0` (`endDate.getTime() === now.getTime()` is claimable)
  - `totalBounty - bountyClaimed <= 0` → `0`
  - `totalShares === 0` → `0` (never `NaN`)
  - Otherwise `(unclaimedPi / totalShares) * userShares` (unrounded)

### 7. `app/app/tree/[treeId]/report/authorization.ts` (decoupled, structural types)

- Replaces the `./service` import with local structural types:
  - `ReportableTree = { isAuthentic: boolean; planter: { id: string }; verifications: readonly { verifierId: string }[]; report: { id: string } | null } | null`
  - `Reporter = { id: string; policingPoints: number } | null`
  - `TreeReportAuthorization = { canReport: true; reason: null } | { canReport: false; reason: string }`
- `TreeForReport` stays structurally assignable without coupling `authorization.ts` to Prisma.
- Preserves exact check precedence and denial reason strings, reading `MIN_POLICING_POINTS` from `@/config/rules`.

## Call-Site Migration & Test Hygiene

- Direct migration of all 34 remaining domain-constant call sites (7 split imports between `@/config/site` and `@/config/rules`, 27 moved wholly to `@/config/rules`).
- Replace duplicated `min * factor` expressions in `inngest/functions/trees/verification-completed.ts`, `inngest/functions/trees/report-resolved.ts`, and `inngest/utils/update-verfier-points.ts` with `PLANTER_ECOSYSTEM_REWARD` / `VERIFIER_ECOSYSTEM_REWARD`.
- Remove obsolete `vi.mock("@/config/site", ...)` from `lib/auth/__tests__/action-atomic-debit.test.ts` and assert real thresholds from `@/config/rules`.
- Add zero-mock Vitest suites: `config/__tests__/rules.test.ts`, `lib/tree/__tests__/is-verification-complete.test.ts`, `lib/local-bounty/__tests__/utils.test.ts`, `lib/tree/__tests__/report-authorization.test.ts`, and `config/__tests__/env-isolation.test.ts`.
- Update `AGENTS.md` and `docs/AI_SETUP_AND_WORKFLOW.md` to replace the resolved `config/site.ts` testing gotcha.

## Non-Goals

- No Prisma queries or Inngest transactional changes (Candidate 4).
- No Pi payment settlement changes (Candidate 2).
- No new npm dependencies, no Prisma schema changes, no `.env*` edits.
- No re-exports left in `config/site.ts` and no renaming of `getUserRewards` / legacy constant casing.
