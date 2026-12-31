# MitiMara — Pi Ecosystem Killer App Master Roadmap & Architecture Spec

**Status:** Approved planning baseline (ready for sequential multi-thread execution)
**Date:** 2026-12-31
**Baseline commit:** `f2d287c` (`develop` and `main` currently aligned at `f2d287c`)
**Mainnet Pi App ID:** `mitimara-ffd30d131901ced0` (`mitimara1739.pinet.com`)
**Companion execution packets:** `.scratch/killer-app-roadmap/README.md` and `.scratch/killer-app-roadmap/phases/01-*.md` … `06-*.md`

---

## 1. Executive Summary & Vision

MitiMara is live on Pi Mainnet with Release 1 (three-stage verification) and Release 2 (28-day Reward Epochs and survival-staged Local Bounties) already built in code. Six external AI audits (`critique 1`–`5`, `critique 7`) plus two read-only OpenCode Go codebase audits and a `pi-developers` MCP check show the same strategic reality:

- **What works today:** Strong economic bones (70/5/5/20 Revenue Pot splits, 28-day Reward Epochs, non-dilutive 1 Pi Supporter perk, legacy Points Exchange sunset to `410`), unified Botanical Monograph UI shell, working A2U payout engine, and plain-English Layer 1 messaging separated from technical `/docs/*` specs.
- **What blocks killer-app scale:**
  1. **Trust & discoverability leaks:** Unprotected testnet/staging indexing, hardcoded `ACTIVE_COUNTRIES = 29`, mismatched metric labels/denominators across `/`, `/trees`, `/donate`, and `/revenue-pots`, crawler-hidden homepage tabs/FAQ answers, broken `"EU laws"` jurisdiction text, stale v1 `README.md`, and zero automated reindexing.
  2. **Second-order dMRV & economy exploits:** Fail-open AI pre-screen, null-pHash bypass, zero minimum tree spacing, discarded GPS telemetry, verifier effort-to-reward inversion (`LOCAL_VERIFY = 8` vs. `JURY_VERIFY = 3`), no `createBounty` trust gate or `QUICK_PLANTING` cap, empty `SURVIVAL_ESCROW` tranches sweeping to the global pot, and hardcoded deploy-time epoch ceilings.
  3. **Exact public coordinates everywhere:** Raw 6dp `(latitude, longitude)` serialized to `/trees`, tree detail pages, meta descriptions, OG cards, and JSON-LD.
  4. **Activation & retention chasm:** ~5.2K Users vs. ~26–33 Trees (~0.5% activation). Non-planters and apartment Pioneers land on identical zero-value tiles in `/app`, and notifications are Telegram-only with zero in-app inbox for survival windows or 90-day claim expiries.
  5. **Spatial & commercial ceiling:** Bounties and discovery rely on simple circle radii and bounding-box JS scans. No H3 hexagonal grid, no persistent `Grove` entity, no `Adopt-a-Tree` / `Adopt-a-Hex`, and no `Pi.Ads` rewarded inflow engine.

**Target Vision — "The Living Environmental Network on Pi Mainnet":**
Transform MitiMara from a pin-and-radius tree ledger into a privacy-safe, H3-indexed global reforestation network where **every Pi Pioneer** has a Day-1 action — plant a Tree, complete a nearby Verification Mission, watch a rewarded ad that funds the open pots, or adopt a Tree / neighborhood hex — backed by hardened dMRV, auditable survival-staged Pi escrow, and persistent Sponsor Groves.

---

## 2. Locked Founder Decisions & Guardrails

Every phase thread must honor these locked decisions without reopening them:

1. **Pi sandbox is NOT a bug:** Do **NOT** change the existing `NODE_ENV !== "production"` Pi SDK sandbox logic in `components/providers/pi-provider.tsx:18,27,44`, `lib/pi/sdk-store.ts:109-110`, or `components/providers/session-provider.tsx:259,372`. Staging/testnet protection is strictly scoped to SEO (`robots.ts`, `shared-metadata.ts`, `next.config.ts` `X-Robots-Tag`) and a Botanical Monograph visual staging banner driven by an explicit staging env/host signal.
2. **Execution pace:** Clean sequential Phases **1 → 6** at normal pace. No hackathon rush shortcuts; no `critique 6`. Each phase runs in its own fresh thread.
3. **Public Coordinate Privacy Default = YES:** Public `/trees`, `/trees/[treeId]`, GeoJSON (`lib/trees/map-utils.ts`), meta descriptions, OG images (`app/api/og/route.tsx`), and JSON-LD (`lib/seo/json-ld.ts`) default to an **H3 Res-9 hex (~200 m privacy shield)** centroid/polygon, with an opt-in exact-pin flag for public parks/groves. Exact `(latitude, longitude)` remains private in DB strictly for authorized local verifiers and Admins.
4. **Legal Jurisdiction (`content/legal/terms.mdx:99`):** Remove the broken `"EU laws ... courts in that location"` statement and replace it with a clean **Good-Faith Informal Resolution & Applicable Law** clause (informal resolution first via MitiMara support / in-app Dispute Panel, preserving mandatory consumer rights under applicable law, with no dangling placeholder jurisdiction). Also replace legacy `"Pi Browser Wallet"` phrasing in `content/legal/privacy.mdx:13` and `content/legal/terms.mdx:21`.
5. **Planter-Fair Verifier Share Rebalancing (Phase 2):**
   - Keep Planter `WORK` weights at **`PLANTING: 30`, `SURVIVAL_90D: 35`, `SURVIVAL_365D: 35`** (`100` total — preserving the 30/35/35 mental model, ~3× any single local verifier, and ~60% of each round).
   - Raise `LOCAL_VERIFY` to **`10`** (`PLANTING`) and **`12`** (`SURVIVAL_90D` / `SURVIVAL_365D` physical checks).
   - Lower `JURY_VERIFY` from `3` → **`1`** (positioning Steward Jury as prestige + Trust Score / `GUARDIAN` `0.4x` stake maintenance so one physical walk beats 10–12 couch taps without diluting planters).
   - Tighten local verifier radius from `150 m` → **`50 m` standard (adaptive up to `100 m` only when device reports `gpsAccuracyMeters > 25 m`)** + Day-0 vs. Verifier AI visual continuity check. Keep honest rural planter weights at `100%` when a wide-angle landmark photo and GPS telemetry pass cleanly.
   - Default empty `SURVIVAL_ESCROW` tranches to **Auto-Replant Rollover** inside the sponsor's Local Bounty, with an opt-in checkbox for global pot sweep.
6. **Mainnet Pi Approval Gates:** Treat `outgoing_wallet_id`, `Pi.Ads`, and Pi App Notification Center as explicit approval-gated integrations (see Section 4). Never assume monetization or Pi Notification delivery before Portal approval.
7. **Glossary, Design & Copy Rules:** Use canonical `GLOSSARY.md` terms (`User`, `Tree`, `Tree Milestone`, `Tree Verification`, `Tree Report`, `Local Bounty`, `Revenue Pot`, `Reward Epoch`, `Epoch Share`, `Steward Jury`, `Ecosystem Points`, `Policing Points`, `Mara Assistant`). Follow `DESIGN.md` Botanical Monograph rules (semantic HSL tokens only, flat `1px` hairlines, no drop shadows, no backdrop-blur glassmorphism, no eyebrows above headings, no hardcoded hexes outside the 4 exemptions, no Unicode emoji as UI icons, `text-xs` 12px floor, `tabular-nums` for numbers). Keep Layer 1 plain English separate from `/docs/*` technical rules per `.agents/product-marketing.md`.
8. **Quota & Model Split (`docs/AI_SETUP_AND_WORKFLOW.md`):** Preserve Antigravity quota strictly for planning/orchestration, architecture decisions, and high-stakes merges (`gemini-helium`, `thought_level: "high"` for Pi money/settlement, Pi UIDs, auth/security, Prisma migrations). Delegate exploration (`opencode-go/muse-ember-1.1`, `medium`), implementation (`opencode-go/deepseek-v4.1-flash`, `high` or `max`), per-task cross-review (`muse-ember-1.1`, `medium`), whole-branch cross-family review (`opencode-go/subq-savant-1.5`, `high`), and visual UI review (`muse-ember-1.1`, `high`) to **OpenCode Go** via `delegate_task`. Never route code to `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`. Never connect `neon` MCP to production without explicit founder approval. Never read or edit `.env*` files.

---

## 3. Codebase Audit Fact-Check Summary (`f2d287c`)

### Already Fixed / Not Broken (Do Not Re-Do)

| Area | Verified Repo Evidence |
| --- | --- |
| **`main` vs. `develop` parity** | `git rev-list --left-right --count main...develop` = `0 0` (both at `f2d287c`). If `www.mitimara.com` ever serves an older build, check Vercel production branch deployment config rather than git history. |
| **Unified Botanical Monograph shell** | Marketing routes use `app/(marketing)/layout.tsx:16` → `MarketingLayout`; MDX routes (`blog`, `docs`, `legal`, `about`, `roadmap`) share it via `app/(content)/layout.tsx:17-19`. |
| **Legal brand name & privacy clauses** | `{siteName}` resolves via MDX scope (`components/content/mdx.tsx:14-15,147`). GPS, EXIF, AI, and deletion clauses exist (`content/legal/privacy.mdx:15-19,25,35-36,44-46,52`). Body effective dates are `2026-12-28` (`privacy.mdx:60`, `terms.mdx:103`). |
| **Stale v1 copy removed from live pages** | Zero matches in `content/**` or `app/**` for stale testnet roadmap banner, stake-Pi-to-police, `1 Pi ≈ 9 trees`, security-audit claims, on-chain split claims, `"forum discussions"`, or `"Pi Tokens Distributed"`. Planter refill is consistent at `+5` (`how-it-works.tsx:48`, `terms.mdx:49`). |
| **`llms.txt` & `sitemap.ts`** | `app/llms.txt/route.ts:5-35` serves `llms.txt` with `s-maxage=3600` (`lib/seo/llms-txt.ts`), listed in `app/sitemap.ts:66`. Sitemap revalidates hourly and includes up to 200 public trees (`app/sitemap.ts:12,41-45`). |
| **Single-bounty overlap safety** | `Tree.localBountyId` is a single nullable FK selected by the User at planting (`prisma/schema/tree.prisma:20`, `lib/trees/adapters/lifecycle-store.ts:83-86,158`). One Tree cannot double-dip two overlapping Local Bounties. |
| **A2U payout engine code-completeness** | `claimEpochPayout` (`lib/epochs/core.ts:381-444`), bounty claims (`lib/payments/core/payouts.ts:39-180`), and payout worker (`lib/payments/workers/payout.ts:271-376`) already drain incomplete payments, dedupe by `(type, purpose)`, persist `txid` pre-completion, and reconcile submit failures. Legacy Points Exchange returns `410` (`lib/payments/core/payouts.ts:182-216`). |
| **Supporter subscription non-dilutive + cap/report safe** | `+100` operational points, `+30d` `supporterUntil`, `+3` free AI recs, `0` Epoch Shares (`lib/payments/testing/stores-u2a.ts:35-50`, `config/rules.ts:16-20,160-161`). Daily plant caps stay tier-derived (`lifecycle-store.ts:68-74`); Tree Reports require `policingPoints >= 1` (`lib/trees/rules/lifecycle.ts:233`). |
| **Pi Sign-In OAuth & share helper** | External OAuth flow exists (`components/providers/session-provider.tsx:290-311`, `types/pi.d.ts:17`). `Pi.openShareDialog` already wired with fallbacks in `share-tree-button.tsx:29-31`, `user-referrals.tsx:57,110,116`, and `general-tab.tsx:104-106`. |
| **Referral Leaderboard & AI Tree Recs** | Both exist: `app/app/referrals/_components/referral-leaderboard.tsx:19-29` (`lib/queries/profile.ts:173`) and `user.prisma:67-119` (`config/rules.ts:50`). |

### Verified Real Gaps (Driving Phases 1–6)

| Gap | Exact Code Evidence | Target Phase |
| --- | --- | --- |
| No staging `noindex`, `X-Robots-Tag`, or banner | `app/robots.ts:7-13`, `app/shared-metadata.ts:11-18`, `next.config.ts:23-35`, `app/(marketing)/layout.tsx:10-16` | Phase 1 |
| Hardcoded `ACTIVE_COUNTRIES = 29`; no `countryCode` on `Tree` or `User` | `config/site.ts:3`, `config/__tests__/env-isolation.test.ts:360`, `prisma/schema/tree.prisma:6-7`, `prisma/schema/user.prisma:1-52`, `content/about.mdx:17` | Phase 1 |
| Metric labels disagree with query denominators | `lib/queries/stats.ts:77-88` (all unarchived trees + all users) vs. `lib/queries/trees/shared.ts:160-168` (`LISTED`/`VERIFYING`/authentic `ESTABLISHED`/`MATURED`) vs. `components/marketing/home/stats.tsx:72-83`, `impact-stats.tsx:13-25`, `pots.tsx:40-48,106-116` | Phase 1 |
| Homepage tabs & FAQ answers absent from initial SSR HTML | `components/marketing/home/how-it-works.tsx:76,111-172` (only active tab mounts), `components/marketing/home/faqs.tsx:127-155` (closed accordion unmounted), `app/(marketing)/page.tsx:40-42` | Phase 1 |
| Zero automated reindexing hooks + stale legal frontmatter dates | No IndexNow/GSC Sitemaps hook; `content/legal/privacy.mdx:3` & `terms.mdx:3` still `publishedAt: "2025-01-14"` feeding `app/sitemap.ts:27-28` | Phase 1 |
| Jurisdiction bug, `"Pi Browser Wallet"` phrasing, v1 `README.md`, dead `treesPlantedPerPi: 9`, missing `/guides` route | `content/legal/terms.mdx:99`, `privacy.mdx:13`, `terms.mdx:21`, `README.md:17-33`, `config/rules.ts:19` | Phase 1 |
| AI pre-screen fails open; no retry queue; null-pHash bypass; `STRIPPED` EXIF pass-through | `lib/ai/rules/shared.ts:197-210`, `lib/ai/vision-screener.ts:199-205,252-254`, `lib/trees/workers.ts:438-457`, `lib/media/rules/capture/freshness.ts:123-124,176-209` | Phase 2 |
| Verifier effort-to-reward inversion (`8` vs `3`); no rural wide-angle rule | `config/rules.ts:141-145`, `lib/trees/rules/milestones.ts:284-297,397-408`, `lib/ai/rules/shared.ts:184-187,201-208` | Phase 2 |
| No tree-spacing geofence; GPS `accuracy`/`altitude`/`speed` discarded; no impossible-travel/IP checks | `lib/trees/adapters/lifecycle-store.ts:40-179`, `components/app/camera-capture-button.tsx:59-64`, `hooks/use-walking-location.ts:48-61` | Phase 2 |
| No collusion-ring graph detection beyond pairwise `3/30d` | `lib/trees/rules/milestones.ts:106-155`, `config/rules.ts:93` | Phase 2 |
| No Trust Tier gate on `createBounty` or active cap on `QUICK_PLANTING` | `actions/local-bounty/create-bounty.ts:47-60` | Phase 2 |
| Empty `SURVIVAL_ESCROW` tranches sweep to global pot | `lib/payments/adapters/prisma-tranche-sweep.ts:345-355`, `inngest/functions/bounties/sweep-empty-tranches.ts:10-16` | Phase 2 |
| Epoch ceilings & thresholds hardcoded in TS, not DB snapshots | `config/rules.ts:124-151`, `prisma/schema/epochs.prisma:3-20` | Phase 2 |
| Exact raw coordinates publicly exposed on `/trees`, detail, meta, OG, JSON-LD | `lib/queries/trees/map.ts:27-30,142-145`, `lib/trees/map-utils.ts:175-178`, `app/(marketing)/trees/[treeId]/page.tsx:100,268-270,316`, `app/api/og/route.tsx:111-120`, `lib/seo/json-ld.ts:161-162` | Phase 3 |
| No `h3-js`, PostGIS, `pgvector`, or H3 cell columns/aggregates | `package.json:16-81`, `prisma/schema/schema.prisma:1-3`, `lib/queries/trees/map.ts:119-168` | Phase 3 |
| Cold `/app` dashboard (no 3-path onboarding, Starter Checklist, or Missions) | `app/app/page.tsx:4-10`, `components/app/profile-stats.tsx:120-161`, `components/app/quick-links.tsx:28-126` | Phase 4 |
| Notifications are Telegram-only (no `Notification` DB model / inbox) | `lib/trees/workers.ts:99,140,164,194,238,324,390`, `inngest/functions/notifications/telegram-message.ts:9,27` | Phase 4 |
| No `Pi.Ads`, `Adopt-a-Tree`, `Sponsor Groves`, or embeddable widget | `types/pi.d.ts:94-106`, docs-only stubs at `content/roadmap.mdx:45-49` | Phase 5 |
| No dynamic density scaling, survival-weighted Res-6 leaderboards, or satellite MRV join layer | None exist today | Phase 6 |

---

## 4. Live Pi Platform & Operational Gates (`pi-developers` MCP)

Verified directly against mainnet app **`mitimara-ffd30d131901ced0`** (`mitimara1739.pinet.com`):

| Surface / Gate | Live Verified State | Required Action & Constraint |
| --- | --- | --- |
| **Listing eligibility** | `listing_eligible: true`, `frontend_url` validated, privacy/terms URLs & logo set, `incoming_multisig_wallet_id` present | Keep public HTTPS legal URLs synchronized and accurate. |
| **App Outgoing Wallet (A2U)** | **`outgoing_wallet_id: null`** *(critical operational finding)* | Apply/complete Outgoing Wallet setup in Pi Developer Portal → App Wallets and confirm approval before live Mainnet A2U payouts can execute (code is already complete). |
| **Pi Ad Network (`Pi.Ads`)** | Not in `types/pi.d.ts:94-106`; Portal application required for monetization | Displaying ads is open to all apps, but **only Core Team–approved apps receive `adId` and monetization**. Gate with `Pi.nativeFeaturesList().includes("ad_network")`, require authenticated user, and verify server-side via `GET https://api.minepi.com/v2/ads_network/status/{adId}` (`Authorization: Key <Server API Key>`) checking `mediator_ack_status === "granted"` before awarding operational points (0 Epoch Shares). Confirm Portal application/payout terms before promising ad revenue. |
| **Pi App Notification Center** | Official channel: `POST /v2/in_app_notifications/notify` (NOT OS push, FCM, or APNs) | Requires Mainnet approval + `in_app_notifications` auth scope granted via `Pi.authenticate`. Limits: **max 256 notifications/request**, **max 48 notifications/user/24h**, required `subroute` starting with `/`. Note: Platform API doc lists base `api.minepi.com/v2` — verify exact path against a testnet call so we never stack `/v2/v2`. Treat OS Web Push as unverified inside Pi Browser WebView (iOS disables third-party cookies/tokens in iframe contexts). |
| **Pi Sign-In (OAuth)** | Implicit flow only (`accounts.pinet.com`, `scopes: username, wallet_address`; no `payments` scope) | Already integrated; verify via `GET /v2/me` and keep external-browser payment actions directed to Pi Browser. |
| **Trademark (`@MitimaraPi`)** | Not documented in `pi-developers` MCP | Confirm handle compliance directly with Pi Core Team via Developer chat / Ecosystem Discord. |
| **WebView camera / geolocation** | Not documented in `pi-developers` MCP (`request_permission`, `inline_media` exist in `nativeFeaturesList()`) | Test `getUserMedia` and `navigator.geolocation` on real Android & iOS Pi Browser devices before replacing `<input capture="environment">`. |

---

## 5. Approaches Considered & Key Design Decisions

### 5.1 Geospatial Architecture: Hybrid H3 + Exact Distance / Boundary Authority (Chosen)
- **Option A — Pure PostGIS immediately:** Strong exact geometry, but adds extension migration risk on Neon and still lacks discrete hex aggregation/UX tiles for the Living Grid.
- **Option B — Pure H3 (replace haversine & boundaries with cell equality):** Fails at hex edges (two users 15 m apart in adjacent cells get rejected; trees outside a circular bounty get admitted if sharing a cell).
- **Option C — Hybrid H3 Index + Exact Authority (Chosen):** Add `h3-js` v4 and B-tree indexed `h3Res6`–`h3Res10` columns on `Tree` (fast `IN (...)` candidate discovery, bounty indexing, Res-9 privacy, Living Grid aggregation). Keep exact `(latitude, longitude)` + `greatCircleDistance()` for the physical verification gate and original bounty boundary checks as the authoritative source of truth. Defer PostGIS + `pgvector` until Phase 6.

### 5.2 dMRV Hardening: Calibrated Security Over Harsh Rural Penalties (Chosen)
- External Critique 7 proposed a `25–30 m` hard verifier radius and cutting rural planter shares to `60%`. Both hurt honest farmers under canopy or on budget Android GPS.
- **Chosen:** Tighten to **`50 m` standard (adaptive up to `100 m` only when `gpsAccuracyMeters > 25 m`)**, pair with **Day-0 vs. Verifier AI visual continuity**, fail-closed AI retry queue + secondary vision model, null-pHash rejection, `2.5–3 m` minimum tree spacing, and persisted GPS telemetry (`accuracy`, `altitude`, `speed`) + impossible-travel/mock-GPS flags. Keep honest rural planter weights at `100%` when a wide-angle landmark photo + clean telemetry pass. Roll out `getUserMedia` 2-frame burst only behind a feature flag after real Pi Browser Android/iOS WebView testing.

### 5.3 Planter-Fair Economy Tuning (Chosen)
- External Critique 7 exposed the real verifier inversion (`LOCAL_VERIFY = 8` vs. `JURY_VERIFY = 3` — 3 couch taps = 9 shares > 1 walk = 8 shares).
- **Chosen:** Keep Planter `WORK` weights intact at **`30 / 35 / 35`** (preserving ~3× per-participant reward vs. a local verifier and ~60% share of each round). Raise `LOCAL_VERIFY` to **`10`** (`PLANTING`) and **`12`** (`SURVIVAL_90D` / `SURVIVAL_365D`), and lower `JURY_VERIFY` from `3` → **`1`** (Jury = prestige + Trust Score / `GUARDIAN` `0.4x` stake maintenance). Default empty `SURVIVAL_ESCROW` tranches to **Auto-Replant Rollover** inside the sponsor's Local Bounty (opt-in global sweep checkbox).

### 5.4 Automated SEO / AEO Reindexing (Chosen)
- Google deprecated sitemap ping URLs and restricts the Google Indexing API strictly to `JobPosting` / `BroadcastEvent`.
- **Chosen (sanctioned, white-hat):**
  - **Bing / ChatGPT Search / Copilot / Perplexity / Yandex:** Automate **IndexNow** via a host key file (`public/<key>.txt` or dynamic route from `INDEXNOW_API_KEY`) + a GitHub Action on production deploys diffing changed routes (`content/docs/**`, `content/blog/**`, `content/legal/**`, marketing routes, `/llms.txt`) and posting only changed URLs, plus an optional daily Inngest batch for newly `ESTABLISHED` trees.
  - **Google Search & AI Overviews/Gemini:** Accurate `updatedAt` frontmatter driving `sitemap.ts` `<lastmod>` (only bumped on substantive content edits), optional GitHub Action calling the **Google Search Console Sitemaps API** (`PUT`) via service account, SSR-visible `HowItWorks` & `FAQs` content, and open `robots.ts` for discovery crawlers on `www` (`Googlebot`, `Bingbot`, `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`) while blocking staging/testnet completely.

### 5.5 Dual-Layer Notifications (Chosen)
- Because Pi App Notification Center requires Mainnet approval + user `in_app_notifications` scope and offers no OS push:
  - **Layer 1 (Phase 4, zero Pi approval needed):** DB-backed `Notification` model + in-app inbox in `/app` covering survival window openings, payout claim reminders, verification verdicts, dispute outcomes, and nearby missions.
  - **Layer 2 (Phase 4 adapter behind feature flag):** Official `POST /v2/in_app_notifications/notify` adapter activated once approved on Mainnet, respecting `48/user/24h` and `256/request` limits, with existing Telegram Inngest alerts as community/fallback broadcast.

### 5.6 Pi Ads Anti-Spoof Flow (Chosen — Phase 5)
- Rewarded ads are strictly opt-in, grant **operational credits only (`0` Epoch Shares)**, and credit **only** after server-side `GET /v2/ads_network/status/{adId}` returns `mediator_ack_status === "granted"` with an idempotent DB record keyed on `adId`. Feature-flagged until Core Team approves MitiMara in Portal → Dev Ad Network.

---

## 6. Ten Non-Negotiable H3 Safeguards

1. **H3 never replaces exact distance validation.** The physical verification gate (`50 m` standard / `100 m` adaptive) stays an exact server-side `greatCircleDistance()` check.
2. **H3 never replaces original bounty boundaries.** Cell coverage (`h3Coverage`) is a candidate index; exact radius or GeoJSON point-in-polygon remains authoritative.
3. **H3 does not silently alter reward economics.** Pool splits (`70/5/5/20`), 28-day epochs, milestone weights (`30/35/35`), payout ceilings, and escrow rules change only through explicit, documented Phase 2 / Phase 6 specs.
4. **H3 does not determine Trust Scores.** Geographic activity density informs analytics and discovery, never automatic Trust Score boosts.
5. **Historical records stay compatible.** V1/legacy trees are backfilled with H3 indexes without mutating historical verification statuses or outcomes.
6. **Public geographic data stays privacy-aware.** Exact `(lat, lng)` stays private; public surfaces expose Res-9 hex centroid/polygon unless explicitly opted in for a public park/grove.
7. **Geographic aggregates remain auditable.** `H3CellStats` counters must derive deterministically and reconcile against underlying `Tree` and `TreeMilestone` records.
8. **Overlapping Local Bounties stay explicit.** Users explicitly choose one Local Bounty per Tree at planting; no accidental multi-bounty qualification or silent auto-assignment.
9. **The grid never implies ecological certainty.** A sparse cell means low platform activity, not deforestation; a dense cell means recorded participation, not independently certified ecological health.
10. **Library gotchas enforced by tests:** Always use `gridDisk()` (never `gridRing()`, which throws on H3's 12 pentagons). Always compute density using `cellArea(cell, "km2")` (hex area varies up to ~2× globally). Keep raw `(lat, lng)` authoritative for re-indexing.

---

## 7. Six-Phase Execution Roadmap

```mermaid
flowchart LR
  P1["Phase 1: Trust, Staging, Metrics & SEO/AEO"] --> P2["Phase 2: dMRV & Economy Hardening"]
  P2 --> P3["Phase 3: H3 Spatial Engine, Privacy & Bounties"]
  P3 --> P4["Phase 4: Living Grid, Onboarding & Retention"]
  P4 --> P5["Phase 5: Release 3 Commercial Flywheel"]
  P5 --> P6["Phase 6: Geo Intelligence, Scaling & Satellite MRV"]
```

| Phase | Core Deliverable | Key Ask-First Gates | Skills | Primary Builder / Final Review |
| --- | --- | --- | --- | --- |
| **Phase 1** | Staging `noindex`/banner (sandbox untouched), `Tree.countryCode` + dynamic countries count, unified metric vocabulary, legal/README/`guides` cleanup, SSR-visible Home tabs/FAQs, automated IndexNow + GSC sitemap hook | Prisma migration (`Tree.countryCode`), optional offline country-lookup dep | `seo-audit`, `ai-seo`, `cro`, `impeccable` | `deepseek-v4.1-flash` (`high`) / `muse-ember-1.1` + `subq-savant-1.5` (`high`) |
| **Phase 2** | Fail-closed AI retry queue + fallback, null-pHash rejection, `2.5–3 m` spacing check, `50 m` adaptive verifier gate + Day-0 continuity, GPS telemetry + spoof flags, planter-fair weights (`30/35/35`, local `10`/`12`, jury `1`), rural wide-angle photo, collusion-ring job, `createBounty` trust gate + `QUICK_PLANTING` cap, Auto-Replant Rollover default, per-epoch DB rate snapshots | Prisma schema (`RewardEpoch` rates, GPS telemetry, rollover), rule & `/docs/*` sync | `domain-modeling`, `test-driven-development` | `deepseek-v4.1-flash` (`max`) / `subq-savant-1.5` (`high`) + **Antigravity `gemini-helium` (`high`)** |
| **Phase 3** | `h3-js` v4 + indexed `h3Res6..10` on `Tree` (backfill), Res-9 public privacy shield (opt-in exact pin), `gridDisk(res7, 1)` discovery + `greatCircleDistance` + skip/unreachable UX, H3-indexed Local Bounties + polygon/hex territory selector + exact boundary check, `H3CellStats` aggregates | `h3-js` dep, Prisma migration (`h3Res*`, `H3CellStats`, bounty geometry, privacy flag) | `codebase-design`, `domain-modeling`, `impeccable` | `deepseek-v4.1-flash` (`high`) / `subq-savant-1.5` (`high`) + **Antigravity `gemini-helium` (`high`)** |
| **Phase 4** | Zoom-adaptive H3 Living Grid on `/trees` + filters + lazy map bundle, `/app` 3-path onboarding + endowed-progress Starter Checklist + H3 Verification Missions, DB-backed `Notification` inbox + feature-flagged Pi Notification Center adapter, 1-tap Botanical Proof Cards (`Pi.openShareDialog`) | Prisma migration (`Notification`), Pi Notification Center Mainnet approval (adapter only) | `impeccable`, `onboarding`, `cro`, `referrals`, `next-bundle-optimizer` | `deepseek-v4.1-flash` (`high`) / `muse-ember-1.1` (`high` visual) + `subq-savant-1.5` (`high`) + **Antigravity** for auth scope/migration |
| **Phase 5** | Feature-flagged `Pi.Ads` rewarded videos (server-verified `adId`, operational credits only), `Adopt-a-Tree` & `Adopt-a-Hex` micro-sponsorships + Living Tree Pages, first-class persistent `Grove` entity + sponsor dashboard + GeoJSON/photo audit pack + embeddable Verified Impact Widget | Prisma migrations (`Grove`, `Adoption`, `AdReward`), Pi Ad Network Mainnet approval | `domain-modeling`, `impeccable`, `cro`, `product-marketing` | `deepseek-v4.1-flash` (`high`) / `muse-ember-1.1` (`high`) + `subq-savant-1.5` (`high`) + **Antigravity `gemini-helium` (`high`)** |
| **Phase 6** | Helium-style Res-9/10 density multipliers, survival-weighted Res-6 City/Chapter/Country leaderboards, verifier-desert & sponsor territory recommendations, opt-in geo notifications, PostGIS + `pgvector` embedding dedup, Res-9/11/12 satellite (MODIS/Landsat/Sentinel-2) NDVI cross-checks | Neon `postgis` & `pgvector` extensions, external raster/embedding providers | `research`, `codebase-design`, `domain-modeling` | `deepseek-v4.1-flash` (`high`) / `subq-savant-1.5` (`high`) + **Antigravity `gemini-helium` (`high`)** |

---

## 8. Non-Goals & Anti-Goals

- **No changes to Pi SDK `sandbox` detection** (`NODE_ENV !== "production"` stays untouched).
- **No carbon-credit issuance promises** until third-party certification exists; Phase 6 satellite alignment is strictly decision-support and MRV readiness.
- **No tokenizing Ecosystem Points** or re-opening the sunset `Points Exchange` (`410`).
- **No speculative income promises**, fabricated metrics, dead "Coming Soon" buttons, or dark-pattern engagement loops.
- **No production Neon MCP reads/writes or `.env*` inspection** without explicit founder authorization.
- **No premature `getUserMedia` swap** before real Android & iOS Pi Browser WebView verification passes.
- **No cross-phase scope creep** inside a single implementation thread — stick strictly to the active phase packet.
