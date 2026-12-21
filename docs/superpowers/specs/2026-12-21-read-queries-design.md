# Consolidated Read Queries — Design Spec

**Date:** 2026-12-21
**Status:** Approved
**Branch:** `refactor/read-queries` (off `develop`)
**Glossary:** [GLOSSARY.md](../../../GLOSSARY.md)
**Architecture Review Reference:** Candidate 7 (Scattered Read Queries — direct typed query functions with injected structural `db` client; no heavyweight two-adapter ports per `codebase-design`)

## Problem

Read queries are currently scattered across 17 sites — 5 files under `lib/services/`, [lib/tree/services.ts](../../../lib/tree/services.ts), 4 route-local `service(s).ts` files under `app/app/`, 6 inline `prisma.*` RSC pages/components, and [app/api/trees/[treeId]/code/route.ts](../../../app/api/trees/%5BtreeId%5D/code/route.ts) — with zero unit tests and 6 verified defect classes:

1. **Missing `await` inside `try/catch`** ([app/app/tree/[treeId]/report/service.ts](../../../app/app/tree/%5BtreeId%5D/report/service.ts)): `return prisma.tree.findUnique(...)` returns an un-awaited promise, so rejected DB errors bypass the `catch` block and crash the route.
2. **Falsy `0`-coordinate bug, unused join, & unbounded scans** ([app/app/(geo-needed)/trees/services.ts](../../../app/app/(geo-needed)/trees/services.ts), [lib/tree/services.ts](../../../lib/tree/services.ts)): `if (latitude && longitude)` skips radius filtering when either coordinate is `0` (Equator / Prime Meridian); `getTrees` selects unused `verifications`; both `getTrees` and `findNearbyTree` load every matching **Tree** row into memory before filtering in JS without a latitude/longitude bounding-box pre-filter.
3. **Divide-by-zero (`NaN`) progress bar & duplicated pot query** ([app/(marketing)/revenue-pots/_components/pots.tsx](../../../app/(marketing)/revenue-pots/_components/pots.tsx)): `(pot.balance / totalBalance) * 100` evaluates to `NaN` when `totalBalance === 0`, and duplicates the open public `Pot` query from [lib/services/stats.ts](../../../lib/services/stats.ts).
4. **Over-fetching, naming collision, & casing typo** ([lib/services/profile.ts](../../../lib/services/profile.ts)): `getUserRewards` loads every authentic `plantedTrees` and `treeVerifications` row into memory just to check `.length > 0` instead of an O(1) DB existence check aligned with `lib/payments/adapters.ts`, collides in name with `getUserRewards` in [lib/local-bounty/utils.ts](../../../lib/local-bounty/utils.ts), and `getUserprofile` has inconsistent casing.
5. **Dead exports, asymmetric fallback, & top-level env coupling** ([lib/services/stats.ts](../../../lib/services/stats.ts), [lib/services/exchange.ts](../../../lib/services/exchange.ts)): `getPointCoefficient` and `getAnnouncement` have zero callers; `getSiteStats`'s `catch` branch omits `totalBalance` and `pots`; top-level `@/env.mjs` imports block env-free unit testing.
6. **Duplicated `select` projections & inline Prisma coupling**: The **Local Bounty** card `select` is copy-pasted across [lib/services/bounty-hunt.ts](../../../lib/services/bounty-hunt.ts), `local-bounty/page.tsx`, and `local-bounty/creator/[creatorId]/page.tsx`; `app/` directly imports `@/lib/prisma` in 7 read sites; and read queries have zero unit tests.

## Approaches

1. **Rejected — Heavyweight Ports & Adapters repository layer (`lib/queries/adapters.ts` + in-memory stores):** Pure read projections do not carry multi-step transactional invariants or external third-party SDKs, so introducing repository ports and full in-memory store clones fails the `codebase-design` two-adapter test and recreates the oversized-file problem.
2. **Rejected — Keep route-local `service(s).ts` files:** Preserves duplicated `select` blocks, inline `@/lib/prisma` imports across `app/`, inconsistent error handling, and top-level `@/env.mjs` coupling.
3. **Adopted — Compact, domain-grouped `lib/queries/` with structural `db` injection:** Keep `types.ts`, `rules.ts`, and 6 focused query modules (`trees.ts`, `bounties.ts`, `profile.ts`, `stats.ts`, `rewards.ts`, `reports.ts`) completely free of runtime `@/lib/prisma`, `@/env.mjs`, and `next/*` imports. Each query accepts a minimal structural `db` client directly compatible with `PrismaClient`, so unit tests pass tiny fake `db` objects in Vitest without `.env`. [lib/queries/index.ts](../../../lib/queries/index.ts) is the sole composition barrel binding `prisma` and `env.PI_EXPLORER_LINK`.

## Settled Decisions

- **Module layout (`lib/queries/`):**
  - `lib/queries/types.ts` — env-free, client-safe types (`import type` only from `@/generated/prisma/enums`). Exports `GeoBoundingBox`, `TreeMapItem` (plus `TreeData` alias), `TreeMapItemWithDistance`, `TreeMapQueryParams`, `LocalBountySummary`, `BountyCardItem`, `BountyHuntDetail`, `NearbyTree`, `TreeDetail`, `UnverifiedTreeSummary`, `TreeForReportRecord`, `TreeForReport` (`TreeForReportRecord | null`), `TreeCodeResult`, `UserProfile`, `UserExchangeHistoryItem`, `UserRewardsSummary`, `ReferrerSummary`, `ReferralLeaderboardEntry`, `PublicPot`, `SiteStats`, `ExchangeDetails`, `ParticipantRewardDetail`, `CompletedTreeRecommendation`, `ReportDetails`, `AdminUserSummary`.
  - `lib/queries/rules.ts` — env-free pure rules (`DEFAULT_TREES_RADIUS_KM = 6000`, `isValidCoordinate`, `computeGeoBoundingBox`, `buildGeoWhereFilter`, `filterAndSortTreesByDistance`, `pickNearestTreeWithinDistance`, `computePotProgressPercent`, `summarizeUserRewards`, `formatPiExplorerTxLink`).
  - `lib/queries/trees.ts` — `queryTrees`, `queryNearbyTree`, `queryTreeById`, `queryTreesAwaitingVerification` (reusing `EDITABLE_TREE_STATUSES` from `@/lib/trees/rules`), `queryTreeForReport` (with `return await` inside `try/catch`), `queryTreeCode`.
  - `lib/queries/bounties.ts` — shared `BOUNTY_CARD_SELECT`, `queryBountyHuntById`, `queryActiveContest`, `queryActiveBountyContests`, `queryOpenBountyContests`, `queryBountiesByCreator`.
  - `lib/queries/profile.ts` — `queryUserProfile`, `queryUserRewardsSummary` (using `Promise.all` of O(1) `findFirst` existence checks with strict `updatedAt > lastExchange`), `queryReferrer`, `queryReferralLeaderboard`.
  - `lib/queries/stats.ts` — shared `PUBLIC_OPEN_POT_WHERE` and `PUBLIC_POT_SELECT`, `queryPublicOpenPots`, `querySiteStats` (consistent `{ users, trees, treeVerifications, totalBalance, pots }` shape on both success and error fallback).
  - `lib/queries/rewards.ts` — `queryExchangeDetails` (filtering `payment.findFirst` by `type: "POINTS_EXCHANGE"` and `orderBy: { createdAt: "desc" }`, formatting `piTransactionLink` via `formatPiExplorerTxLink`), `queryParticipantRewardDetail`, `queryCompletedTreeRecommendation` (explicit 22-field select excluding `userId`, `error`, `requestId`, `latitude`, `longitude`; returns `null` if missing or `status !== "COMPLETED"`).
  - `lib/queries/reports.ts` — `queryReportDetails` and `queryUserForAdmin` (both with `return await` inside `try/catch`).
  - `lib/queries/index.ts` — sole barrel importing `@/lib/prisma` and `@/env.mjs`, exporting bound functions (`getTrees`, `findNearbyTree`, `getTree`, `getTreesAwaitingVerification`, `getTreeForReport`, `getTreeCode`, `getBountyHuntById`, `getActiveContest`, `getActiveBountyContests`, `getOpenBountyContests`, `getBountiesByCreator`, `getUserProfile`, `getUserRewardsSummary`, `getReferrer`, `getReferralLeaderboard`, `getPublicOpenPots`, `getSiteStats`, `getExchangeDetails`, `getParticipantRewardDetail`, `getCompletedTreeRecommendation`, `getReportDetails`, `getUserForAdmin`) and `export type * from "./types"`.
- **Geo filtering invariants:**
  - Accept coordinate `0` (use finite range checks, never truthiness).
  - Bounding box uses Earth radius `6371` km, safety pad `1.005` + `1e-6` deg, and returns `minLng: null, maxLng: null` whenever the box touches `±90°`, `cosMaxLat <= 1e-6`, `lngDelta >= 180`, or crosses the antimeridian `±180°`, so callers always fall back to exact Haversine filtering without false negatives.
- **UI/caller cleanups:**
  - Inline the static intro announcement arrays directly inside `components/marketing/home/sliding-banner.tsx` (Server Component reading `env.NEXT_PUBLIC_PINET_URL.includes("testnet")`) so `stats.ts` stays purely DB-focused.
  - Delete dead `getPointCoefficient` and `getAnnouncement`.
  - Use non-mutating `[...pots].sort(...)` in `transparency-section.tsx`.
  - Guard `pots.tsx` progress bars via `computePotProgressPercent(pot.balance, totalBalance)`.
  - Rewire `lib/validations/tree.ts` and `lib/validations/local-bounty/service.ts` to `import type` from `@/lib/queries/types`.
- **Superseded files deleted (10):**
  - `lib/services/bounty-hunt.ts`, `lib/services/exchange.ts`, `lib/services/profile.ts`, `lib/services/referrer.ts`, `lib/services/stats.ts`
  - `lib/tree/services.ts`
  - `app/app/(geo-needed)/trees/services.ts`, `app/app/admin/users/[id]/service.ts`, `app/app/reports/[id]/service.ts`, `app/app/tree/[treeId]/report/service.ts`

## Non-Goals

- No Prisma schema migrations (`prisma/schema.prisma` untouched).
- No dependency changes (`package.json` / `pnpm-lock.yaml` untouched).
- No `.env*` edits.
- No mutation action/worker refactors.
- Branch 2 (`chore/codebase-cleanup-and-file-splits`) handles oversized file splits, cross-module helper extraction, dead non-query files, and test deduplication separately.
