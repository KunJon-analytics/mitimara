# MitiMara — Pi Next Living Grid Front Door, Workspace Overhaul, SEO/AEO & Stale U2A Payment Reconciliation Design

**Date:** 2027-01-02  
**Status:** Ready for Founder Approval (Builder Check passed)  
**Size:** Project — 5 Workstreams (`WS1`–`WS5`)  
**Target branch (on approval):** `feat/pi-next-living-grid-pass` branched off `develop`  
**Submission target:** Live `https://www.mitimara.com` (`main` branch) — staged rollout: `feat/pi-next-living-grid-pass` → `develop` → `testnet.mitimara.com` QA → explicit founder approval to merge & deploy to `main` before **Tue, Jan 5, 2027, 11:59 PM PST** (verify final eligibility directly in Pi Developer Web Console)

---

## 1. Intent & Why

### Founder's Killer-App Thesis
MitiMara's wedge is **Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network** — using Pi's human-verified base for Sybil resistance, planting as onboarding, and weekly retention via local verification, hex-level care/survival loops, and public Pi pool/escrow transparency.

**Guardrail:** **"Pi KYC proves personhood, not honesty or proximity."** Every physical claim still requires locked GPS coordinates, live photo/video evidence, 50 m standard / 100 m adaptive nearby checks, 2-of-3 local quorum (7-day fallback to 3-of-5 blind Steward Jury), 10% honeypots, collusion checks, and Trust Score stakes.

### Public Framing Split (Founder Decision)
- **Public front door (`/` and core app):** Lead with **Pi's KYC'd-Pioneer, H3-indexed proof & environmental-action network**, anchored concretely in the **live Living Grid & survival-escrowed tree network** (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, planting, nearby 50 m checks, 28-day open pools).
- **Hackathon narrative & `/roadmap` only:** Reserve **weekly care tasks** (dry-season watering/damage checks), **hex leagues**, **followed-hex alerts**, **sponsor analytics**, and **multi-mission expansion beyond trees** (waste, water, cleanup) strictly for the roadmap and hackathon pitch — never claimed as live today.

### Ground-Truth Mainnet Baseline ([docs/DB_STATS.md](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/docs/DB_STATS.md), sampled 2027-01-02 10:44 UTC)
- **Activation cliff, not acquisition cliff:** `5,201` users (`40–60/mo` organic), yet `4,423` (`85.0%`) still hold the untouched default `10` operational points.
- **Live tree density:** `1,132` total trees, of which `1,106` (`97.7%`) are archived; **`26` live milestone trees across `6` countries** (`CN 9, IN 7, NG 4, MA 3, KR 2, HK 1`; `21` `AWAITING_EVIDENCE`, `4` `VERIFIED_AUTHENTIC`, `1` `OPEN_JURY`); **`0` new milestone verifications**.
- **Release 3 unused on Mainnet:** `0` Adopt-a-Tree, `0` Adopt-a-Hex, `0` Groves, `0` activated referrals, `53` ended unfunded `QUICK_PLANTING` Local Bounties (`paymentId = null`).
- **Payments & Payouts:** `17/362` payments completed (`16.1 Pi`; `0` in last 30d); **`342` (`94.5%`) sit in `INITIALIZED`** (`341` older than 30d — wallet-passphrase abandonments reserved at `onReadyForServerApproval`). All 4 Revenue Pots have `walletAddress = null` and Pi Portal reports `outgoing_wallet_id: null`. Epoch #1 (`3.22 Pi` budget, `0` claims yet) closes **2027-01-26**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. Align truth docs, `/roadmap`, `llms.txt`, Mara knowledge, and `.impeccable/design.json` to the new thesis, the *"KYC proves personhood, not honesty or proximity"* guardrail, and live Release 3 facts.
2. Promote the Living Grid, Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, and Mara AI/Recommender onto the public front door and give zero-land Pioneers clear first-30-second actions without hitting a Pi Browser sign-in wall.
3. Make `/app` onboarding and navigation zero-land & sponsor-friendly (rebalanced 5-tab mobile dock, un-orphaned `/app/invite`, adoption/grove-aware onboarding checklist & returning-user state, fixed `AuthGateCard` copy, 3 updated no-nearby empty states, plain-English UI labels).
4. Close every P0/P1/P2 SEO, AEO, JSON-LD, soft-404, RSS, and `mitimara.vercel.app` duplicate-host gap.
5. Ship a safe, fail-closed, bounded Inngest reconciliation cron for stale `INITIALIZED` U2A payments (no Prisma migrations) plus operational checklists for the live 1 Pi smoke test and Portal outgoing-wallet setup.

### Non-Goals
- **Zero Prisma schema or migration changes** (no new tables, columns, enums, or indexes in this pass).
- **Zero dependency changes** (`package.json` and `pnpm-lock.yaml` untouched).
- **Zero URL path renames** (keep `/trees`, `/groves`, `/donate`, `/revenue-pots`, `/blog`, `/docs`, `/roadmap`, `/app/*` intact).
- **Zero unbuilt expansion features** (do not implement weekly care tasks, hex leagues, followed-hex alerts, or waste/water/cleanup missions in code).
- **Zero changes to live verification distances** (keep `50 m` standard / `100 m` adaptive in `config/rules.ts`).
- **Zero changes to payment settlement math, revenue splits (`70/5/5/20`), or A2U payout logic.**

### Anti-Goals
- Never claim certified carbon credits, legal land/tree ownership, active `Pi.Ads` (flag-off pending Pi Core Team Dev Ad Network approval), or roadmap missions as live.
- Never promise "pay-to-verify" or bought Trust Scores.
- Never violate `DESIGN.md` (no eyebrows/kickers above headings, no hardcoded hexes outside the 4 exemptions, no drop shadows/glassmorphism, no emojis as UI icons, `>= 12px` type floor, no dead disabled controls).
- Never blindly cancel a paid on-chain U2A Pi payment without first querying `piPlatform.getPayment(paymentId)`.
- Never route proprietary code to blocked/free/contributor models or touch `.env*` files.

---

## 3. Constraints

- **Rules & Tokens:** `AGENTS.md`, `DESIGN.md` (Botanical Monograph, Light/Dark parity, single semantic HSL token system), `GLOSSARY.md`, `.agents/product-marketing.md`.
- **Env isolation:** All non-test files under `lib/{seo,ai,geo,…}` must keep zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next`, or telegram (`config/__tests__/env-isolation.test.ts:231-395`). `siteConfig` remains frozen without `url`/`ogImage` keys or hardcoded `\d+ countries`.
- **Inngest free-plan efficiency:** `inngest/functions/__tests__/efficiency.test.ts` pins the exact registry in `app/api/inngest/route.ts` (currently 37 functions → 38 with WS5), exact cron strings, bans `cron: "*/5 * * * *"`, restricts `cron: "0 2 * * *"` strictly to `escalate-unverified-milestones.ts`, pins H3 debounce/concurrency, single `deleteMediaFile`, and `PAYOUT_CONCURRENCY = { limit: 1 }`.
- **Existing regression suites that MUST remain green (updated intentionally only where this spec changes behavior):**
  - `components/ui/__tests__/overlay-overflow.test.ts`
  - `components/content/__tests__/readability.test.ts`
  - `config/__tests__/env-isolation.test.ts`
  - `lib/seo/__tests__/llms-txt.test.ts` (locks config-interpolated rules & banned strings)
  - `lib/seo/__tests__/json-ld.test.ts` (locks Home graph types, `offers: { price: "0", priceCurrency: "USD" }`, Article fallback images, tree privacy masking)
  - `lib/seo/__tests__/groves-seo.test.ts` (locks Grove privacy, config-interpolated `llms.txt` strings, and `getPublicGroveSitemapItems(200)` + dedupe)
  - `lib/seo/__tests__/environment.test.ts`
  - `lib/onboarding/__tests__/state.test.ts` & `actions/onboarding/__tests__/update-onboarding.test.ts` (update deliberately for adoption/grove completion + non-destructive skip + Step 4 copy)
  - `lib/queries/__tests__/queries-profile-rewards.test.ts` (preserve existing `queryUserProfile` select projections)
  - `inngest/functions/__tests__/efficiency.test.ts` (update deliberately for 38th function + `"10 */12 * * *"` cron)
- **Live host facts (verified via `curl`):** `mitimara.com` already 308s to `www.mitimara.com`; live `<link rel="canonical">` is `https://www.mitimara.com`; `testnet.mitimara.com/robots.txt` already serves `Disallow: /` + `X-Robots-Tag: noindex, nofollow`; only `mitimara.vercel.app` still returns `200 OK` without redirecting.

---

## 4. Approaches Considered & Decision

| Approach | Scope | Trade-off |
| --- | --- | --- |
| **1. Targeted P0 Pre-Submission Pass** | Positioning/docs/roadmap + zero-land fork + adoption-aware onboarding + empty states + SEO/JSON-LD + payment tests/checklists (no nav overhaul, no Inngest job) | Fastest safe runway; defers workspace dock rebalance and stale-`INITIALIZED` cleanup past Jan 5. |
| **2. Ultra-Safe Freeze** | Copy, docs, `llms.txt`, `/roadmap`, pure SEO fixes, payment test run | Lowest risk, but leaves the 85% activation cliff and `"Sign in with Pi Browser"` friction live during judging. |
| **3. Full Living Grid Workspace Overhaul + Payment Cleanup Job *(Chosen)*** | Everything in Approach 1 **plus** 5-tab mobile dock/sidebar rebalance, `/donate` reorder, Mara AI & Recommender spotlight band on `/`, and bounded Inngest stale-`INITIALIZED` U2A reconciliation cron | Most complete end-to-end UX and DB hygiene; requires disciplined parallel execution, Light/Dark QA, and mandatory Antigravity high-stakes review on WS5. |

**Decision:** Founder selected **Approach 3** on 2027-01-02.

---

## 5. Detailed Design by Workstream

### WS1 — Positioning, Truth Docs, Roadmap, Mara Knowledge & Impeccable Sidecar
1. **[.agents/product-marketing.md](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/.agents/product-marketing.md) (bump `v6 → v7` + changelog):**
   - Update Product Overview, Differentiation, Brand Values, and Target Audience to reflect the thesis (**Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network**, anchored live in the Living Grid & survival-escrowed tree network), add the guardrail (**"Pi KYC proves personhood, not honesty or proximity"**), add the field-team/club/mobile-local weekly cadence ICP alongside smallholders & diaspora sponsors, and explicitly classify weekly care tasks, hex leagues, followed-hex alerts, sponsor analytics, and waste/water/cleanup missions as **planned/roadmap (not live)**.
2. **[PRODUCT.md](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/PRODUCT.md):**
   - Remove stale hardcoded `29 countries` (`:18`) and `ACTIVE_COUNTRIES = 29` (`:41`) — cite live database country count (`getSiteStats().activeCountries`).
   - Add Release 3 live truth (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, Res-9 GeoJSON audit packs, Verified Impact Widgets, flag-off `Pi.Ads`), updated thesis + guardrail, and explicit non-claims.
3. **[content/roadmap.mdx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/content/roadmap.mdx)** *(serves `/roadmap` via `app/(content)/[slug]/page.tsx:76-99`; also indexed by `lib/ai/knowledge.ts:305-319` and referenced by `lib/seo/llms-txt.ts:129`):*
   - Keep **Releases 1, 2, and 3** clearly marked **Live on Pi Mainnet**.
   - Reorganize future sections to separate:
     - **Next — Living Grid Weekly Loops (Planned, Post-Density):** Weekly care check-ins (dry-season watering/damage checks), hex leagues, followed-hex alerts, sponsor analytics, and non-extractive achievement badges.
     - **Later — Multi-Mission Network (Post-Density Exploration):** Expanding the same physical-verification & survival-escrow protocol beyond trees to waste, water, and local cleanup missions once neighborhood hex density is proven.
   - No fabricated delivery dates, no "Coming Soon" dead buttons.
4. **[lib/seo/llms-txt.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/seo/llms-txt.ts) & [lib/ai/knowledge.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/ai/knowledge.ts):**
   - Sync the updated thesis, *"KYC proves personhood, not honesty or proximity"* guardrail, and live-vs-roadmap boundary (trees live; weekly care/hex leagues/waste-water-cleanup strictly future roadmap). Keep all `llms-txt.test.ts` and `groves-seo.test.ts` config-interpolated invariants and zero-env rules intact.
5. **Impeccable sidecar refresh:** Run `.agents/skills/impeccable/scripts/impeccable.cmd document` (or `impeccable document` workflow) to regenerate `.impeccable/design.json` while preserving `DESIGN.md` verbatim.

### WS2 — Public Front Door, Nav, `/donate`, `/trees`, `/groves` & Mara Spotlight
1. **Marketing Navigation & Footer:**
   - [components/marketing/layout/marketing-nav-links.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/components/marketing/layout/marketing-nav-links.tsx#L8-L15): Keep the exact 6 URLs; rename labels to elevate Release 3 without clutter:
     - `/trees` → **`Living Grid`**
     - `/groves` → **`Groves`**
     - `/revenue-pots` → **`Pi Pools`**
     - `/donate` → **`Adopt & Fund`**
     - `/blog` → **`Guides`**
     - `/docs` → **`Docs`**
   - Mirror updated labels in [components/marketing/layout/marketing-menu.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/components/marketing/layout/marketing-menu.tsx#L23-L43) and [components/marketing/layout/marketing-footer.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/components/marketing/layout/marketing-footer.tsx#L41-L60) (add links to Adopt/Grove guides or `/groves` + `/donate` alongside Plant/Check).
2. **Homepage (`app/(marketing)/page.tsx:31-43` & `components/marketing/home/*`):**
   - **`hero.tsx`:** Lead cleanly with the **Pi's KYC'd-Pioneer Living Grid & survival-escrowed tree network** framing in plain Layer-1 English + a crisp supporting line carrying the guardrail (*"Pi KYC proves a real person — nearby 50 m checks and survival escrow prove the work"*). Replace the sign-in-first primary friction for external browsers with a clear **zero-land fork**: browse the **Living Grid** (`/trees`), **Adopt a Tree / Hex** (`/donate#adopt` or `/trees?view=map&mode=adopt-hex`), and **Open App** (`/app`), keeping secondary links calm and `DESIGN.md`-compliant (no eyebrow/kicker above `<h1>`).
   - **`stats.tsx` & `how-it-works.tsx`:** Promote **Adopt-a-Tree (1–5 Pi, 160-char dedication, First Guardian badge)**, **Adopt-a-Hex (5–20 Pi, Living Grid guardianship)**, and **Persistent Sponsor Groves (Verified Impact Widget + audit pack)** so they sit on equal footing with Planting & Nearby Checking rather than as a footer annex. Link hex-adoption CTAs directly to `/trees?view=map&mode=adopt-hex` and tree-adoption CTAs to `/trees` (with an adopt-focused framing cue) or `#adopt` on `/donate`.
   - **New `components/marketing/home/mara-spotlight.tsx`:** Compact 2-card Botanical Monograph section mounted in `app/(marketing)/page.tsx` between `RecentVerifiedTrees` and `FAQs`:
     - Card 1: **Ask Mara AI** — button dispatches a custom event `mitimara:open-mara`. **`[Design Call]`** Add `components/chat/chat-support-launcher.tsx` (and `components/chat/chat-support.tsx` as needed) to WS2 scope to register `window.addEventListener("mitimara:open-mara", ...)` so the event mounts and opens the existing Mara drawer for **both unauthenticated guests and signed-in users** (ensuring the `/` CTA never no-ops), with a calm `/docs` fallback link for rule auditors.
     - Card 2: **AI Tree Recommender** — concise plain-English explanation + link to `/app/my-recommendations` (uses existing free recs from 1 Pi Supporter or starter operational points — never overclaim).
   - **`faqs.tsx`:** Update `"Do I need land?"` (`:33`) with the apartment-friendly answer (adopt a living tree for 1 Pi, guard a neighborhood grid cell, back a Sponsor Grove, or check nearby trees within 2 km). Set the first `<details>` (`:133`) `open` by default for answer-first extractability. Keep `FAQPage` JSON-LD omitted.
3. **`/donate` ([app/(marketing)/donate/page.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/donate/page.tsx#L52-L70)):**
   - Reorder sections so tangible Release 3 sponsorship leads above generic pools:
     1. `DonateHero` *(updated to mention Adopt-a-Tree, Adopt-a-Hex, Sponsor Groves & open pools)*
     2. `AdoptionDiscovery` *(add `id="adopt"`, moved UP above `DonationOptions`)*
     3. `DonationOptions`
     4. `ImpactStats` (Suspense)
     5. `PointsSystemExplainer`
     6. `TransparencySection`
4. **`/trees` ([public-trees-cta-course.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/trees/_components/public-trees-cta-course.tsx), [public-trees-nearby-banner.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/trees/_components/public-trees-nearby-banner.tsx)):**
   - Update `public-trees-cta-course.tsx` so it highlights **Adopt a Tree (1 Pi)** & **Guard a Hex (Living Grid)** alongside Plant & Check Nearby (not `"Plant where you live"` alone).
   - In `public-trees-nearby-banner.tsx`, offer **Adopt a Tree**, **Claim a Hex** (`/trees?view=map&mode=adopt-hex`), and **Ask Mara** in both empty/no-verifiable states. Fix the dead disabled `"Show All Global Trees"` button (`:80-88`): render it only when `onShowAllTrees` is passed (never render a disabled no-op button).
5. **`/groves` ([app/(marketing)/groves/page.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/groves/page.tsx#L95-L121)):**
   - Surface the **`Trust Score ≥ 40` (or Admin) eligibility requirement** clearly beside the `"Sponsor a Grove"` CTA in the hero/header before cold sponsors click through into auth-gated `/app/groves`.

### WS3 — `/app/*` Workspace, 5-Tab Mobile Dock, Onboarding, Empty States & Plain-English Cleanup
1. **Navigation & Un-orphaning `/app/invite` ([lib/app/nav.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/app/nav.ts), [quick-links.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/app/_components/quick-links.tsx)):**
   - **5-tab Mobile Dock (`lib/app/nav.ts:21-27`):** `Home (/app)`, **`Grid (/app/trees)`**, `Plant (/app/plant-tree)`, `Verify (/app/verify-tree)`, **`Groves (/app/groves)`** (replaces `Bounties` on the dock so zero-land & sponsor users have direct mobile access; `Local Bounties` remains top-level in Sidebar `FIELD` and `QuickLinks`).
   - **Sidebar (`lib/app/nav.ts:29-53`):** Keep `FIELD` (`Home`, `Living Grid`, `Plant Tree`, `Verify Tree`, `Local Bounties`); add **`Invite (/app/invite)`** into `ACTIVITY` right beside `Referrals`.
   - **`QuickLinks` (`quick-links.tsx`):** Surface `Adopt a Tree / Hex` (`/app/trees?view=map&mode=adopt-hex`), `Local Bounties`, `Groves`, `Rewards`, `Tree Recommendations`, `Referrals`, and `Invite` so zero-land actions sit alongside `Plant` and `Verify`.
2. **Auth Gate & First Modal Copy:**
   - [components/app/operate-primitives.tsx:313-318](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/components/app/operate-primitives.tsx#L313-L318): Change `AuthGateCard`'s `buttonText` from `"Sign in with Pi Browser"` → **`"Sign in with Pi"`** (matches the Pi Sign-In OAuth/QR option in external browsers).
   - [app/app/_components/workspace-home.tsx:64-65](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/app/_components/workspace-home.tsx#L64-L65): Update unauthenticated `/app` gate copy to welcome both field teams and zero-land Pioneers (linking cleanly to browse `/trees` and `/groves` pre-auth).
   - [components/auth/login-modal.tsx:91-93](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/components/auth/login-modal.tsx#L91-L93): Replace `"plant geotagged Trees… earn Ecosystem Points"` Layer-2 phrasing with plain Layer-1 copy covering planting, nearby checks, adopting trees/grid cells, and backing groves.
3. **Adoption- & Grove-Aware Profile & Onboarding (Zero Prisma Migrations):**
   - **[lib/queries/profile.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/queries/profile.ts):** Extend `ProfileQueryDb` (`:12-30`) with optional read-only delegates `treeAdoption?.count`, `hexAdoption?.count`, `grove?.count` (mirroring `countOptional` `:68-82`) and compute:
     - `activeTreeAdoptionsCount`: `status: "ACTIVE"`, `adopterUserId: userId` (`prisma/schema/commercial.prisma:60-79`, indexed on `[adopterUserId, status]`)
     - `activeHexAdoptionsCount`: `status: "ACTIVE"`, `adopterUserId: userId` (`prisma/schema/commercial.prisma:102-118`, indexed on `[adopterUserId, status]`)
     - `sponsoredGrovesCount`: `sponsorUserId: userId` (`prisma/schema/commercial.prisma:35-58` — **note model is `Grove`, not `SponsorGrove`!**)
   - **[lib/validations/profile.ts:5-57](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/validations/profile.ts#L5-L57):** Add all 3 scalar counters with `.default(0)` so `safeParse` never fails on older payloads or mocked tests.
   - **[lib/onboarding/state.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/onboarding/state.ts) & [workspace-home.tsx:25-37](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/app/_components/workspace-home.tsx#L25-L37):**
     - Pass the 3 new counts inside `buildOnboardingInput`.
     - Widen `OnboardingActivityInput` / `StarterChecklistInput` with optional defaulted `activeTreeAdoptionsCount`, `activeHexAdoptionsCount`, `sponsoredGrovesCount`.
     - Count any active tree adoption, hex adoption, or sponsored grove as completing **Step 3 (`first_action`)** AND qualifying for **`isReturningActiveUser`**.
     - **`[Design Call]` `SPONSOR` role primary href:** Lock to **`/app/trees?view=map&mode=adopt-hex`** (immediate visual Living Grid adoption surface for 1–5 Pi trees and 5–20 Pi hexes) in `onboarding-role-router.tsx` and `lib/onboarding/state.ts`, with `/app/groves` (also slot 5 on the 5-tab mobile dock) and `/donate` as secondary sponsor options. Derive verifier distance copy from `config/rules.ts` (`maxVerifierDistance`, `verificationRadiusMeters`) instead of hardcoding `"2 km"` / `"50 m"`.
     - **`[Design Call]` Non-destructive `"Skip for now"` & return-visit behavior:** Clicking `"Skip for now"` in `onboarding-role-router.tsx:81` persists a `roleRouterDismissedAt` timestamp inside the existing `User.onboardingState` JSON field (**not** `starterChecklistDismissedAt`; zero schema migration). On subsequent visits, the full role-router card stays hidden (no nagging), the starter checklist remains visible until completed or explicitly dismissed, and a compact inline `"Choose a path"` trigger in the starter checklist header lets skippers reopen the role picker at any time. Update `lib/onboarding/state.ts`, `lib/onboarding/store.ts`, `actions/onboarding/`, `lib/onboarding/__tests__/state.test.ts`, and `actions/onboarding/__tests__/update-onboarding.test.ts` accordingly.
     - **Achievable session-1 Step 4 (`proof_or_claim`):** Clarify copy so sharing any live tree or adoption proof card completes Step 4 immediately without waiting 28 days for an epoch payout.
     - **Step 1 label honesty:** Keep `starter_points` endowed-progress completion while verifying `state.test.ts` stays deliberately aligned (adjust text only if balance is shown; note `state.test.ts:98-117` pins exact string `"10 Starter Ecosystem Points credited"` — **keep exact label if updating it breaks intent, OR update test + doc intentionally**; default builder call: keep the exact Step 1 label to preserve the existing test invariant and founder-approved endowed-progress mechanic, noting `"used for stakes & recommendations"` in description).
4. **All 3 No-Nearby Empty States + Plain-English Cleanup:**
   - [no-nearby-tree.tsx:36-63](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/app/(geo-needed)/verify-tree/_components/no-nearby-tree.tsx#L36-L63), [nearby-missions-card.tsx:151-155](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/app/_components/nearby-missions-card.tsx#L151-L155), and [public-trees-nearby-banner.tsx:55-94](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/trees/_components/public-trees-nearby-banner.tsx#L55-L94): add **Adopt a Tree**, **Claim a Grid Cell** (`/app/trees?view=map&mode=adopt-hex` or `/trees?view=map&mode=adopt-hex`), and **Ask Mara** alongside Plant.
   - Replace exposed H3 jargon labels in `/app` UI:
     - `app/app/tree/[treeId]/_component/tree-location-card.tsx:184` (`"Approximate zone (H3 Res-9)"` → `"Approximate neighborhood zone"`)
     - `app/app/groves/_components/groves-page-content.tsx:210` (plain neighborhood grid cells)
     - `app/app/groves/create/_components/create-grove-wizard.tsx:370` (plain neighborhood grid cells)
     - `app/app/(geo-needed)/local-bounty/create/_components/form-a.tsx:342` (plain neighborhood area)
     - *(Note: `nearby-missions-card.tsx` and `missions-strip.tsx` show `"Survival {n}"` / `"Planting {n}"` badges and zone codes — keep those readable without adding `H3`/`Res-*` jargon.)*
   - Replace `"sapling"` → `"tree"` at `app/app/tree/[treeId]/_component/milestone-timeline.tsx:382,411` and `app/app/tree/[treeId]/_component/add-image-evidence-form.tsx:31`.

### WS4 — SEO, AEO & JSON-LD Code Hardening
1. **[app/sitemap.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/sitemap.ts):**
   - Wrap `getPublicGroveSitemapItems(200)` (`:50-54`) in `try/catch` returning `[]` (preserving exact call signature and dedupe required by `groves-seo.test.ts:247-270`).
   - Remove `/llms.txt` entry (`:76`).
2. **[app/llms.txt/route.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/llms.txt/route.ts#L25):** Wrap `getSiteStats()` in `try/catch`, passing `{ activeCountries: 0 }` on failure (handled cleanly by `lib/seo/llms-txt.ts:42`).
3. **[app/embed/groves/[slug]/page.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/embed/groves/[slug]/page.tsx#L58-L69):** Import `notFound` from `next/navigation` and call `notFound()` when grove is missing (never add `X-Frame-Options`; keep `frame-ancestors *` + `X-Robots-Tag: noindex`).
4. **[lib/seo/json-ld.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/lib/seo/json-ld.ts) & [app/(marketing)/groves/page.tsx](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/groves/page.tsx):**
   - Add `buildGrovesDirectoryJsonLd` (`CollectionPage` + `BreadcrumbList`, mirroring `buildTreesDirectoryJsonLd` `:152-172`) and render `<JsonLd>` on `/groves`.
   - Add `"@id": `${origin}/#organization`` on the Home `Organization` node (`:118-128`) and propagate consistent `@id` + verified `width`/`height` on `ImageObject` publisher logos (`:378-391`, `:448-461` — verify actual pixel dimensions of the referenced logo file on disk before hardcoding!). Update `lib/seo/__tests__/json-ld.test.ts` cleanly for `@id` and `ImageObject` dimensions.
   - Keep `SoftwareApplication.offers = { price: "0", priceCurrency: "USD" }` unchanged (app is free to join with 10 starter points, and `json-ld.test.ts:53-58` asserts exact equality).
5. **[app/shared-metadata.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/shared-metadata.ts#L24-L37) & marketing pages (`page.tsx`, `donate/page.tsx`, `groves/page.tsx`, `trees/page.tsx`, `revenue-pots/page.tsx`):**
   - Add `twitter.site: "@MitimaraPi"`, `twitter.creator: "@MitimaraPi"`, OG image `width`/`height`/`alt` (check actual pixel dimensions of the shared OG image file), and explicit absolute `openGraph.url` on each marketing page.
6. **[app/robots.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/robots.ts#L22):** Trim trailing slash on `env.NEXT_PUBLIC_APP_URL` before appending `/sitemap.xml`.
7. **[app/(marketing)/blog/feed.xml/route.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/app/(marketing)/blog/feed.xml/route.ts#L8-L11):** Use trimmed `env.NEXT_PUBLIC_APP_URL` (falling back to `getSiteUrl()` only if unset — note: keep `env-isolation` happy since this is a route handler) so preview `VERCEL_URL` never leaks into RSS IDs, and remove the stray trailing `"` at `:11`.
8. **[next.config.ts](file:///C:/Users/Adelakun%20john/Desktop/work/pi/greenpi/next.config.ts):** Add a permanent host redirect rule matching `host: "mitimara.vercel.app"` → `https://www.mitimara.com/:path*` (`permanent: true`, HTTP 308). Also list the Vercel Dashboard domain redirect as an operational follow-up. *(Do NOT mark all `*.vercel.app` as staging in `lib/seo/environment.ts` unless verifying preview tests; the redirect in `next.config.ts` prevents `mitimara.vercel.app` from ever serving duplicate 200 content.)*

### WS5 — Stale-`INITIALIZED` U2A Payment Reconciliation Job & Payment Verification *(High-Stakes)*
1. **Scope:** Strictly U2A types via existing `U2A_PAYMENT_TYPES` (`DONATE | SUBSCRIBE | LOCAL_BOUNTY | ADOPT_TREE | ADOPT_HEX` — `lib/payments/types/domain.ts:9-14`). **Never touch A2U payout types** (`EPOCH_PAYOUT`, `CLAIM_REWARD`, `ADOPTION_BONUS`, `POINTS_EXCHANGE`).
2. **Store Port Extension (Zero Prisma Migrations):**
   - Add `StaleInitializedU2APayment` (`{ paymentId: string; type: U2APaymentType; purposeId: string; createdAt: Date }`) and `findStaleInitializedU2A(input: { olderThan: Date; limit: number }): Promise<StaleInitializedU2APayment[]>` to:
     - `lib/payments/types/ports.ts` (`PiPaymentStorePort`)
     - `lib/payments/adapters/prisma-payments.ts` (bounded `findMany({ where: { status: "INITIALIZED", type: { in: [...U2A_PAYMENT_TYPES] }, createdAt: { lte: input.olderThan } }, orderBy: { createdAt: "asc" }, take: input.limit, select: { paymentId: true, type: true, purposeId: true, createdAt: true } })` — existing `Payment` table has ~362 rows, so seq-scan is negligible; composite `[status, createdAt]` index is noted as a future optional optimization).
     - `lib/payments/testing/stores-u2a.ts` (in-memory fake mirror).
3. **Worker (`lib/payments/workers/reconcile-stale-u2a.ts`, exported from `lib/payments/workers/index.ts` and wired in `lib/payments/index.ts`):**
   - Env-free constants:
     - `STALE_U2A_THRESHOLD_HOURS = 24`
     - `PURGE_404_GRACE_HOURS = 72`
     - `STALE_U2A_BATCH_SIZE = 25` (keeps sequential Pi API calls safely within Vercel `maxDuration = 60`!)
   - Per row decision table (strictly fail-closed):
     1. Call `piPlatform.getPayment(row.paymentId)`:
        - **If `transaction !== null` (paid on-chain!):** Call `settlement.recoverIncomplete(row.paymentId)`. If `ok && outcome === "completed"` → `completed++`; if `already_completed` → `alreadyCompleted++`; otherwise `failed++` (never cancel!).
        - **If `transaction === null` (abandoned before signing):** Call `settlement.recoverIncomplete(row.paymentId)` (cancels on Pi if flags aren't already cancelled, then calls `stores.payments.cancelU2A`, which **already transitions linked `PENDING` `TreeAdoption` / `HexAdoption` rows to `CANCELLED`** and safely leaves `LOCAL_BOUNTY` untouched because `LocalBounty.paymentId` is stamped only on completion).
          - **409/404 race fallback:** If `recoverIncomplete` returns failure with `status === 409 || status === 404` during cancel, re-fetch `piPlatform.getPayment(row.paymentId)` **once**; ONLY if `transaction === null && (status.cancelled || status.userCancelled)` call `stores.payments.cancelU2A(row.paymentId)` directly and count `cancelled++`; otherwise leave `INITIALIZED` (`failed++`).
        - **If `getPayment` throws `PaymentPortError("pi_platform", "not_found")` (HTTP 404):** If `row.createdAt.getTime() <= now.getTime() - PURGE_404_GRACE_HOURS * 3_600_000`, call `stores.payments.cancelU2A(row.paymentId)` and count `cancelledNotFound++`; otherwise skip (`deferred++`).
        - **Any other error (`unavailable`, timeout, 5xx, malformed JSON, Horizon error):** Fail closed, leave row `INITIALIZED`, increment `failed++`, and log structured non-PII summary (no UIDs, wallets, or full tokens).
   - **Check `cancelU2A` crash repair:** Note recon found `prisma-payments.ts:755` and `:769` are sequential awaits; re-calling `cancelU2A` repairs any orphan `PENDING` adoption via the `already_cancelled` branch. No change needed to `prisma-payments.ts:752-788` beyond the new `findStaleInitializedU2A` method.
   - Return `{ scanned, completed, alreadyCompleted, cancelled, cancelledNotFound, deferred, failed }`.
4. **Inngest Function (`inngest/functions/payments/reconcile-stale-u2a.ts`):**
   - ID: `payments/reconcile-stale-u2a` · Cron: `"10 */12 * * *"` (2 runs/day, staggered off existing `:00/:05/:15/:20/:30/:40/:45/:50` crons; does not use banned `*/5 * * * *` or exclusive `0 2 * * *`).
   - Single `step.run("reconcile-stale-u2a-payments", () => paymentWorkers.reconcileStaleInitializedU2A())`, `retries: 1`.
   - Register in `app/api/inngest/route.ts` (38th function) and update `inngest/functions/__tests__/efficiency.test.ts` explicitly (`38` functions + `"10 */12 * * *"` cron pin).
   - *Throughput note:* At `25` rows × `2` runs/day = `50` rows/day, the existing `341` >30d `INITIALIZED` rows drain completely within ~7 days with zero Pi Platform API spikes and minimal Inngest free-plan steps.
   - *Optional safety guard:* Respect a pure env-free or existing `piPlatform` error circuit-breaker? Keep it simple: if `getPayment` fails with `unavailable` (`503`) **3 times consecutively in one run**, break early out of the batch loop and return partial counts so a Pi outage never burns the 60s function timeout!
5. **Unit Tests & Operational Checklists:**
   - New test suite `lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts` covering:
     1. Paid-on-chain row auto-recovers via `recoverIncomplete` (`completed` / `alreadyCompleted`).
     2. Abandoned `transaction === null` row cancels on Pi, marks payment `CANCELLED`, and cancels linked `PENDING` `TreeAdoption` / `HexAdoption`.
     3. `LOCAL_BOUNTY` cancels payment row only with zero side effects on bounty.
     4. Mid-flight cancel `409`/`404` re-fetches Pi snapshot once and cancels locally only when confirmed `transaction === null && (cancelled || userCancelled)`.
     5. Pi `404` on row older than 72h cancels locally (`cancelledNotFound`); row younger than 72h defers (`deferred`).
     6. Pi `5xx` / timeout / malformed JSON fails closed and triggers consecutive-failure early break at 3.
     7. A2U types excluded & batch cap (`25`) enforced.
   - Operational pre-submission checklists (documented for founder execution, NOT automated):
     - **Live Pi Browser 1 Pi Smoke Test:** Sign in inside Pi Browser → Adopt a live tree (1 Pi) with dedication → verify `Payment` transitions `INITIALIZED → COMPLETED` → verify `TreeAdoption` is `ACTIVE` + shareable OG proof card renders.
     - **Pi Developer Portal Outgoing Wallet & Pot Wallets (before Epoch #1 closes `2027-01-26`):** Confirm outgoing A2U wallet approval (`outgoing_wallet_id`) + populate `walletAddress` on all 4 Revenue Pots + confirm Pi Next Hackathon eligibility and `mitimara.vercel.app` 308 redirect in Vercel Domains.
     - **Server Horizon Note (verified in recon, no code change required now):** `ALLOWED_HORIZON_ORIGINS` (`lib/payments/rules/u2a.ts:23-26`) includes both mainnet and testnet origins, so production network isolation depends on deployed `PI_PLATFORM_API_URL`, `PI_API_KEY`, `PI_SECRET_KEY`, and `NEXT_PUBLIC_WALLET_ADDRESS` — verify those point to Mainnet in Vercel prod env settings.

---

## 6. What's Left to the Builder

- Exact plain-English micro-copy within `.agents/product-marketing.md` v7 voice and `GLOSSARY.md` rules.
- Exact Tailwind layout spacing/grid classes within Botanical Monograph semantic tokens (`DESIGN.md`).
- Internal helper decomposition inside `mara-spotlight.tsx` and `reconcile-stale-u2a.ts`.
- Checking exact pixel dimensions of `public/logo.png` / `app-logo-1024.png` and shared OG image before filling `ImageObject` `width`/`height` in `lib/seo/json-ld.ts` and `app/shared-metadata.ts`.
- Exact Vitest fixture structuring matching existing `lib/payments/testing/` harness conventions.

---

## 7. Execution, Verification & Review Strategy

- **Rollout Path:** Branch `git checkout -b feat/pi-next-living-grid-pass` off `develop` → merge into `develop` → QA on `testnet.mitimara.com` → **explicit founder approval** to merge & deploy to `main` (`https://www.mitimara.com`) ahead of **Tue, Jan 5, 2027, 11:59 PM PST** (never commit directly to `main`).
- **Priority Order & Cut Line (if Tuesday compresses):**
  - **Batch A (parallel, run first):** `WS5` (clears mandatory high-stakes payment review early) + `WS1` (positioning/docs/roadmap/Mara/`impeccable document`) + `WS4` (SEO/AEO/JSON-LD/`mitimara.vercel.app` 308 redirect).
  - **Batch B:** `WS2` (front door, Living Grid, Mara spotlight + listener, `/donate` reorder) + `WS3` (`/app` 5-tab dock, adoption-aware onboarding, non-destructive skip, empty states, plain-English cleanup).
  - **Submission-blocking:** `WS1`, `WS4`, `WS5`, and all `WS2`/`WS3` P0s (zero-land fork, `"Sign in with Pi"` copy, adoption-aware onboarding, empty states, Mara spotlight). Only secondary `/donate` layout polish and P2 copy tweaks may defer post-submission.
- **Builders:** OpenCode Go `opencode-go/deepseek-v4.1-flash` (`variant: "high"`), paired with `impeccable` for UI work (`reference/craft-floor.md` read before UI edits). Independent workstreams (`WS1` docs/copy, `WS4` SEO, `WS5` payments/Inngest) may run in isolated worktrees if desired, or sequentially in atomic commits.
- **Reviews:**
  - Per-task cross-family review: `opencode-go/muse-ember-1.1` (`variant: "medium"`).
  - Rendered UI / Light & Dark screenshot review (`390×844` + `1440×900`): `opencode-go/muse-ember-1.1` (`variant: "high"`).
  - **Whole-Branch & High-Stakes Merge Review *(founder-approved)*:** Antigravity **`gemini-helium` (`thought_level: "high"`)** covering the entire branch including `WS5` (`lib/payments/**`, `inngest/functions/payments/**`, `app/api/inngest/route.ts`) and profile/onboarding auth surfaces (`lib/queries/profile.ts`).
- **Fresh Verification (required before claiming done):**
  - `pnpm exec tsc --noEmit`
  - `pnpm lint`
  - `pnpm test`
  - `pnpm build` (routes, `next.config.ts`, metadata, rendering all change)
