# Split Pure Domain Rules from `config/site.ts` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split pure MitiMara domain rules out of `config/site.ts` into a zero-env `config/rules.ts`, isolate URL env resolution into `config/site-url.ts`, decouple `inngest/client.ts` from runtime env imports, fix purity and strict-majority tie handling in `checkVerificationComplete`, deepen `lib/local-bounty/utils.ts` and `report/authorization.ts`, migrate all call sites directly, and add zero-mock in-process Vitest coverage.

**Architecture:** All domain constants and pure decision modules sit behind an `in-process` seam with zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next/*`, or `@/lib/notifications/telegram`. Only `config/site-url.ts` reads env vars (for `blog/feed.xml/route.ts`). `config/site.ts` retains only static brand metadata and `ACTIVE_COUNTRIES` with zero re-exports.

**Tech Stack:** TypeScript, Next.js 16 (App Router), Vitest 5, Inngest 4, `pnpm`.

**Spec:** [docs/superpowers/specs/2026-12-21-split-domain-rules-design.md](../specs/2026-12-21-split-domain-rules-design.md)

## Global Constraints

- Branch off `develop` (`refactor/split-domain-rules`); never commit directly to `main`.
- Zero new dependencies (`package.json` / `pnpm-lock.yaml`), zero Prisma schema changes, zero `.env*` reads or edits.
- Zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next/*`, or `@/lib/notifications/telegram` in `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/tree/is-verification-complete.ts`, `lib/local-bounty/utils.ts`, and `app/app/tree/[treeId]/report/authorization.ts` (type-only imports allowed).
- `config/rules.ts` uses `Object.freeze` + `Readonly<...>` (NOT `as const`) so numeric fields remain `number` for client `useState` callers.
- No compatibility re-exports left in `config/site.ts`.
- Report authorization tests live at `lib/tree/__tests__/report-authorization.test.ts` (avoids `[treeId]` path bracket glob issues on Windows/Vitest CLI).
- Every task leaves `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` green on its own commit; Task 3 also verifies `pnpm build`.

## Review Focus

1. **1–1 verification tie and input immutability** (`[true], false` and `[false], true` return `{ status: "incomplete" }`; `Object.freeze([true])` never throws) — pinned in Task 1.
2. **Even-max ties, concurrent overflow ties, and invalid `maxVerifications`** (`maxVerifications: 4` leaves `2–2` incomplete and completes at 3 matching votes; `[true, true, false], false` under default `max = 3` stays incomplete via strict-lead guard; `0`, `-1`, `1.5`, `NaN` throw `RangeError`) — pinned in Task 1.
3. **Bounty reward clock boundary, over-claimed pool, zero shares, and mixed shares** (`endDate > now` returns `0`, `endDate === now` is claimable, `bountyClaimed >= totalBounty` returns `0`, zero total shares returns `0` not `NaN`, mixed planter+verifier shares match weighted payout formula) — pinned in Task 1.
4. **Report authorization precedence** (null tree → already reported → null user → `policingPoints < MIN_POLICING_POINTS` → authentic tree denies planter and verifiers, allows outsider → fake tree allows only planter, denies verifiers/outsiders) — pinned in Task 1.
5. **Real zero-env runtime imports + whole-file multi-line/re-export/dynamic-import scan** (`config/__tests__/env-isolation.test.ts` in Task 3) and removing `vi.mock("@/config/site")` in `lib/auth/__tests__/action-atomic-debit.test.ts` against real thresholds (Task 2).

---

### Task 1: Create `config/rules.ts` & `config/site-url.ts` and deepen the 3 pure domain rule modules

**Files:**
- Create: `config/rules.ts`
- Create: `config/site-url.ts`
- Create: `config/__tests__/rules.test.ts`
- Create: `lib/tree/__tests__/is-verification-complete.test.ts`
- Create: `lib/local-bounty/__tests__/utils.test.ts`
- Create: `lib/tree/__tests__/report-authorization.test.ts`
- Modify: `lib/tree/is-verification-complete.ts`
- Modify: `lib/local-bounty/utils.ts`
- Modify: `app/app/tree/[treeId]/report/authorization.ts`
- Include already-written docs in commit: `GLOSSARY.md`, `docs/superpowers/specs/2026-12-21-split-domain-rules-design.md`, `docs/superpowers/plans/2026-12-21-split-domain-rules.md`

**Interfaces:**
- Consumes: `import type { SubscriptionConfig, TreeLogicConfig, LocalBountyLogicConfig } from "@/types/config"`, `calculateDistance` from `lib/utils.ts`, `env.NEXT_PUBLIC_APP_URL` from `@/env.mjs` (in `config/site-url.ts` only).
- Produces:
  - `config/rules.ts`: frozen `subscriptionConfig`, `treeLogicConfig`, `localBountyLogicConfig`, `STARTER_POINTS`, `MONTHS_BEFORE_TREES_ARCHIVE`, `MIN_POLICING_POINTS`, `POLICING_REWARDS`, `REWARD_COOLDOWN_DAYS`, `TREE_RECOMMENDATION_COST`, `MIN_EXCHANGE_POINTS`, `getVerificationQuorum(maxVerifications: number): number`, `CUTOFF_VERIFICATIONS`, `PLANTER_ECOSYSTEM_REWARD`, `VERIFIER_ECOSYSTEM_REWARD`.
  - `config/site-url.ts`: `getSiteUrl(): string`.
  - `lib/tree/is-verification-complete.ts`: `VerificationResult`, `VerificationPolicy`, `checkVerificationComplete(submissions: readonly boolean[], newSubmission: boolean, policy?: VerificationPolicy): VerificationResult`.
  - `lib/local-bounty/utils.ts`: `WithinEventParams`, `GetUserRewardsParams` (with optional `now?: Date`), `isWithinEvent`, `getUserRewards` (un-exports `getHuntRewardRate`, `getUserClaimmableReward`, `getBountyTotals`).
  - `app/app/tree/[treeId]/report/authorization.ts`: `ReportableTree`, `Reporter`, `TreeReportAuthorization`, `getTreeReportAuthorization(tree: ReportableTree, user: Reporter): TreeReportAuthorization`.

- [ ] **Step 1: Write the 4 failing zero-mock Vitest test files**
  - `config/__tests__/rules.test.ts`:
    - Verifies `getVerificationQuorum(1) === 1`, `(2) === 2`, `(3) === 2`, `(4) === 3`, `(5) === 3`.
    - Verifies `getVerificationQuorum` throws `RangeError` for `0`, `-1`, `1.5`, `Number.NaN`, `Number.POSITIVE_INFINITY`.
    - Verifies derived constants: `CUTOFF_VERIFICATIONS === 2`, `POLICING_REWARDS === 2`, `MIN_EXCHANGE_POINTS === 110`, `PLANTER_ECOSYSTEM_REWARD === 30`, `VERIFIER_ECOSYSTEM_REWARD === 6`.
    - Verifies `Object.isFrozen` on `subscriptionConfig`, `treeLogicConfig`, `localBountyLogicConfig`.
  - `lib/tree/__tests__/is-verification-complete.test.ts`:
    - Does not mutate `Object.freeze([true])` when adding `false` or `true`.
    - Default `max = 3`: `[true], true` → `{ status: "complete", result: true }`; `[false], false` → `{ status: "complete", result: false }`; `[true], false` → `{ status: "incomplete" }`; `[false], true` → `{ status: "incomplete" }`; `[true, false], true` → `{ status: "complete", result: true }`; `[true, false], false` → `{ status: "complete", result: false }`.
    - Even `max = 4`: `[true], true` → incomplete; `[true, false, true], false` → incomplete (2–2 tie); `[true, false, true], true` → `{ status: "complete", result: true }`.
    - Concurrent overflow tie under default `max = 3`: `[true, true, false], false` → `{ status: "incomplete" }` (2–2 tie guarded by strict lead).
    - Invalid policy `{ maxVerifications: 0 }` throws `RangeError`.
  - `lib/local-bounty/__tests__/utils.test.ts`:
    - `isWithinEvent`: inside radius (`distanceFromEvent === 0`, `withinEvent === true`), outside radius (`distanceFromEvent > 0`, `withinEvent === false`), exact same coordinates (`0`, `true`).
    - `getUserRewards`: returns `0` when `endDate > now`; claimable when `endDate.getTime() === now.getTime()`; returns `0` when `bountyClaimed >= totalBounty`; returns `0` (not `NaN`) when `bountyRewards` is empty or all counts are `0`; returns `0` when user has `0` trees planted and `0` verified; computes exact mixed planter (`* 6`) + verifier (`* 2`) share ratio against unclaimed Pi (e.g. total 1 planted + 2 verified = 10 shares, unclaimed `100`, user 1 planted + 1 verified = 8 shares → `80`).
  - `lib/tree/__tests__/report-authorization.test.ts`:
    - Precedence order: null tree (`"Tree not found"`), already reported (`"This tree has already been reported"`), null user (`"User not found"`), `policingPoints: 0` (`"You don't have enough policing points (minimum 1 required)"`).
    - Authentic tree: planter denied (`"You cannot report a tree you planted or verified"`), verifier denied (same message), outsider allowed (`{ canReport: true, reason: null }`).
    - Fake tree: planter allowed (`{ canReport: true, reason: null }`), verifier denied (`"Only the tree planter can contest a tree marked as fake"`), outsider denied (same message).

- [ ] **Step 2: Run the 4 new test files to verify RED**
  - Run: `pnpm test config/__tests__/rules.test.ts lib/tree/__tests__/is-verification-complete.test.ts lib/local-bounty/__tests__/utils.test.ts lib/tree/__tests__/report-authorization.test.ts`
  - Expected: FAIL (missing `@/config/rules` and old rule behavior).

- [ ] **Step 3: Implement `config/rules.ts`, `config/site-url.ts`, and update the 3 pure rule modules**
  - Create `config/rules.ts` with zero runtime imports (`import type` only), frozen `Readonly<...>` config objects (no `as const`), `getVerificationQuorum`, and all derived constants per spec.
  - Create `config/site-url.ts` exporting `getSiteUrl(): string` preserving `VERCEL_URL` (`https://${process.env.VERCEL_URL}`) precedence over `env.NEXT_PUBLIC_APP_URL`.
  - Update `lib/tree/is-verification-complete.ts`: import from `@/config/rules`, remove mutation, use `getVerificationQuorum`, add strict-lead check (`realCount >= cutoff && realCount > fakeCount`, symmetric for `fakeCount`).
  - Update `lib/local-bounty/utils.ts`: import from `@/config/rules`, add optional `now?: Date` to `GetUserRewardsParams` (default `new Date()`), un-export `getHuntRewardRate`/`getUserClaimmableReward`/`getBountyTotals`, unify the weighted share formula privately (`planted * planterRewardFactor + verified * verifierRewardFactor`), remove `date-fns` `isFuture` import in favor of `endDate.getTime() > now.getTime()`.
  - Update `app/app/tree/[treeId]/report/authorization.ts`: import `MIN_POLICING_POINTS` from `@/config/rules`, drop `./service` import, export structural `ReportableTree`, `Reporter`, `TreeReportAuthorization`.

- [ ] **Step 4: Run targeted tests, typecheck, lint, and full test suite**
  - Run: `pnpm test config/__tests__/rules.test.ts lib/tree/__tests__/is-verification-complete.test.ts lib/local-bounty/__tests__/utils.test.ts lib/tree/__tests__/report-authorization.test.ts; pnpm exec tsc --noEmit; pnpm lint; pnpm test`
  - Expected: All exit `0`; `lint` has `0` errors (only the 5 pre-existing unrelated warnings).

- [ ] **Step 5: Commit Task 1**
  - Stage only Task 1 files (`GLOSSARY.md`, spec, plan, `config/rules.ts`, `config/site-url.ts`, the 4 test files, and the 3 modified rule modules).
  - Commit: `git commit -m "refactor(domain): add zero-env rules module and deepen pure rule helpers"`

---

### Task 2: Migrate all 34 remaining call sites, decouple `inngest/client.ts`, and remove obsolete test mock

**Files:**
- Modify (split imports between `@/config/site` and `@/config/rules`, 7 files):
  1. `app/app/(geo-needed)/plant-tree/_components/confirm-tree-modal.tsx` (`treeLogicConfig` → `@/config/rules`)
  2. `components/content/mdx.tsx` (`treeLogicConfig`, `CUTOFF_VERIFICATIONS` → `@/config/rules`)
  3. `components/payments/donate.tsx` (`subscriptionConfig` → `@/config/rules`)
  4. `components/payments/subscribe.tsx` (`subscriptionConfig` → `@/config/rules`)
  5. `content/blog/snippets/planting-summary.mdx` (`treeLogicConfig` → `@/config/rules`)
  6. `content/blog/snippets/verification-summary.mdx` (`treeLogicConfig` → `@/config/rules`)
  7. `inngest/functions/trees/verification-completed.ts` (`PLANTER_ECOSYSTEM_REWARD`, `VERIFIER_ECOSYSTEM_REWARD` from `@/config/rules`; drop `treeLogicConfig`, replace both `min * factor` expressions)
- Modify (move entire import from `@/config/site` → `@/config/rules`, 27 files):
  - Actions (7):
    - `actions/local-bounty/create-bounty.ts`
    - `actions/rewards/exchange-points.ts`
    - `actions/tree/add-evidence.ts`
    - `actions/tree/create-tree-report.ts`
    - `actions/tree/create-tree.ts`
    - `actions/tree/recommend-tree.ts`
    - `actions/tree/submit-verification.ts`
  - API routes & utils (4):
    - `app/api/payments/approve/utils.ts`
    - `app/api/payments/complete/complete-critical-tasks.ts`
    - `app/api/sign-cloudinary-params/route.ts`
    - `app/api/trees/find-nearby/route.ts`
  - UI & marketing (7):
    - `app/(marketing)/donate/_components/donation-options.tsx`
    - `app/app/(geo-needed)/local-bounty/create/_components/create-bounty-form.tsx`
    - `app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx`
    - `app/app/(geo-needed)/plant-tree/_components/tree-recommendation.tsx`
    - `app/app/(geo-needed)/verify-tree/_components/verify-tree-client.tsx`
    - `app/app/exchange/ecosystem/page.tsx`
    - `app/app/tree/[treeId]/_component/evidence-modal.tsx`
  - Inngest (6):
    - `inngest/functions/payments/finish-bounty-deposit.ts`
    - `inngest/functions/points/exchange-created.ts`
    - `inngest/functions/trees/archive-outdated-trees.ts`
    - `inngest/functions/trees/new-report.ts`
    - `inngest/functions/trees/report-resolved.ts` (`POLICING_REWARDS`, `PLANTER_ECOSYSTEM_REWARD` from `@/config/rules`; replace `minPlanterPoints * planterRewardFactor`)
    - `inngest/utils/update-verfier-points.ts` (`MIN_POLICING_POINTS`, `PLANTER_ECOSYSTEM_REWARD`, `VERIFIER_ECOSYSTEM_REWARD` from `@/config/rules`; replace both `min * factor` expressions)
  - Lib (3):
    - `lib/auth/index.ts`
    - `lib/services/profile.ts`
    - `lib/tree/services.ts`
- Modify (env decoupling, 2 files):
  - `app/(marketing)/blog/feed.xml/route.ts` (import `getSiteUrl` from `@/config/site-url`, call `const siteUrl = getSiteUrl()`, replace `siteConfig.url` with `siteUrl`)
  - `inngest/client.ts` (change `import { TelegramEventType }` to `import type { TelegramEventType }`)
- Modify (test cleanup, 1 file):
  - `lib/auth/__tests__/action-atomic-debit.test.ts` (remove `vi.mock("@/config/site", ...)` and assert real thresholds from `@/config/rules`: `treeLogicConfig.minPlanterPoints`, `localBountyLogicConfig.minCreatorPoints`, `TREE_RECOMMENDATION_COST`)

**Interfaces:**
- Consumes: All exports from `config/rules.ts` and `getSiteUrl` from `config/site-url.ts` (Task 1).
- Produces: Zero remaining imports of domain rule symbols from `@/config/site`, zero uses of `siteConfig.url`, and zero runtime Telegram import in `inngest/client.ts`.

- [ ] **Step 1: Migrate all 34 domain-rule import sites, `feed.xml/route.ts`, and `inngest/client.ts`**
  - Update the 7 split-import files, 27 full-move files, `app/(marketing)/blog/feed.xml/route.ts`, and `inngest/client.ts` exactly as listed above.
  - Replace the 3 Inngest `min * factor` duplications with `PLANTER_ECOSYSTEM_REWARD` / `VERIFIER_ECOSYSTEM_REWARD`.
  - Confirm with `git grep` that no caller outside `config/site.ts` imports any domain symbol from `@/config/site` or reads `siteConfig.url` / `siteConfig.ogImage`.

- [ ] **Step 2: Remove `vi.mock("@/config/site")` in `lib/auth/__tests__/action-atomic-debit.test.ts`**
  - Delete the `vi.mock("@/config/site", ...)` block and import `localBountyLogicConfig`, `treeLogicConfig`, `TREE_RECOMMENDATION_COST` from `@/config/rules`.
  - Add `expectedCost` per case and assert `points: { gte: expectedCost }` instead of `expect.any(Number)`.

- [ ] **Step 3: Run typecheck, lint, and full test suite**
  - Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test`
  - Expected: All exit `0`; `lint` has `0` errors (5 pre-existing unrelated warnings).

- [ ] **Step 4: Commit Task 2**
  - Stage only Task 2 files (37 modified files).
  - Commit: `git commit -m "refactor: migrate domain rule callers to config/rules and decouple inngest"`

---

### Task 3: Strip env & domain rules from `config/site.ts`, add env-isolation tests, update docs, and verify build

**Files:**
- Create: `config/__tests__/env-isolation.test.ts`
- Modify: `config/site.ts`
- Modify: `types/config.d.ts`
- Modify: `AGENTS.md`
- Modify: `docs/AI_SETUP_AND_WORKFLOW.md`

**Interfaces:**
- Consumes: Task 1 & Task 2 clean call sites.
- Produces: Zero-env `config/site.ts` (`siteConfig: Readonly<SiteConfig>` with `name`, `description`, `admin`, `links`; `ACTIVE_COUNTRIES = 29`; zero domain constants/re-exports), updated `SiteConfig` type, env-isolation regression test suite, and accurate repo docs.

- [ ] **Step 1: Write failing `config/__tests__/env-isolation.test.ts`**
  1. Whole-file source scan (handling multi-line `import ... from`, `export ... from`, and dynamic `import(...)`) verifying `config/rules.ts`, `config/site.ts`, `inngest/client.ts`, `lib/tree/is-verification-complete.ts`, `lib/local-bounty/utils.ts`, and `app/app/tree/[treeId]/report/authorization.ts` contain zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next/*`, or `@/lib/notifications/telegram`.
  2. Repo-wide scan across `actions/`, `app/`, `components/`, `content/`, `inngest/`, `lib/`, and `hooks/` (with non-vacuity guard `files.length > 0`) confirming zero imports of any domain rule symbol (`subscriptionConfig`, `treeLogicConfig`, `localBountyLogicConfig`, `STARTER_POINTS`, `MONTHS_BEFORE_TREES_ARCHIVE`, `MIN_POLICING_POINTS`, `POLICING_REWARDS`, `REWARD_COOLDOWN_DAYS`, `TREE_RECOMMENDATION_COST`, `CUTOFF_VERIFICATIONS`, `MIN_EXCHANGE_POINTS`, `PLANTER_ECOSYSTEM_REWARD`, `VERIFIER_ECOSYSTEM_REWARD`, `getVerificationQuorum`) from `@/config/site`.
  3. Direct runtime imports (`await import("@/config/site")`, `await import("@/config/rules")`, `await import("@/inngest/client")`) succeed in Vitest with zero `.env`, asserting `siteConfig.name === "MitiMara"`, `"url" in siteConfig === false`, `"ogImage" in siteConfig === false`, `ACTIVE_COUNTRIES === 29`, and `inngest.id === "MitiMara"`.

- [ ] **Step 2: Run `config/__tests__/env-isolation.test.ts` to verify RED**
  - Run: `pnpm test config/__tests__/env-isolation.test.ts`
  - Expected: FAIL (`config/site.ts` still imports `@/env.mjs` and exposes `url`/`ogImage`).

- [ ] **Step 3: Strip `config/site.ts` & `types/config.d.ts`, update `AGENTS.md` & `docs/AI_SETUP_AND_WORKFLOW.md`**
  - `config/site.ts`: remove `@/env.mjs`, `baseUrl`, `url`, `ogImage`, and all domain rule constants; export frozen `siteConfig: Readonly<SiteConfig>` (`name`, `description`, `admin`, `links`) and `ACTIVE_COUNTRIES = 29`.
  - `types/config.d.ts`: remove `url` and `ogImage` from `SiteConfig`.
  - `AGENTS.md` & `docs/AI_SETUP_AND_WORKFLOW.md`: replace the resolved `config/site.ts` testing gotcha with a note that pure domain rules (`config/rules.ts`), static site metadata (`config/site.ts`), and `inngest/client.ts` are now env-free (only `config/site-url.ts` reads `@/env.mjs`).

- [ ] **Step 4: Run full verification (including `pnpm build`)**
  - Run: `pnpm test config/__tests__/env-isolation.test.ts; pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`
  - Expected: All exit `0`; `lint` has `0` errors (only the 5 pre-existing unrelated warnings); `pnpm build` completes cleanly with Turbopack + TypeScript + static page generation.

- [ ] **Step 5: Commit Task 3**
  - Stage only Task 3 files (`config/__tests__/env-isolation.test.ts`, `config/site.ts`, `types/config.d.ts`, `AGENTS.md`, `docs/AI_SETUP_AND_WORKFLOW.md`).
  - Commit: `git commit -m "refactor(config): decouple site metadata from env and pin env isolation"`
