# Consolidated Read Queries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate all 17 scattered read-query sites into a compact, env-free, unit-tested `lib/queries/` slice, fix all 6 verified query defects, and delete the 10 superseded service files.

**Architecture:** `lib/queries/types.ts`, `lib/queries/rules.ts`, and 6 domain query modules (`trees.ts`, `bounties.ts`, `profile.ts`, `stats.ts`, `rewards.ts`, `reports.ts`) have zero runtime imports of `@/lib/prisma`, `@/env.mjs`, or `next/*`, accepting minimal structural `db` clients directly compatible with `PrismaClient`. `lib/queries/index.ts` is the sole composition barrel binding `prisma` and `env.PI_EXPLORER_LINK`.

**Tech Stack:** TypeScript, Next.js App Router, Prisma 7, `date-fns`, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-21-read-queries-design.md](../specs/2026-12-21-read-queries-design.md)

## Global Constraints

- Branch: `refactor/read-queries` off `develop`. Never touch `main`.
- Zero changes to `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, or `.env*` files.
- Keep every new file under `lib/queries/` concise (~60–220 lines) and free of heavyweight repository/in-memory-store abstractions.
- Client-bundle safety: `lib/queries/types.ts` and `lib/queries/rules.ts` must stay client-safe (`import type` only from `@/generated/prisma/enums`, zero runtime `@/lib/prisma`, `@/env.mjs`, or `next/*` imports), and `"use client"` components must use `import type` from `@/lib/queries/types`.
- Keep `TreeForReport = TreeForReportRecord | null`, `TreeData` alias, `NearbyTreeReturnType`, `UnverifiedTrees`, and `GetBountyHuntDetail` compatible with existing callers.
- `CompletedTreeRecommendation` uses `localNurseries: unknown` so `lib/queries/types.ts` avoids `@prisma/client` runtime/Json imports while matching the page cast.
- On Windows PowerShell 5.1, use `;` (not `&&`) and `-LiteralPath` when inspecting bracketed paths like `[treeId]`.

## Review Focus

1. Equator / Prime Meridian `(0, 0)` coordinates: `isValidCoordinate(0, 0)` is `true`, `queryTrees` applies bounding-box and distance filtering at `0` instead of skipping, and `queryNearbyTree` accepts `0, 0`.
2. Polar / antimeridian bounding-box wrap: `computeGeoBoundingBox` omits `minLng`/`maxLng` (`null`) when approaching poles (`±90°`), `cosMaxLat <= 1e-6`, `lngDelta >= 180`, or crossing `±180°`, so `buildGeoWhereFilter` filters latitude only and never excludes valid nearby trees.
3. `totalBalance === 0` (or non-finite / negative) in `computePotProgressPercent`: returns `0` instead of `NaN` or `Infinity`, and clamps positive values to `[0, 100]`.
4. Rejected DB promises inside `queryTreeForReport`, `queryReportDetails`, and `queryUserForAdmin`: `return await` inside `try/catch` catches rejections and returns `null` rather than leaking unhandled/uncaught rejections.
5. `queryUserRewardsSummary`: matches `lib/payments` strict `updatedAt > lastExchange` cutoff (where `lastExchange = exchangeHistory[0]?.updatedAt ?? createdAt`) using O(1) `findFirst` existence queries (`select: { id: true }`) instead of loading all tree/verification rows.

---

### Task 1: Pure Types & Pure Query Rules (`lib/queries/types.ts`, `lib/queries/rules.ts`)

**Files:**
- Create: `lib/queries/types.ts`
- Create: `lib/queries/rules.ts`
- Test: `lib/queries/__tests__/rules.test.ts`

**Interfaces:**
- Consumes: `calculateDistance` from `@/lib/utils`, `REWARD_COOLDOWN_DAYS` from `@/config/rules`, `addDays` from `date-fns`, `import type * as $Enums` from `@/generated/prisma/enums`.
- Produces:
  - Types in `lib/queries/types.ts`: `GeoBoundingBox`, `TreeMapItem`, `TreeData`, `TreeMapItemWithDistance`, `TreeMapQueryParams`, `LocalBountySummary`, `BountyCardItem`, `BountyHuntDetail`, `NearbyTree`, `TreeDetail`, `UnverifiedTreeSummary`, `TreeForReportRecord`, `TreeForReport`, `TreeCodeResult`, `UserProfile`, `UserExchangeHistoryItem`, `UserRewardsSummary`, `ReferrerSummary`, `ReferralLeaderboardEntry`, `PublicPot`, `SiteStats`, `ExchangeDetails`, `ParticipantRewardDetail`, `CompletedTreeRecommendation`, `ReportDetails`, `AdminUserSummary`.
  - Constants & pure functions in `lib/queries/rules.ts`:
    - `DEFAULT_TREES_RADIUS_KM = 6000`
    - `isValidCoordinate(latitude: number | null | undefined, longitude: number | null | undefined): boolean`
    - `computeGeoBoundingBox(latitude: number, longitude: number, radiusKm: number): GeoBoundingBox | null`
    - `buildGeoWhereFilter(box: GeoBoundingBox | null): { latitude?: { gte: number; lte: number }; longitude?: { gte: number; lte: number } }`
    - `filterAndSortTreesByDistance<T extends { latitude: number; longitude: number }>(trees: readonly T[], params: { latitude?: number | null; longitude?: number | null; radius?: number; sortBy?: "distance" | "newest" | "oldest" }): (T & { distance?: number })[]`
    - `pickNearestTreeWithinDistance<T extends { latitude: number; longitude: number }>(trees: readonly T[], latitude: number, longitude: number, maxDistanceKm: number): T | null`
    - `computePotProgressPercent(balance: number, totalBalance: number): number`
    - `summarizeUserRewards(input: { points: number; createdAt: Date; exchangeHistory: UserExchangeHistoryItem[]; hasEligibleActivity: boolean }): UserRewardsSummary`
    - `formatPiExplorerTxLink(explorerBaseUrl: string, txId: string | null | undefined): string | null`

- [ ] **Step 1: Write failing tests in `lib/queries/__tests__/rules.test.ts`**
  Cover:
  - `isValidCoordinate`: accepts `(0, 0)`, `(-90, -180)`, `(90, 180)`; rejects `null`, `undefined`, `NaN`, `Infinity`, out-of-range lat/lng.
  - `computeGeoBoundingBox` & `buildGeoWhereFilter`: equator/prime-meridian `(0, 0)`, polar clamp (`89.9°`, `radiusKm = 500` -> `minLng: null, maxLng: null`), antimeridian crossing (`0, 179.9`, `radiusKm = 100` -> `minLng: null, maxLng: null`), `lngDelta >= 180` (`radiusKm = 25000`), `radiusKm = 0`, negative/NaN `radiusKm` -> `null`.
  - `filterAndSortTreesByDistance`: runs at `(0, 0)`, skips distance when either coord is missing/invalid, filters `<= radius`, sorts by `"distance"` when requested, defaults radius to `DEFAULT_TREES_RADIUS_KM`.
  - `pickNearestTreeWithinDistance`: preserves input FIFO order and returns first item `<= maxDistanceKm`, else `null`.
  - `computePotProgressPercent`: returns `0` for `totalBalance === 0`, negative/non-finite totals, or `balance <= 0`; clamps values `> totalBalance` to `100`.
  - `summarizeUserRewards`: uses `exchangeHistory[0].updatedAt` when non-empty, else `createdAt`; computes `nextClaimDate = addDays(lastExchange, REWARD_COOLDOWN_DAYS)`; flags `hasPendingExchange` only when an item has `status === "INITIATED"`; preserves `hasEligibleActivity` as `verifiedOrPlantedAuthTrees`.
  - `formatPiExplorerTxLink`: trims trailing slashes on base URL and whitespace on `txId`; returns `null` when either is empty/null/undefined.

- [ ] **Step 2: Run test to verify failure**
  Run: `pnpm exec vitest run lib/queries/__tests__/rules.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `lib/queries/types.ts` and `lib/queries/rules.ts`**
  Keep both files env-free and concise. In `computeGeoBoundingBox`, use Earth radius `6371`, safety pad `1.005`, plus `1e-6` deg epsilon; clamp `minLat` to `-90` and `maxLat` to `90`; omit longitude bounds (`minLng: null, maxLng: null`) if `minLat <= -90`, `maxLat >= 90`, `cosMaxLat <= 1e-6`, `lngDelta >= 180`, or `longitude - lngDelta < -180` or `longitude + lngDelta > 180`. Note `filterAndSortTreesByDistance` must copy before sorting and treat `radius` with `DEFAULT_TREES_RADIUS_KM` fallback when `undefined`.

- [ ] **Step 4: Run test to verify pass**
  Run: `pnpm exec vitest run lib/queries/__tests__/rules.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add -- lib/queries/types.ts lib/queries/rules.ts lib/queries/__tests__/rules.test.ts`
  `git commit -m "feat(queries): add env-free query types and pure read-query rules"`

---

### Task 2: Domain Read-Query Modules, Composition Barrel, & Unit Tests

**Files:**
- Create: `lib/queries/trees.ts`
- Create: `lib/queries/bounties.ts`
- Create: `lib/queries/profile.ts`
- Create: `lib/queries/stats.ts`
- Create: `lib/queries/rewards.ts`
- Create: `lib/queries/reports.ts`
- Create: `lib/queries/index.ts`
- Modify: `config/__tests__/env-isolation.test.ts`
- Test: `lib/queries/__tests__/queries.test.ts`

**Interfaces:**
- Consumes: Task 1 types & rules; `EDITABLE_TREE_STATUSES` from `@/lib/trees/rules`; `treeLogicConfig` from `@/config/rules`; `prisma` from `@/lib/prisma` (only in `index.ts`); `env` from `@/env.mjs` (only in `index.ts`).
- Produces:
  - `lib/queries/trees.ts`: `queryTrees(db, params?)`, `queryNearbyTree(db, userId, latitude, longitude)`, `queryTreeById(db, id)`, `queryTreesAwaitingVerification(db, userId)`, `queryTreeForReport(db, treeId)`, `queryTreeCode(db, treeId, planterId)`.
  - `lib/queries/bounties.ts`: `BOUNTY_CARD_SELECT`, `queryBountyHuntById(db, id)`, `queryActiveContest(db, bountyId, now?)`, `queryActiveBountyContests(db, now?)`, `queryOpenBountyContests(db, now?)`, `queryBountiesByCreator(db, creatorId)`.
  - `lib/queries/profile.ts`: `queryUserProfile(db, userId)`, `queryUserRewardsSummary(db, userId)`, `queryReferrer(db, username)`, `queryReferralLeaderboard(db, limit?)`.
  - `lib/queries/stats.ts`: `PUBLIC_OPEN_POT_WHERE`, `PUBLIC_POT_SELECT`, `queryPublicOpenPots(db)`, `querySiteStats(db)`.
  - `lib/queries/rewards.ts`: `queryExchangeDetails(db, id, explorerBaseUrl)`, `queryParticipantRewardDetail(db, rewardId)`, `queryCompletedTreeRecommendation(db, id)`.
  - `lib/queries/reports.ts`: `queryReportDetails(db, reportId)`, `queryUserForAdmin(db, userId)`.
  - `lib/queries/index.ts`: bound exports (`getTrees`, `findNearbyTree`, `getTree`, `getTreesAwaitingVerification`, `getTreeForReport`, `getTreeCode`, `getBountyHuntById`, `getActiveContest`, `getActiveBountyContests`, `getOpenBountyContests`, `getBountiesByCreator`, `getUserProfile`, `getUserRewardsSummary`, `getReferrer`, `getReferralLeaderboard`, `getPublicOpenPots`, `getSiteStats`, `getExchangeDetails`, `getParticipantRewardDetail`, `getCompletedTreeRecommendation`, `getReportDetails`, `getUserForAdmin`) + `export type * from "./types"`.

- [ ] **Step 1: Write failing tests in `lib/queries/__tests__/queries.test.ts` and update `config/__tests__/env-isolation.test.ts`**
  - Add `lib/queries/types.ts`, `lib/queries/rules.ts`, `lib/queries/trees.ts`, `lib/queries/bounties.ts`, `lib/queries/profile.ts`, `lib/queries/stats.ts`, `lib/queries/rewards.ts`, `lib/queries/reports.ts` to `PURE_SEAM_FILES` in `config/__tests__/env-isolation.test.ts`.
  - In `lib/queries/__tests__/queries.test.ts`, use concise fake `db` objects to assert:
    - `queryTrees`: includes `archivedAt: null`, maps `VERIFYING` -> `{ in: ["LISTED", "VERIFYING"] }` and `MATURED` -> `status: "MATURED", isAuthentic: true`, omits `verifications` in `select`, applies bounding box for `(0, 0)`, and handles `sortBy: "distance"`.
    - `queryNearbyTree`: returns `null` for invalid coords without querying; applies `archivedAt: null`, `planterId: { not: userId }`, `verifications: { none: { verifierId: userId } }`, bounding box for `maxVerifierDistance`, `orderBy: { createdAt: "asc" }`; returns first FIFO tree within distance; catches rejected promise -> `null`.
    - `queryTreeById`: filters `{ id, archivedAt: null }`.
    - `queryTreesAwaitingVerification`: filters `archivedAt: null` and `status: { in: [...EDITABLE_TREE_STATUSES] }`.
    - `queryTreeForReport`: filters `{ id, status: "MATURED", archivedAt: null }`, catches rejected promise -> `null`.
    - `queryTreeCode`: returns `null` on empty `treeId` without querying; filters `{ id: treeId, planterId, archivedAt: null }`; catches rejected promise -> `null`.
    - `queryActiveContest`: uses `findFirst` with `{ id, startDate: { lte: now }, endDate: { gte: now }, paymentId: { not: null } }`.
    - `queryActiveBountyContests`, `queryOpenBountyContests`, `queryBountiesByCreator`: verify predicates, `orderBy`, and shared card select.
    - `queryUserRewardsSummary`: returns `null` if user missing; calls `tree.findFirst` & `treeVerification.findFirst` (O(1), `select: { id: true }`, `updatedAt: { gt: lastExchange }`, strict cutoff); uses `exchangeHistory[0].updatedAt` else `createdAt`.
    - `querySiteStats`: returns `{ users, trees, treeVerifications, totalBalance, pots }` on success and `{ users: 0, trees: 0, treeVerifications: 0, totalBalance: 0, pots: [] }` on rejection.
    - `queryExchangeDetails`: filters payment by `{ purposeId: id, type: "POINTS_EXCHANGE", txId: { not: null } }`, `orderBy: { createdAt: "desc" }`, formats `piTransactionLink`.
    - `queryCompletedTreeRecommendation`: selects explicit 22 fields (no `userId`, `error`, `requestId`, `latitude`, `longitude`) and returns `null` if missing or `status !== "COMPLETED"`.
    - `queryReportDetails` & `queryUserForAdmin`: catch rejected promises -> `null`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm exec vitest run lib/queries/__tests__/queries.test.ts config/__tests__/env-isolation.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement the 6 domain query modules and `lib/queries/index.ts`**
  Each module uses minimal structural `db` interfaces (avoiding runtime `@/lib/prisma` imports) compatible with `PrismaClient`. Check `queryExchangeDetails` uses `Promise.all` (no unnecessary `$transaction` for independent reads); `querySiteStats` uses `Promise.all`; `queryUserRewardsSummary` uses `Promise.all` for the two `findFirst` checks. Use `return await` inside every `try/catch`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `pnpm exec vitest run lib/queries/__tests__/queries.test.ts config/__tests__/env-isolation.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add -- lib/queries/ config/__tests__/env-isolation.test.ts`
  `git commit -m "feat(queries): add domain read-query modules, barrel, and unit tests"`

---

### Task 3: Rewire All 17 Callers, Delete 10 Superseded Files, & Pin Wiring Tests

**Files:**
- Modify (API routes — 5):
  - `app/api/me/profile/route.ts`
  - `app/api/me/rewards/route.ts`
  - `app/api/trees/route.ts`
  - `app/api/trees/find-nearby/route.ts`
  - `app/api/trees/[treeId]/code/route.ts`
- Modify (RSC pages/components — 23 files total across routes/components):
  - `app/(marketing)/revenue-pots/_components/pots.tsx`
  - `app/(marketing)/donate/_components/impact-stats.tsx`
  - `app/(marketing)/donate/_components/transparency-section.tsx`
  - `components/marketing/home/stats.tsx`
  - `components/marketing/home/sliding-banner.tsx`
  - `app/app/(geo-needed)/trees/searchParams.ts`
  - `app/app/(geo-needed)/trees/components/trees-content.tsx`
  - `app/app/(geo-needed)/trees/components/trees-map.tsx`
  - `app/app/(geo-needed)/trees/components/tree-marker-with-popup.tsx`
  - `app/app/(geo-needed)/trees/utils.ts`
  - `app/app/(geo-needed)/local-bounty/page.tsx`
  - `app/app/(geo-needed)/local-bounty/creator/[creatorId]/page.tsx`
  - `app/app/(geo-needed)/local-bounty/active/page.tsx`
  - `app/app/(geo-needed)/local-bounty/[bountyId]/page.tsx`
  - `app/app/(geo-needed)/local-bounty/[bountyId]/hunt/page.tsx`
  - `app/app/tree/[treeId]/page.tsx`
  - `app/app/tree/[treeId]/report/_components/tree-report-content.tsx`
  - `app/app/tree/[treeId]/report/_components/report-form-container.tsx`
  - `app/app/reports/[id]/_components/report-detail-content.tsx`
  - `app/app/admin/users/[id]/reward/components/reward-user-content.tsx`
  - `app/app/invite/page.tsx`
  - `app/app/referrals/_components/referral-leaderboard.tsx`
  - `app/app/exchange/ecosystem/[id]/page.tsx`
  - `app/app/rewards/bounty-contest/[rewardId]/page.tsx`
  - `app/app/recommended-tree/[id]/page.tsx`
- Modify (validation type re-exports — 2):
  - `lib/validations/tree.ts`
  - `lib/validations/local-bounty/service.ts`
- Delete (10 superseded files):
  - `lib/services/bounty-hunt.ts`
  - `lib/services/exchange.ts`
  - `lib/services/profile.ts`
  - `lib/services/referrer.ts`
  - `lib/services/stats.ts`
  - `lib/tree/services.ts`
  - `app/app/(geo-needed)/trees/services.ts`
  - `app/app/admin/users/[id]/service.ts`
  - `app/app/reports/[id]/service.ts`
  - `app/app/tree/[treeId]/report/service.ts`
- Modify: `lib/trees/__tests__/wiring.test.ts`
- Create: `lib/queries/__tests__/wiring.test.ts`

- [ ] **Step 1: Rewire all API routes, RSC pages/components, and validation type files**
  Ensure:
  - `pots.tsx` uses `getPublicOpenPots()` from `@/lib/queries` and `computePotProgressPercent(pot.balance, totalBalance)` from `@/lib/queries/rules`.
  - `transparency-section.tsx` sorts `[...(pots ?? [])].sort(...)` (non-mutating).
  - `sliding-banner.tsx` remains a Server Component and defines the static `mainnetAnnouncements`/`introAnnouncements` arrays and `getIntroAnnouncement()` inline using `env.NEXT_PUBLIC_PINET_URL.includes("testnet")`.
  - Client components (`trees-map.tsx`, `tree-marker-with-popup.tsx`, `report-form-container.tsx`) and `trees/utils.ts` use `import type` from `@/lib/queries/types`.
  - `app/app/(geo-needed)/trees/searchParams.ts` re-exports `defaultRadius = DEFAULT_TREES_RADIUS_KM`.
  - `app/api/trees/[treeId]/code/route.ts` calls `getTreeCode(treeId, caller.id)` with zero `@/lib/prisma` import.
  - `lib/validations/tree.ts` uses `import type { NearbyTree, UnverifiedTreeSummary } from "@/lib/queries/types"` and exports `NearbyTreeReturnType = NearbyTree | null` and `UnverifiedTrees = UnverifiedTreeSummary[]`.
  - `lib/validations/local-bounty/service.ts` uses `import type { BountyHuntDetail } from "@/lib/queries/types"` and exports `GetBountyHuntDetail = BountyHuntDetail | null`.

- [ ] **Step 2: Delete all 10 superseded files**

- [ ] **Step 3: Update `lib/trees/__tests__/wiring.test.ts` and create `lib/queries/__tests__/wiring.test.ts`**
  - In `lib/trees/__tests__/wiring.test.ts`: point the `findNearbyTree` `archivedAt: null` check at `lib/queries/trees.ts`, assert `app/api/trees/[treeId]/code/route.ts` delegates to `getTreeCode` without `@/lib/prisma`, and assert `lib/validations/tree.ts` uses `import type` from `@/lib/queries/types`.
  - In `lib/queries/__tests__/wiring.test.ts`: assert all 10 deleted files do not exist, zero files under `app/` import `@/lib/prisma`, and only `lib/queries/index.ts` under `lib/queries/` imports `@/lib/prisma` or `@/env.mjs`.

- [ ] **Step 4: Verify**
  Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`
  Expected: All 4 exit `0`.

- [ ] **Step 5: Commit**
  Stage all changes cleanly and commit:
  `refactor(queries): wire callers to lib/queries and remove scattered read services`
