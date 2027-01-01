# Phase 3: H3 Spatial Engine, Location Privacy & H3 Bounties Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install `h3-js` v4 as MitiMara's global geospatial indexing layer, shield private-yard coordinates behind H3 Res-9 publicly by default, accelerate nearby verifier discovery via `gridDisk(res7, 1)` while preserving exact `greatCircleDistance()`, upgrade Local Bounties to H3-indexed territories with authoritative exact boundary validation and rollover geometry preservation, and maintain auditable `H3CellStats` aggregates.

**Architecture:** Hybrid H3 Index + Exact Authority — pure env-free `lib/geo/` modules (`h3.ts`, `boundary.ts`, `stats.ts`) wrap `h3-js` v4 and exact ray-casting/circle checks; B-tree/GIN indexed Prisma columns accelerate discovery and bounty candidate filtering while exact distances and original boundaries remain authoritative; deterministic recomputation keeps `H3CellStats` reconciled against raw DB rows.

**Tech Stack:** TypeScript, Next.js 16 (App Router), Prisma 7 / PostgreSQL, `h3-js` v4, Inngest v4, MapLibre GL / `react-map-gl`, Vitest.

**Spec:**
- `docs/superpowers/specs/2026-12-31-mitimara-killer-app-roadmap.md`
- `.scratch/killer-app-roadmap/phases/03-h3-spatial-privacy-bounties.md`

## Global Constraints

- Follow ALL 10 Non-Negotiable H3 Safeguards from the master spec:
  1. H3 never replaces exact `greatCircleDistance()` physical verification (`50 m` standard / `100 m` adaptive).
  2. H3 never replaces original bounty boundaries (circle radius or GeoJSON point-in-polygon stays authoritative).
  3. H3 does not silently alter reward economics (`70/5/5/20`, 28-day epochs, `30/35/35`).
  4. H3 does not determine Trust Scores.
  5. Historical/v1 trees are backfilled without mutating statuses or outcomes.
  6. Public geographic data defaults to Res-9 privacy shield (`isPublicExactPin = false`).
  7. `H3CellStats` derives deterministically and reconciles against raw DB records.
  8. Overlapping Local Bounties require explicit single-FK user selection (`Tree.localBountyId`).
  9. The grid never implies ecological certainty.
  10. Always use `gridDisk()` (never `gridRing()`); always compute density via `cellArea(cell, "km2")`; keep raw `(latitude, longitude)` authoritative for re-indexing.
- NEVER read, inspect, modify, or commit `.env*` files. NEVER connect Neon MCP to prod.
- NEVER run `prisma migrate reset` or destructive DB commands.
- NEVER alter Pi SDK `sandbox` (`NODE_ENV !== "production"`) logic.
- Design tokens: follow `DESIGN.md` Botanical Monograph rules (semantic HSL tokens, flat `1px` hairlines, no shadows/blur, no eyebrows, `text-xs` floor, `tabular-nums`, `>= 44px` interactive targets).
- `lib/geo/**` must remain pure and env-free (verified by `config/__tests__/env-isolation.test.ts`).

## Review Focus

1. **Hex edge verification:** Tree `10 m` inside Res-7 hex A and verifier `15 m` away across the edge inside hex B must be discovered via `gridDisk(res7, 1)` AND pass exact `greatCircleDistance <= 50 m` (Task 3).
2. **Pentagon safety:** `getDiscoveryCells` around H3 pentagon coordinates (`getPentagons(7)`) must succeed cleanly using `gridDisk()` without throwing (Task 1).
3. **Zero private coordinate leak:** For `!isPublicExactPin` Trees, raw 6dp `latitude`/`longitude` must never appear in `queryTrees`, `queryTreeById`, `queryRecentVerifiedTrees`, `queryTreeForReport`, `treesToGeoJson`, `buildTreeDetailJsonLd`, meta descriptions, OG URLs/text, or unauthenticated RSC props — and public distance filtering must not trilaterate private yards (Task 2).
4. **Bounty edge exclusion:** A Tree sitting inside a bounty's `h3Coverage` edge hex outside the authoritative circle/polygon must be rejected at planting time AND excluded from `queryEligibleBountiesAtLocation` (Task 1 + Task 4).
5. **High-latitude density math:** `getCellDensityPerKm2` must return distinct results for equator vs. high-latitude cells via `cellArea(cell, "km2")` (Task 1).

## Approved Ask-First Gates

1. `pnpm add h3-js` (v4.x) — approved.
2. Prisma schema changes + migration applied to local/dev DB now (including GIN index on `LocalBounty.h3Coverage`) — approved.
3. `scripts/backfill-h3-indexes.ts` and `scripts/reconcile-h3-stats.ts` (dry-run default) executed `--dry-run` / `--apply` against local/dev DB only — approved.

---

### Task 1: Pure H3 Core Engine (`lib/geo/`), Prisma Schema Migration & Backfill Script

**Files:**
- Create: `lib/geo/h3.ts`, `lib/geo/boundary.ts`, `lib/geo/__tests__/h3.test.ts`, `lib/geo/__tests__/boundary.test.ts`
- Modify: `config/__tests__/env-isolation.test.ts`
- Create: `prisma/schema/geo.prisma`
- Modify: `prisma/schema/tree.prisma`, `prisma/schema/bounty.prisma`, `prisma/schema/user.prisma`
- Create: `prisma/migrations/<timestamp>_phase_3_h3_spatial_privacy_bounties/migration.sql`
- Create: `scripts/backfill-h3-indexes.ts`, `scripts/__tests__/backfill-h3-indexes.test.ts`

**Interfaces:**
- Produces:
  - `lib/geo/h3.ts`: `RES_REGION=6`, `RES_DISCOVERY=7`, `RES_ZONE=8`, `RES_PRIVACY=9`, `RES_DENSITY=10`, `H3_STATS_RESOLUTIONS`, `MAX_BOUNTY_H3_CELLS=500`, `indexTreeLocation(lat, lng)`, `getDiscoveryCells(lat, lng)`, `getDistanceMeters(a, b)`, `formatH3ZoneCode(h3Res9)`, `getCellBoundaryRingGeoJson(h3Index)`, `getPublicLocation(tree)`, `polygonToCoverageCells(geoJson, resolution?)`, `circleToCoverageCells(lat, lng, radiusKm)`, `cellsToGeoJsonBoundary(cells)`, `computeGeoJsonBoundsSummary(geoJson)`, `getCellDensityPerKm2(count, cell)`.
  - `lib/geo/boundary.ts`: `BountyBoundaryGeoJson`, `bountyBoundaryGeoJsonSchema`, `isPointInGeoJsonBoundary(lat, lng, boundary)`, `isPointWithinBountyBoundary(params)`.

- [ ] Write failing tests for `h3.ts` (pentagon safety, equator vs high-latitude `cellArea`, `[lng,lat]` ring orientation, polygon coverage + 1-ring expansion, adaptive large-radius circle fallback, public Res-9 shield) and `boundary.ts` (ray-casting with holes, on-edge tolerance, bounty edge-hex exclusion).
- [ ] Verify tests fail (RED).
- [ ] Implement `lib/geo/h3.ts` and `lib/geo/boundary.ts` and add `"geo"` to `config/__tests__/env-isolation.test.ts`.
- [ ] Verify tests pass (GREEN).
- [ ] Update `prisma/schema/{tree,bounty,user}.prisma` and create `prisma/schema/geo.prisma`.
- [ ] Run `prisma migrate dev --name phase_3_h3_spatial_privacy_bounties --create-only`, append GIN index `CREATE INDEX "LocalBounty_h3Coverage_idx" ON "LocalBounty" USING GIN ("h3Coverage");`, apply migration to local/dev DB, run `prisma generate`.
- [ ] Write tests + implement `scripts/backfill-h3-indexes.ts` (`--dry-run` default, `--apply` to write, idempotent, preserves historical statuses).
- [ ] Run `--dry-run`, `--apply`, and `--dry-run` against local/dev DB confirming 0 pending.
- [ ] Cross-review (`opencode-go/muse-ember-1.1`, `medium`) and commit.

### Task 2: Public Location Privacy Shield (Default = H3 Res-9)

**Files:**
- Modify: `lib/validations/tree.ts`, `actions/tree/create-tree.ts`, `lib/trees/types/ports.ts`, `lib/trees/core/lifecycle.ts`, `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/testing/**`
- Create: `actions/tree/update-tree-location-privacy.ts`, `app/api/trees/[treeId]/exact-location/route.ts`
- Modify: `lib/queries/types.ts`, `lib/queries/trees/map.ts`, `lib/queries/trees/detail.ts`, `lib/queries/index.ts`
- Modify: `lib/trees/map-utils.ts`, `lib/seo/json-ld.ts`, `app/api/og/route.tsx`
- Modify: `components/map/tree-map.tsx`, `components/trees/trees-map.tsx`, `components/trees/tree-popup.tsx`
- Modify: `app/(marketing)/trees/[treeId]/page.tsx`, `app/(marketing)/trees/_components/public-trees-ledger-card.tsx`, `components/marketing/home/recent-verified-trees.tsx`
- Modify: `app/app/tree/[treeId]/page.tsx`, create `app/app/tree/[treeId]/_component/tree-location-card.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx`
- Modify: `content/legal/privacy.mdx`, `GLOSSARY.md`
- Tests: `lib/queries/__tests__/location-privacy.test.ts`, `lib/seo/__tests__/json-ld.test.ts` (or extend), `lib/trees/__tests__/map-utils.test.ts`, `actions/tree/__tests__/location-privacy.test.ts`

- [ ] Write failing privacy tests (Review Focus #3: zero raw coord leaks across queries/GeoJSON/JSON-LD/meta/OG, anti-trilateration distance calculation, `exact-location` authz, `updateTreeLocationPrivacy` authz).
- [ ] Implement planting `isPublicExactPin` + `h3Res6..10` persistence, `updateTreeLocationPrivacy`, `GET /api/trees/[treeId]/exact-location`, query/map/JSON-LD/OG/UI masking, planting opt-in checkbox, owner/Admin `TreeLocationCard`, `privacy.mdx`, and `GLOSSARY.md`.
- [ ] Verify tests pass (GREEN), cross-review (`muse-ember-1.1`, `medium`), and commit.

### Task 3: H3-Accelerated Verifier Discovery, Skip/Unreachable & Rural Density Signal

**Files:**
- Modify: `lib/queries/trees/map.ts`, `lib/trees/adapters/milestone-store/local-verification.ts`, `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/testing/**`
- Create: `actions/tree/skip-nearby-tree.ts`, modify `lib/validations/tree.ts`
- Modify: `app/app/(geo-needed)/verify-tree/_components/tree-modal-container.tsx`
- Tests: `lib/queries/__tests__/h3-discovery.test.ts`, `actions/tree/__tests__/skip-nearby-tree.test.ts`, `lib/trees/__tests__/sparse-area-h3.test.ts`

- [ ] Write failing tests (Review Focus #1: hex edge discovery + exact `<= 50 m`, skip exclusion + idempotency + unchanged Trust Score, sparse-area `gridDisk(res7, 1)` check).
- [ ] Implement H3 prefilter + null fallback in `queryNearbyTree`, `skipNearbyTree` action & UI button, and `verifierH3Res7` persistence + sparse-area lookup.
- [ ] Verify tests pass (GREEN), cross-review (`muse-ember-1.1`, `medium`), and commit.

### Task 4: H3-Indexed Local Bounties, Rollover Geometry, Overlap Picker & Territory Selector UI

**Files:**
- Modify: `lib/validations/local-bounty/create.ts`, `actions/local-bounty/create-bounty.ts`, `actions/local-bounty/update-bounty.ts`
- Modify: `lib/trees/adapters/lifecycle-store.ts`, `lib/trees/testing/**`
- Modify: `lib/payments/adapters/prisma-tranche-sweep.ts`
- Modify: `lib/queries/bounties.ts`, `lib/queries/types.ts`, `lib/queries/index.ts`
- Create: `app/api/local-bounties/eligible/route.ts`, `hooks/queries/use-eligible-bounties.ts`, `components/map/bounty-territory-selector.tsx`
- Modify: `components/map/map-with-radius.tsx`, `components/map/dynamic-maps.tsx`
- Modify: `app/app/(geo-needed)/local-bounty/create/_components/{bounty-form-context,form-a,form-b}.tsx`
- Modify: `app/app/(geo-needed)/local-bounty/[bountyId]/{page.tsx,hunt/page.tsx}`
- Modify: `app/app/(geo-needed)/plant-tree/_components/{plant-tree-form,tree-location-container}.tsx`
- Modify: `GLOSSARY.md`
- Tests: `actions/local-bounty/__tests__/h3-bounty-territory.test.ts`, `lib/queries/__tests__/eligible-bounties.test.ts`, `lib/payments/__tests__/bounty-finality-and-sweep.test.ts`, `lib/trees/__tests__/bounty-boundary-eligibility.test.ts`

- [ ] Write failing tests (Review Focus #4 edge exclusion, overlap enumeration + creator exclusion + single-FK pick, rollover geometry preservation).
- [ ] Implement H3 coverage + polygon/hex boundary creation/update, authoritative `isPointWithinBountyBoundary` planting gate, rollover child geometry copy, `GET /api/local-bounties/eligible`, explicit `RadioGroup` overlap picker, and Botanical Monograph `SegmentedControl` + `DynamicBountyTerritorySelector`.
- [ ] Verify tests pass (GREEN), cross-review (`muse-ember-1.1`, `medium`), and commit.

### Task 5: Event-Driven Auditable `H3CellStats` Aggregates & Reconciliation

**Files:**
- Create: `lib/geo/stats.ts`, `lib/geo/__tests__/stats.test.ts`
- Modify: `inngest/client.ts`, `app/api/inngest/route.ts`
- Create: `inngest/functions/geo/refresh-h3-stats.ts`, `inngest/functions/geo/reconcile-bounty-h3-stats.ts`
- Modify: tree & bounty lifecycle handlers/emitters (`tree-planted.ts`, `verification-completed.ts`, `report-resolved.ts`, `archive-outdated-trees.ts`, `lib/trees/core/milestones.ts` / `lib/trees/workers.ts`, `finish-bounty-deposit.ts`, `sweep-empty-tranches.ts`)
- Create: `scripts/reconcile-h3-stats.ts`, `scripts/__tests__/reconcile-h3-stats.test.ts`

- [ ] Write failing tests (idempotency, participant dedup, lifecycle transitions across res 6..9, zero-row deletion, reconciliation diff detection/repair).
- [ ] Implement `lib/geo/stats.ts`, Inngest event + refresh handler + daily bounty cron, wire event emitters, implement `scripts/reconcile-h3-stats.ts`.
- [ ] Run `--dry-run`, `--apply`, and `--dry-run` on local/dev DB confirming 0 diffs.
- [ ] Verify tests pass (GREEN), cross-review (`muse-ember-1.1`, `medium`), and commit.

### Task 6: Reviews, Mandatory Antigravity Merge Review & Final Verification

- [ ] UI / Visual review via `opencode-go/muse-ember-1.1` (`high`) against `DESIGN.md`; fix findings via `deepseek-v4.1-flash` (`high`).
- [ ] Whole-branch code review via `opencode-go/subq-savant-1.5` (`high`); fix findings via `deepseek-v4.1-flash` (`high`).
- [ ] Mandatory high-stakes merge review via `antigravity` `gemini-helium` (`thought_level: "high"`); fix blocking findings and re-verify.
- [ ] Run fresh: `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`, plus `--dry-run` on both scripts against local/dev DB.
- [ ] Report results and ask before merging/pushing to `develop`.
