# Phase 5 Implementation Plan: Release 3 Commercial Flywheel (`Pi.Ads`, Adopt-a-Tree/Hex, Sponsor Groves)

> **For agentic workers:** Use `subagent-driven-development` / delegated OpenCode Go builders (`opencode-go/deepseek-v4.1-flash`, `variant: "high"`; `"max"` only for subtle bugs) task-by-task with TDD and atomic commits.

**Goal:** Ship MitiMara's Release 3 commercial flywheel with three real Pi utility streams: feature-flagged, server-verified `Pi.Ads` rewarded operational credits; multi-adopter `Adopt-a-Tree` (10% open pots / 90% planter survival bonus) and `Adopt-a-Hex` (Res-8 neighborhood guardianship, 100% open pots); and persistent multi-campaign `Grove` entities with sponsor dashboard, privacy-safe GeoJSON audit pack, and embeddable Botanical Monograph widget.

**Architecture:** All new business constants live env-free in `config/rules.ts`. `Pi.Ads` is strictly gated behind `PI_ADS_ENABLED` / `NEXT_PUBLIC_PI_ADS_ENABLED` (default `"false"`) and verifies `GET /v2/ads_network/status/{adId}` with `mediator_ack_status === "granted"` inside an idempotent `AdRewardLedger` flow. `ADOPT_TREE`, `ADOPT_HEX`, and `ADOPTION_BONUS` extend the existing `PaymentSettlement` + `creditOpenPots` + A2U payout worker pipeline without touching `LocalBounty` tranche sweeps. `Grove` is a first-class persistent entity linking multiple `LocalBounty` rounds (preserved across Auto-Replant Rollover) and strictly respecting `tryGetPublicLocation()` Res-9 coordinate privacy. Zero new npm dependencies.

**Tech Stack:** Next.js App Router, Prisma/PostgreSQL, Tailwind CSS (Botanical Monograph HSL tokens), MapLibre GL / react-map-gl, `h3-js`, Inngest, Zod, Vitest, Satori OG, Pi SDK v2.

**Spec:** [2026-12-31-mitimara-killer-app-roadmap.md](../specs/2026-12-31-mitimara-killer-app-roadmap.md) & `.scratch/killer-app-roadmap/phases/05-release-3-commercial-flywheel.md`

---

## Global Constraints

- Base branch: `develop` (`41cc342`). Active branch: `feat/phase-5-release-3-flywheel`. Never commit directly to `main` or push without asking.
- Zero new dependencies: do NOT modify `package.json` or `pnpm-lock.yaml`.
- Never read, modify, or commit `.env*` files (`.env.example` only). Never connect Neon MCP to production.
- Never alter Pi SDK `sandbox` detection (`NODE_ENV !== "production"` in `components/providers/pi-provider.tsx`, `lib/pi/sdk-store.ts`, `components/providers/session-provider.tsx`).
- Multi-adopter co-sponsorship (founder-approved): multiple Users may co-adopt the same Tree and the same Res-8 Neighborhood Hex (`paymentId @unique`). Badge the earliest active Tree adopter as **First Guardian**; strictly forbid self-adoption (`adopterUserId !== tree.planterId`).
- Privacy hard rule: public `/groves/[slug]`, `/embed/groves/[slug]`, JSON-LD, and `GET /api/groves/[slug]/audit-pack` MUST route every Tree's coordinates through `tryGetPublicLocation()` (`lib/geo/h3.ts:296`). `Grove.isPublicExactPin` NEVER overrides `!Tree.isPublicExactPin`.
- Obey `DESIGN.md`: Botanical Monograph semantic HSL tokens only; flat 1px hairlines; zero hardcoded hexes outside the 4 exemptions (`config/map.ts`, `lib/trees/map-utils.ts`, `components/trees/trees-map-layers.ts`, `components/trees/living-grid-layers.ts`, `app/api/og/*`, `app/global-error.tsx`, `app/layout.tsx`); zero `dark:` overrides, drop shadows, backdrop-blur glassmorphism, eyebrows above headings, or Unicode emoji UI icons; `text-xs` (12px) floor; `tabular-nums`.
- Keep mobile bottom dock (`MOBILE_DOCK_ITEMS` in `lib/app/nav.ts`) strictly 5 tabs. Put `Groves` in `SIDEBAR_ACTIVITY_ITEMS` only.
- Keep `config/rules.ts`, `config/site.ts`, `config/map.ts`, and `inngest/client.ts` strictly env-free (`config/__tests__/env-isolation.test.ts`).
- Preserve `components/ui/__tests__/overlay-overflow.test.ts` and `components/content/__tests__/readability.test.ts`.
- Actual bounty routes live under `app/app/(geo-needed)/local-bounty/**` (not `app/app/bounties/**`).
- Exact AI rec field on `User` is `freeAiRecsRemaining` (not `freeAiRecommendations`).
- `Notification.dedupeKey` is globally `@unique` — namespace every new notification dedupeKey by adoption/tree/stage.
- No carbon-credit issuance claims and no legal land/tree ownership claims on any UI, doc, or widget.
- Pricing, splits & caps (frozen in `config/rules.ts`):
  - `adRewardConfig`: `pointsPerRewardedAd = 2` (respects `operationalPointsConfig.softCap = 500`), `freeAiRecsPerRewardedAd = 1`, `maxRewardedAdsPerUtcDay = 3`, `epochSharesGranted = 0`, `policingPointsGranted = 0`.
  - `adoptionConfig`: `treeMinPi = 1`, `treeMaxPi = 5`, `treePresetPi = [1, 2, 5]`, `treePotFraction = 0.1`, `treeEscrowFraction = 0.9` (split 50/50 across remaining unverified `SURVIVAL_90D` & `SURVIVAL_365D`, 100% of 90% to `SURVIVAL_365D` if 90d verified, 100% to open Revenue Pots if `MATURED`); `hexMinPi = 5`, `hexMaxPi = 20`, `hexPresetPi = [5, 10, 20]`, `hexPotFraction = 1.0`; `maxDedicationLength = 160`.
  - `groveConfig`: `minCreatorTrustScore = 40`, `creationFeePi = 0`, `minPlantingTarget = 1`, `maxPlantingTarget = 100000`, `maxH3Cells = MAX_BOUNTY_H3_CELLS`, `slugMinLength = 3`, `slugMaxLength = 64`, reserved slugs `["create", "new", "edit", "admin", "api", "embed", "app"]`.

## Review Focus

1. **Client ad-spoof & replay defense:** Missing/malformed `adId`, flag OFF, `mediator_ack_status: "failed" | "revoked" | null`, mismatched `identifier`, non-200 HTTP, replay of an already-granted `adId`, or 4th attempt in the same UTC day must grant `0` credits.
2. **Non-dilutive rewarded credits:** Rewarded ads must never create `EpochShare` rows, never increment `policingPoints`, must respect `User.points` soft-cap (`500`), and never alter `TrustTier` or `RESTRICTED` daily plant caps.
3. **Adoption payment idempotency & stroop exactness:** Replaying approve/complete callbacks for the same `paymentId` creates exactly one active `TreeAdoption` / `HexAdoption` and credits pots once; self-adoption (`adopterUserId === tree.planterId`) is rejected; `ADOPT_TREE` on `MATURED` tree routes 100% to open pots; failed/archived adopted tree sweeps `LOCKED` `AdoptionSurvivalReward` rows to the Planter / Verifier Rewards Pot.
4. **Grove persistence across campaigns & rollovers:** Closing or sweeping Bounty #1 inside a Grove preserves the Grove page and historical Trees, propagates `groveId` onto Auto-Replant Rollover child bounties and newly planted Trees, and allows attaching Bounty #2 cleanly.
5. **Audit pack, embed & JSON-LD privacy:** Public GeoJSON export (`GET /api/groves/[slug]/audit-pack`), `/groves/[slug]`, `/embed/groves/[slug]`, and `buildGroveJsonLd` must never leak exact `(lat, lng)` of `!Tree.isPublicExactPin` Trees even when `Grove.isPublicExactPin === true`.

---

## Tasks

### Task 1: Schema Migration, Rules Config, Feature Flags & Glossary
- [ ] Create `prisma/schema/commercial.prisma` (`AdRewardType`, `AdoptionStatus`, `AdoptionRewardStatus`, `AdRewardLedger`, `Grove`, `TreeAdoption`, `AdoptionSurvivalReward`, `HexAdoption`).
- [ ] Extend `prisma/schema/{payments,notifications,geo,tree,bounty,user}.prisma` with `ADOPT_TREE`/`ADOPT_HEX`/`ADOPTION_BONUS`, `ADOPTED_TREE_SURVIVAL`/`ADOPTION_BONUS_AVAILABLE`/`HEX_ADOPTION_CONFIRMED`, `H3CellStats.hexAdoptions`, nullable `Tree.groveId`/`LocalBounty.groveId`, and `User` back-relations.
- [ ] Generate & apply additive migration (`pnpm exec prisma migrate dev --name phase_5_release_3_commercial_flywheel`, or `migrate diff` fallback if local shadow DB unavailable) + `prisma validate` + `prisma generate`.
- [ ] Add frozen `adRewardConfig`, `adoptionConfig`, `groveConfig` to `config/rules.ts`.
- [ ] Add `PI_ADS_ENABLED` & `NEXT_PUBLIC_PI_ADS_ENABLED` (`z.enum(["true", "false"]).default("false")`) to `env.mjs` and `.env.example`.
- [ ] Update `GLOSSARY.md` with canonical definitions for **Grove**, **Tree Adoption**, **Hex Adoption**, and **Rewarded Ad Credit**.
- [ ] TDD tests: `config/__tests__/phase-5-rules.test.ts` + extend `config/__tests__/env-isolation.test.ts`.
- [ ] Commit atomically (`feat(phase-5): add commercial flywheel schema, rules, flags, and glossary`) + cross-review (`muse-ember-1.1`, `medium`).

### Task 2: Pi Ad Network (`Pi.Ads`) Rewarded Credits (Feature-Flagged, Server-Verified)
- [ ] Extend `types/pi.d.ts` with `nativeFeaturesList`, `PiAdType`, `IsAdReadyResponse`, `RequestAdResponse`, `ShowAdResponse`, `PiAdsSDK`, `Ads?`.
- [ ] Create `lib/ads/{types,validation,pi-ads-http,core,store,index}.ts`.
- [ ] Create `app/api/ads/rewarded/verify/route.ts` and `hooks/use-pi-rewarded-ad.ts`.
- [ ] Create `components/ads/rewarded-ad-card.tsx` (returns `null` when flag OFF) and integrate in `components/trees/request-tree-recommendation.tsx` shortfall panel + `app/app/_components/workspace-home.tsx`.
- [ ] TDD tests: `lib/ads/__tests__/{core,pi-ads-http,store}.test.ts`, `hooks/__tests__/use-pi-rewarded-ad.test.ts`.
- [ ] Commit atomically (`feat(phase-5): add feature-flagged Pi.Ads rewarded credits with server verification`) + cross-review (`muse-ember-1.1`, `medium`).

### Task 3: `Adopt-a-Tree` & `Adopt-a-Hex` Settlement, Survival Bonus Unlocks & Payout Claims
- [ ] Create `lib/adoptions/{types,rules,store,index}.ts`.
- [ ] Wire `ADOPT_TREE`, `ADOPT_HEX`, `ADOPTION_BONUS` across `lib/payments/{types,rules,core,adapters,workers,testing,index}` (including `RECONCILABLE_TYPES`, `afterCompletion`, `creditOpenPots`, A2U payout worker, and fake harness).
- [ ] Wire `lib/trees/core/milestones.ts` (+ adapter/store) for `SURVIVAL_90D`/`SURVIVAL_365D` bonus unlocks (`LOCKED → CLAIMABLE`) + failed/archived tree sweeps (`LOCKED → SWEPT_TO_POTS` crediting Planter / Verifier Rewards Pot).
- [ ] Add `ADOPTED_TREE_SURVIVAL`, `ADOPTION_BONUS_AVAILABLE`, `HEX_ADOPTION_CONFIRMED` builders in `lib/notifications/triggers.ts` with globally unique dedupeKeys.
- [ ] Update `lib/geo/stats.ts` to aggregate `ACTIVE` `HexAdoption` rows into `H3CellStats.hexAdoptions`.
- [ ] Create `app/api/adoptions/{tree,hex}/route.ts` and `app/api/payments/adoption-bonus/[rewardId]/claim/route.ts`; surface planter bonuses & claims on `/app/rewards`.
- [ ] TDD tests: `lib/adoptions/__tests__/rules.test.ts`, `lib/payments/__tests__/adoption-settlement.test.ts`, `lib/trees/__tests__/adoption-milestone-hooks.test.ts`.
- [ ] Commit atomically (`feat(phase-5): add Adopt-a-Tree, Adopt-a-Hex settlement, and survival bonus claims`) + cross-review (`muse-ember-1.1`, `medium`).

### Task 4: Living Tree Page (`/trees/[treeId]`) & Living Grid Res-8 `Adopt-a-Hex` UI
- [ ] Create `lib/queries/adoptions.ts` (public read queries; no Pi UIDs, no private raw coords).
- [ ] Create `components/adoptions/{adopt-tree-sheet,adopt-hex-sheet,tree-guardians-panel}.tsx` using `Sheet` + `PaymentButton`/`usePiPayment` + `LoginModal`.
- [ ] Wire Living Tree timelapse + guardians + `AdoptTreeSheet` into `app/(marketing)/trees/[treeId]/page.tsx`.
- [ ] Wire Res-8 `hexAdoptions` count + Hex Guardians + `AdoptHexSheet` into `app/api/trees/grid/route.ts` and `components/trees/living-grid-cell-sheet.tsx`.
- [ ] Add clean adoption proof card support in `lib/share/proof-card.ts` / `app/api/og/proof/route.tsx` (or `app/api/og/route.tsx`) honoring Res-9 privacy, plus clean discovery entry from `/donate`.
- [ ] TDD tests: `lib/queries/__tests__/adoptions.test.ts`, `components/adoptions/__tests__/adoption-ui-guards.test.ts`.
- [ ] Commit atomically (`feat(phase-5): add Living Tree Page adoption UX and Living Grid Res-8 Adopt-a-Hex`).

### Task 5: Persistent `Grove` Entity, Sponsor Dashboard, Privacy-Safe Audit Pack & Embed Widget
- [ ] Create `lib/groves/{types,validation,audit-pack,store,index}.ts` and `lib/queries/groves.ts`.
- [ ] Update `actions/local-bounty/create-bounty.ts` & `app/app/(geo-needed)/local-bounty/create/**` to accept optional owned `groveId`.
- [ ] Update `lib/trees/adapters/lifecycle-store.ts` to auto-inherit `groveId = localBounty.groveId`.
- [ ] Update `lib/payments/adapters/prisma-tranche-sweep.ts` to preserve `groveId: parentBounty.groveId` on Auto-Replant Rollover child bounties.
- [ ] Update `lib/app/nav.ts` (sidebar `Activity` group only — keep 5-tab mobile dock), marketing footer/discovery links, and `next.config.ts` route-scoped headers for `/embed/groves/:slug`.
- [ ] Create `actions/grove/{create-grove,update-grove}.ts`, `app/api/groves/[slug]/audit-pack/route.ts`, `app/(marketing)/groves/{page,[slug]/page}.tsx`, `app/app/groves/{page,create/page,[slug]/page}.tsx`, and `app/embed/{layout,groves/[slug]/page}.tsx`.
- [ ] TDD tests: `lib/groves/__tests__/{validation,audit-pack,persistence}.test.ts`.
- [ ] Commit atomically (`feat(phase-5): add persistent Groves, sponsor dashboard, privacy-safe audit pack, and embed widget`) + cross-review (`muse-ember-1.1`, `medium`).

### Task 6: Truthful Docs, SEO, Marketing Context & Mara AI Sync
- [ ] Create `content/docs/groves-and-adoption.mdx`.
- [ ] Update `content/roadmap.mdx`, `content/docs/pi-signin-and-payments.mdx`, `content/docs/points-and-rewards.mdx`, `.agents/product-marketing.md` (`v4 → v5`, date `2027-01-02`).
- [ ] Update `lib/seo/llms-txt.ts`, `lib/seo/json-ld.ts` (`buildGroveJsonLd`), `app/sitemap.ts` (capped `getPublicGroveSitemapItems(200)`), and `lib/ai/knowledge.ts` (`buildLiveRulesFactSheet()`).
- [ ] TDD tests: `lib/seo/__tests__/groves-seo.test.ts`, `lib/ai/__tests__/knowledge-phase5.test.ts`.
- [ ] Commit atomically (`docs(phase-5): sync roadmap, docs, marketing context, SEO, and Mara knowledge`).

## Mandatory Review & Verification Gate
- [ ] UI / visual review: `opencode-go/muse-ember-1.1` (`variant: "high"`).
- [ ] Whole-branch code review: `opencode-go/subq-savant-1.5` (`variant: "high"`).
- [ ] **Final high-stakes merge review (mandatory):** Antigravity `gemini-helium` (`thought_level: "high"`).
- [ ] Fix any findings via `opencode-go/deepseek-v4.1-flash` (`high`/`max`) and confirm resolution.
- [ ] Fresh runs: `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` · `pnpm build`.
- [ ] Confirm clean `git status --short` and `git log develop..HEAD --oneline`.
