# Phase 1 — Trust, Staging Protection, Honest Metrics & SEO/AEO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended, using OpenCode Go delegates to save Antigravity quota) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate every verified trust, staging-indexing, metric-denominator, legal, dead-config, crawler-visibility, and reindexing gap in `f2d287c` without altering Pi SDK sandbox behavior, reward math, or adding any npm dependencies.

**Architecture:** Seven self-contained TDD tasks sequenced bottom-up: (1) explicit staging/noindex detection, `/guides` redirect, and global Botanical Monograph staging banner; (2) Prisma `Tree.countryCode` column + LocationIQ `addressdetails=1` reverse-geocoding helper + dry-run backfill script; (3) unified `SiteStats` queries and removal of hardcoded `ACTIVE_COUNTRIES = 29`; (4) MDX `updatedAt` frontmatter, sitemap `<lastmod>`, legal wording fixes, dead config cleanup, and v2 `README.md`; (5) SSR-visible `HowItWorks` tabs and native `<details>` FAQs; (6) automated IndexNow + optional GSC Sitemaps API GitHub Action; (7) full verification, Light/Dark visual review, and cross-family merge review.

**Tech Stack:** Next.js `16.5.2` (App Router), TypeScript, Prisma `7.10.1` (PostgreSQL), Vitest, Tailwind CSS (Botanical Monograph semantic HSL tokens), LocationIQ REST API (already configured via `LOCATIONIQ_ACCESS_TOKEN`), GitHub Actions. **Zero new npm dependencies.**

**Spec:** [2026-12-31-mitimara-killer-app-roadmap.md](../specs/2026-12-31-mitimara-killer-app-roadmap.md) (plus execution packet `.scratch/killer-app-roadmap/phases/01-trust-staging-metrics-seo.md`)

## Global Constraints

- **Pi sandbox untouched:** Do NOT modify `NODE_ENV !== "production"` Pi SDK sandbox checks in `components/providers/pi-provider.tsx:18,27,44`, `lib/pi/sdk-store.ts:48,62,109-110`, `components/providers/session-provider.tsx:259,372`, or `hooks/use-pi-payment.ts:100-101`.
- **Zero new dependencies:** Reuse the existing LocationIQ client at `lib/payments/adapters/pi-http.ts:438-477` (`env.LOCATIONIQ_ACCESS_TOKEN`). Do NOT edit `package.json` or `pnpm-lock.yaml`.
- **Env-free config modules:** Keep `config/site.ts`, `config/rules.ts`, and `inngest/client.ts` 100% env-free per `config/__tests__/env-isolation.test.ts`.
- **Design & copy guardrails:** Follow `DESIGN.md` Botanical Monograph rules (semantic HSL tokens only, flat `1px` hairlines, zero drop shadows/backdrop-blur/eyebrows/hardcoded hexes/Unicode emoji icons, `tabular-nums`, `text-xs` `12px` floor), `GLOSSARY.md` canonical terms, and `.agents/product-marketing.md` Layer 1 plain English.
- **Secrets & DB safety:** Never read, modify, or commit `.env*` files (`.env.example` and `env.mjs` only). Never connect Neon MCP to production without explicit founder approval. Ask first before running Prisma migrations or DB backfills.
- **Model split & privacy:** Branch `feat/phase-1-trust-staging-seo` off `develop`. Delegate implementation to OpenCode Go `opencode-go/deepseek-v4.1-flash` (`variant: "high"`), per-task cross-review to `opencode-go/muse-ember-1.1` (`variant: "medium"`), visual UI review to `opencode-go/muse-ember-1.1` (`variant: "high"`), and whole-branch review to `opencode-go/subq-savant-1.5` (`variant: "high"`). Never use `*-free`, `*-contributor*`, or `opencode-go/glm-5.4`.
- **Legal jurisdiction wording (`content/legal/terms.mdx:99`):** Remove `"EU laws ... courts in that location"` and replace with a clean Good-Faith Informal Resolution & Applicable Law clause with zero dangling placeholder jurisdiction.

## Review Focus

1. **Staging vs. production host safety:** `https://www.mitimara.com` with `VERCEL_ENV=production` emits `index, follow`, zero `X-Robots-Tag`, and zero staging banner; `testnet.mitimara.com`, `VERCEL_ENV=preview`, or `NEXT_PUBLIC_SITE_ENV=staging` emits `noindex, nofollow`, `X-Robots-Tag: noindex, nofollow`, `Disallow: /`, and the staging banner — with zero diff in Pi sandbox files. *(Pinned in Task 1.)*
2. **Zero-country / LocationIQ failure resilience:** `createTree` still succeeds with `countryCode: null` when LocationIQ errors, times out (`2000 ms`), or lacks a token; UI tiles, OG cards, and `llms.txt` never display `"0 countries"` or `"undefined countries"` when zero rows have `countryCode`. *(Pinned in Tasks 2 & 3.)*
3. **Metric parity across legacy v1 and v2 rows:** `querySiteStats` sums `treeVerification + milestoneVerification`, computes `treesConfirmedPlanting` with `archivedAt: null`, `isAuthentic: true`, `status in ["ESTABLISHED", "MATURED"]` matching `/trees` (`lib/queries/trees/shared.ts:160-168`), and reconciles `openPoolBalancePi` + `reservedClaimsPi` with `/revenue-pots`. *(Pinned in Task 3.)*
4. **Non-JS SSR HTML completeness:** All 4 `HowItWorks` stage details (`forceMount` + `data-[state=inactive]:hidden`) and all 8 FAQ answers (native `<details>` / `<summary>`, avoiding Radix `AccordionContent` closed-height animation bugs) appear in initial SSR HTML while keeping `overlay-overflow.test.ts` and `readability.test.ts` green. *(Pinned in Task 5.)*
5. **IndexNow host & secret safety:** `submitIndexNowUrls` refuses/no-ops on `testnet.`, `localhost`, preview hosts, or unset `INDEXNOW_API_KEY`; `/indexnow-key.txt` returns `404` on staging or when unset; `.github/workflows/reindex.yml` runs ONLY on push to `main` (never `develop`). *(Pinned in Task 6.)*

---

### Task 1: Staging SEO Protection, `/guides` Redirect & Staging Banner

**Files:**
- Create: `lib/seo/environment.ts`
- Create: `components/layout/staging-banner.tsx`
- Create: `lib/seo/__tests__/environment.test.ts`
- Modify: `env.mjs:59-76` (and server schema)
- Modify: `.env.example` (near line 78)
- Modify: `app/robots.ts:5-14`
- Modify: `app/shared-metadata.ts:11-18`
- Modify: `next.config.ts:23-35`
- Modify: `app/layout.tsx:49-81`

**Interfaces:**
- Consumes: `env.NEXT_PUBLIC_APP_URL`, optional `env.NEXT_PUBLIC_SITE_ENV`, optional `process.env.VERCEL_ENV`.
- Produces:
  - `export function isStagingEnvironment(input?: { vercelEnv?: string; siteEnv?: string; appUrl?: string }): boolean` in `lib/seo/environment.ts`
  - `export function getStagingBannerLabel(): string` in `lib/seo/environment.ts`
  - `export function StagingBanner()` React component in `components/layout/staging-banner.tsx`

- [ ] **Step 1: Write the failing test in `lib/seo/__tests__/environment.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { isStagingEnvironment } from "../environment";

describe("isStagingEnvironment", () => {
  it("returns false for production www host with VERCEL_ENV=production", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        siteEnv: "production",
        appUrl: "https://www.mitimara.com",
      })
    ).toBe(false);
  });

  it("returns true for VERCEL_ENV=preview even on a custom domain", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "preview",
        appUrl: "https://www.mitimara.com",
      })
    ).toBe(true);
  });

  it("returns true for NEXT_PUBLIC_SITE_ENV=staging", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        siteEnv: "staging",
        appUrl: "https://www.mitimara.com",
      })
    ).toBe(true);
  });

  it("returns true for testnet subdomain URLs", () => {
    expect(
      isStagingEnvironment({
        vercelEnv: "production",
        appUrl: "https://testnet.mitimara.com",
      })
    ).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test lib/seo/__tests__/environment.test.ts`
Expected: FAIL — cannot resolve `../environment`.

- [ ] **Step 3: Implement `lib/seo/environment.ts`**

Pure function checking, in order: `siteEnv === "staging"`, `vercelEnv === "preview"`, or `new URL(appUrl).hostname.startsWith("testnet.")` (safe catch returning `false` on malformed URL). Never read `NODE_ENV` so Pi SDK sandbox behavior stays completely independent. Export `STAGING_BANNER_TEXT = "Testnet staging preview — data and transactions are for testing."` and `isStagingRuntime(): boolean` wrapper reading `process.env.VERCEL_ENV`, `process.env.NEXT_PUBLIC_SITE_ENV`, `process.env.NEXT_PUBLIC_APP_URL`.

- [ ] **Step 4: Add optional env vars to `env.mjs` and `.env.example`**

Add optional `INDEXNOW_API_KEY: z.string().min(8).optional()` (server) and `NEXT_PUBLIC_SITE_ENV: z.enum(["production", "staging"]).optional()` (client) in `env.mjs` and document both (blank/commented) in `.env.example`.

- [ ] **Step 5: Wire `app/robots.ts`, `app/shared-metadata.ts`, and `next.config.ts`**

- `app/robots.ts`: when `isStagingRuntime()` is `true`, return `{ rules: { userAgent: "*", disallow: "/" } }` (omit sitemap). On production, preserve `allow: "/"`, `disallow: ["/app/", "/api/", "/validation-key"]`, and `sitemap`.
- `app/shared-metadata.ts`: add `robots: isStagingRuntime() ? { index: false, follow: false } : { index: true, follow: true }` to `defaultMetadata`.
- `next.config.ts`:
  - In `headers()`: keep existing `/.mjs` rule; when `isStagingEnvironment(...)` is `true`, add `{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }`.
  - Add `async redirects()` returning permanent (`permanent: true`) redirect from `source: "/guides"` to `destination: "/blog"`.

- [ ] **Step 6: Create `components/layout/staging-banner.tsx` and mount in `app/layout.tsx`**

Render `null` when `!isStagingRuntime()`. Otherwise render a slim, non-sticky Botanical Monograph banner (`role="status"`, `bg-warning/15 border-b border-warning/30 px-4 py-1.5 text-center text-xs font-medium text-foreground`) right above `{children}` inside `<div vaul-drawer-wrapper="">` in `app/layout.tsx:69` (covers marketing, content, and `/app` in one slot without colliding with `sticky top-0` headers).

- [ ] **Step 7: Run tests and confirm Pi sandbox untouched**

Run: `pnpm test lib/seo/__tests__/environment.test.ts`
Expected: PASS.
Also run: `git diff -- components/providers/pi-provider.tsx lib/pi/sdk-store.ts components/providers/session-provider.tsx hooks/use-pi-payment.ts`
Expected: empty output.

- [ ] **Step 8: Commit**

```bash
git add lib/seo/environment.ts lib/seo/__tests__/environment.test.ts components/layout/staging-banner.tsx env.mjs .env.example app/robots.ts app/shared-metadata.ts next.config.ts app/layout.tsx
git commit -m "feat(seo): add staging noindex protection, banner, and /guides redirect"
```

---

### Task 2: Prisma `Tree.countryCode`, LocationIQ `reverseCountryCode` & Backfill Script

> **ASK-FIRST GATE:** Pause before Step 3's `prisma migrate dev` command until founder approves running the schema migration (and confirm backfill script remains dry-run default).

**Files:**
- Modify: `prisma/schema/tree.prisma:1-32`
- Create: `prisma/migrations/<timestamp>_add_tree_country_code/migration.sql` (generated by Prisma)
- Modify: `lib/payments/types/ports.ts:109-114`
- Modify: `lib/payments/adapters/pi-http.ts:438-477`
- Modify: `lib/payments/__tests__/adapters-pi-http.test.ts:290-342`
- Modify: `lib/trees/types/ports.ts:64-73`
- Modify: `lib/trees/core/lifecycle.ts:34-53`
- Modify: `lib/trees/adapters/lifecycle-store.ts:40-49,151-163`
- Modify: `lib/trees/index.ts:72-74` (pass optional `geocoder` with `2000 ms` timeout)
- Create: `scripts/backfill-tree-countries.ts`

**Interfaces:**
- Consumes: `env.LOCATIONIQ_ACCESS_TOKEN`, existing `createLocationIqGeocoder` in `lib/payments/adapters/pi-http.ts:438-477`.
- Produces:
  - `Tree.countryCode String? @db.VarChar(2)` + `@@index([countryCode])`
  - `reverseCountryCode?(coords: { latitude: number; longitude: number }): Promise<string | null>` on `GeocoderPort` (optional so existing fake geocoders in `workers-post-completion.test.ts` do not break)
  - `normalizeIsoCountryCode(raw: unknown): string | null` helper in `lib/payments/adapters/pi-http.ts` (strict `/^[a-z]{2}$/i` → uppercase ISO-2 or `null`)
  - Dry-run-default `scripts/backfill-tree-countries.ts` (`--apply` flag required to write; 1 req/sec rate limit)

- [ ] **Step 1: Write failing tests in `lib/payments/__tests__/adapters-pi-http.test.ts`**

Add cases covering:
- `reverseCountryCode` requests URL containing `addressdetails=1` and normalizes `address.country_code: "ng"` → `"NG"`.
- `reverseCountryCode` returns `null` when `address.country_code` is missing, malformed (e.g. `"Nigeria"` or `"12"`), HTTP non-OK, or fetch throws/times out.
- Existing `reverse()` keeps returning `display_name` unchanged.
- In `lib/trees/__tests__/` (existing lifecycle test file): `createTree` persists resolved `countryCode: "KE"`, and still creates the Tree with `countryCode: null` when `geocoder.reverseCountryCode` rejects/times out.

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm test lib/payments/__tests__/adapters-pi-http.test.ts`
Expected: FAIL — `reverseCountryCode` is undefined.

- [ ] **Step 3: Update `prisma/schema/tree.prisma` & generate migration (Ask-First Gate)**

Add `countryCode String? @db.VarChar(2)` and `@@index([countryCode])` on `model Tree`. After founder approval, run:
```powershell
pnpm exec prisma migrate dev --name add_tree_country_code
pnpm exec prisma generate
```

- [ ] **Step 4: Implement `reverseCountryCode` in `lib/payments/types/ports.ts` and `lib/payments/adapters/pi-http.ts`**

Keep `reverse()` signature untouched; add optional `reverseCountryCode?` on `GeocoderPort`. In `createLocationIqGeocoder`, factor a shared URL builder passing `addressdetails=1` (updating the URL assertion in `adapters-pi-http.test.ts:290-342` if exact URL is pinned), parse `payload.address?.country_code`, validate with `/^[a-z]{2}$/i`, return uppercase or `null` on any error.

- [ ] **Step 5: Thread `countryCode` through tree creation (best-effort, fail-open)**

Add optional `countryCode?: string | null` to `TreeLifecycleStorePort.createTree` input (`lib/trees/types/ports.ts:64-73`) and persist it in `tx.tree.create({ data: { ..., countryCode: input.countryCode ?? null } })` (`lib/trees/adapters/lifecycle-store.ts:151-163`). In `lib/trees/core/lifecycle.ts:34-53`, resolve `countryCode` outside the DB transaction via optional `reverseCountryCode` wrapped in a `try/catch` returning `null` (so planting never blocks or fails if LocationIQ is down). Wire `createLocationIqGeocoder({ token: env.LOCATIONIQ_ACCESS_TOKEN, timeoutMs: 2000 })` in `lib/trees/index.ts` when token is present.

- [ ] **Step 6: Write `scripts/backfill-tree-countries.ts` (dry-run default)**

Query unarchived `Tree` rows where `countryCode` is `null`; default to printing planned updates without writing. Require explicit `--apply` flag to execute `prisma.tree.update`. Rate-limit requests (`>= 1000 ms` delay per LocationIQ free-tier safety), print summary counts (`updated`, `skipped`, `failed`).

- [ ] **Step 7: Run tests**

Run: `pnpm test lib/payments/__tests__/adapters-pi-http.test.ts lib/trees/__tests__/`
Expected: PASS (including `workers-post-completion.test.ts`).

- [ ] **Step 8: Commit**

```bash
git add prisma/schema/tree.prisma prisma/migrations lib/payments/types/ports.ts lib/payments/adapters/pi-http.ts lib/payments/__tests__/adapters-pi-http.test.ts lib/trees/types/ports.ts lib/trees/core/lifecycle.ts lib/trees/adapters/lifecycle-store.ts lib/trees/index.ts scripts/backfill-tree-countries.ts
git commit -m "feat(trees): persist ISO-2 countryCode via LocationIQ with backfill script"
```

---

### Task 3: Unified Telemetry (`querySiteStats`) & Removing Hardcoded `ACTIVE_COUNTRIES`

**Files:**
- Modify: `lib/queries/types.ts:357-363`
- Modify: `lib/queries/stats.ts:4-107`
- Create: `lib/queries/__tests__/stats.test.ts`
- Modify: `config/site.ts:1-15`
- Modify: `config/__tests__/env-isolation.test.ts:355-365`
- Modify: `components/marketing/home/hero.tsx:6,23,68`
- Modify: `components/marketing/home/stats.tsx:36-88,175-185`
- Modify: `components/marketing/layout/marketing-footer.tsx:5,31`
- Modify: `app/(marketing)/donate/_components/impact-stats.tsx:2,6-42`
- Modify: `app/(marketing)/trees/_components/public-trees-content.tsx:9,18-50`
- Modify: `app/(marketing)/trees/_components/public-trees-telemetry.tsx:1,46-75`
- Modify: `app/(marketing)/revenue-pots/_components/pots.tsx:39-55,100-120`
- Modify: `app/api/og/route.tsx:11,60`
- Modify: `app/llms.txt/route.ts:24-28`
- Modify: `lib/seo/llms-txt.ts:19,27,80`
- Modify: `lib/seo/__tests__/llms-txt.test.ts:3,38`
- Modify: `lib/ai/knowledge.ts:21,30,62`

**Interfaces:**
- Consumes: `Tree.countryCode`, `TreeMilestone`, `MilestoneVerification`, `TreeVerification`, `queryReservedEpochClaimsPi`, `buildPublicListingOrFilter`.
- Produces:
  - Extended `SiteStats` in `lib/queries/types.ts`:
    - `users` (kept as deprecated alias of `registeredUsers` only if needed; prefer migrating all callers in this task)
    - `treesSubmitted: number` (unarchived, all statuses)
    - `treesPublicListed: number` (matches `buildPublicListingOrFilter()`)
    - `treesConfirmedPlanting: number` (`archivedAt: null`, `isAuthentic: true`, `status in ["ESTABLISHED", "MATURED"]`)
    - `treesSurvived90d: number` (`treeMilestone` stage `SURVIVAL_90D`, `status: "VERIFIED_AUTHENTIC"`, `tree.archivedAt: null`)
    - `treesSurvived365d: number` (`treeMilestone` stage `SURVIVAL_365D`, `status: "VERIFIED_AUTHENTIC"`, `tree.archivedAt: null`)
    - `totalVerifications: number` (`treeVerification.count() + milestoneVerification.count()`)
    - `registeredUsers: number` (`user.count()`)
    - `openPoolBalancePi: number`
    - `reservedClaimsPi: number`
    - `activeCountries: number` (distinct non-null `Tree.countryCode` over `archivedAt: null`)
    - `pots: PublicPot[]`

- [ ] **Step 1: Write failing test in `lib/queries/__tests__/stats.test.ts`**

Mirror `lib/queries/__tests__/epochs.test.ts` fake-DB pattern. Verify:
- `totalVerifications` equals `treeVerification.count + milestoneVerification.count`.
- `treesConfirmedPlanting`, `treesSurvived90d`, and `treesSurvived365d` filter `tree: { archivedAt: null }` and `status: "VERIFIED_AUTHENTIC"`.
- `activeCountries` counts distinct non-null `countryCode` values (`0` when none populated).
- `openPoolBalancePi` equals sum of public open pots and `reservedClaimsPi` equals `queryReservedEpochClaimsPi` result.
- DB error fallback returns all zeros cleanly.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test lib/queries/__tests__/stats.test.ts`
Expected: FAIL — new `SiteStats` fields missing.

- [ ] **Step 3: Extend `lib/queries/types.ts` and `lib/queries/stats.ts`**

Extend `StatsQueryDb` with optional `milestoneVerification`, `treeMilestone`, `tree.groupBy`, and `epochPayoutClaim.aggregate` so existing mocks stay simple while `prisma` provides full counts. Use `buildPublicListingOrFilter()` from `lib/queries/trees/shared.ts:160-168` for `treesPublicListed` so `/` and `/trees` share the exact predicate.

- [ ] **Step 4: Remove hardcoded `ACTIVE_COUNTRIES` from `config/site.ts`**

Delete `export const ACTIVE_COUNTRIES = 29` and rewrite `siteConfig.description` without a hardcoded country count (stays 100% env-free). Update `config/__tests__/env-isolation.test.ts:360` to assert `siteConfig` stays env-free and has no hardcoded country constant.

- [ ] **Step 5: Update all consumers to unified metric labels & dynamic `activeCountries`**

- `components/marketing/home/hero.tsx`: omit country count chip when `activeCountries <= 0`; pass real `activeCountries` from `getSiteStats()` (or timeless `"Live on Pi Mainnet"` fallback on zero).
- `components/marketing/home/stats.tsx`: label `treesSubmitted` honestly (*"Trees Logged"* with sub-note showing confirmed vs. listed), `registeredUsers` (*"Registered Users"* — never `"Active Users"`), `totalVerifications` (*"Tree Verifications"*), `openPoolBalancePi` (*"Open Pi Pools"* with reserved-claims caption when `> 0`), and `activeCountries` only when `> 0`.
- `app/(marketing)/donate/_components/impact-stats.tsx`: match exact homepage labels (`"Open Pi Pools"`, `"Tree Verifications"`, `"Registered Users"`, `"Trees Logged"`, conditional `activeCountries`).
- `app/(marketing)/trees/_components/public-trees-content.tsx` & `public-trees-telemetry.tsx`: pass real `activeCountries` + `treesSubmitted` from `getSiteStats()` and display a concise caption explaining why total logged differs from public listed map records (`PLANTED` drafts awaiting listing stay off the map).
- `app/(marketing)/revenue-pots/_components/pots.tsx`: reuse `getSiteStats()` for `openPoolBalancePi` + `reservedClaimsPi` alongside `getActiveRewardEpoch()` so balances reconcile identically across `/`, `/donate`, and `/revenue-pots`.
- `components/marketing/layout/marketing-footer.tsx`: use timeless `"Live on Pi Mainnet"` so static MDX routes avoid extra DB queries.
- `app/api/og/route.tsx`, `app/llms.txt/route.ts`, `lib/seo/llms-txt.ts`, `lib/ai/knowledge.ts`: accept optional `activeCountries?: number` (omit count phrase when undefined or `<= 0` instead of rendering `"0 countries"` or `"29"`). Pass live count in `app/llms.txt/route.ts`. Update `lib/seo/__tests__/llms-txt.test.ts:3,38`.

- [ ] **Step 6: Run tests**

Run: `pnpm test lib/queries/__tests__/stats.test.ts config/__tests__/env-isolation.test.ts lib/seo/__tests__/llms-txt.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/queries/types.ts lib/queries/stats.ts lib/queries/__tests__/stats.test.ts config/site.ts config/__tests__/env-isolation.test.ts components/marketing/home/hero.tsx components/marketing/home/stats.tsx components/marketing/layout/marketing-footer.tsx app/\(marketing\)/donate/_components/impact-stats.tsx app/\(marketing\)/trees/_components/public-trees-content.tsx app/\(marketing\)/trees/_components/public-trees-telemetry.tsx app/\(marketing\)/revenue-pots/_components/pots.tsx app/api/og/route.tsx app/llms.txt/route.ts lib/seo/llms-txt.ts lib/seo/__tests__/llms-txt.test.ts lib/ai/knowledge.ts
git commit -m "feat(stats): unify impact metric definitions and remove hardcoded ACTIVE_COUNTRIES"
```

---

### Task 4: Legal Fixes, Frontmatter `updatedAt`, Sitemap `<lastmod>`, Dead Config & v2 `README.md`

**Files:**
- Modify: `lib/content/utils.ts:4-11`
- Modify: `app/sitemap.ts:21-39`
- Modify: `lib/seo/json-ld.ts:19-34` (prefer `updatedAt ?? publishedAt` for `dateModified`)
- Modify: `lib/seo/__tests__/json-ld.test.ts`
- Modify: `content/legal/terms.mdx:1-5,21,95-103`
- Modify: `content/legal/privacy.mdx:1-5,13,58-60`
- Modify: `content/about.mdx:17`
- Modify: `config/rules.ts:16-20`
- Modify: `types/config.d.ts:10-20`
- Modify: `README.md`

**Interfaces:**
- Consumes: `lib/content/utils.ts` `Metadata` type.
- Produces: optional `updatedAt?: string` on `Metadata`, clean `terms.mdx` governing-law/resolution clause, v2 `README.md`.

- [ ] **Step 1: Write failing assertions in `lib/seo/__tests__/json-ld.test.ts` (and a small frontmatter test if needed)**

Verify article JSON-LD emits `dateModified: "2026-12-31"` while preserving `datePublished: "2025-01-14"` when `updatedAt` is supplied.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test lib/seo/__tests__/json-ld.test.ts`
Expected: FAIL — `updatedAt` ignored / missing on type.

- [ ] **Step 3: Implement `updatedAt` in `lib/content/utils.ts`, `app/sitemap.ts`, and `lib/seo/json-ld.ts`**

- `lib/content/utils.ts:4-11`: add `updatedAt?: string;` to `Metadata`.
- `app/sitemap.ts:21-39`: use `lastModified: post.metadata.updatedAt ?? post.metadata.publishedAt` for blog, legal, content, and docs entries.
- `lib/seo/json-ld.ts`: accept optional `updatedAt?: string` and set `dateModified: input.updatedAt ?? input.publishedAt`.

- [ ] **Step 4: Update legal MDX, `about.mdx`, dead config, and `README.md`**

- `content/legal/terms.mdx`: add `updatedAt: "2026-12-31"` (keep `publishedAt: "2025-01-14"`); replace `"Pi Browser Wallet"` (`:21`) with `"Pi Sign-In (in Pi Browser, or Pi Sign-In OAuth in external browsers)"`; replace section at `:97-99` with a clean **Informal Resolution & Applicable Law** section (parties first try good-faith resolution via MitiMara support / in-app Dispute Panel; nothing limits mandatory consumer protections under the laws of the User's residence; no broken geographic placeholder). Update footer effective/updated date to `2026-12-31`.
- `content/legal/privacy.mdx`: add `updatedAt: "2026-12-31"` (keep `publishedAt: "2025-01-14"`); replace `"Pi Browser Wallet"` (`:13`) with matching Pi Sign-In wording; update footer date to `2026-12-31`.
- `content/about.mdx:17`: remove hardcoded `"across 29 countries"` prose (use `"live on Pi Mainnet across communities worldwide"`).
- `config/rules.ts:19` & `types/config.d.ts:15`: remove unused `treesPlantedPerPi: 9` and `SubscriptionConfig.treesPlantedPerPi`.
- `README.md`: rewrite concisely for v2 — live Pi Mainnet Releases 1 & 2, 70/5/5/20 Revenue Pots, 28-day Reward Epochs, Survival Escrow Local Bounties, Botanical Monograph design system, `pnpm` scripts (`dev`, `build`, `lint`, `test`), `develop`=testnet / `main`=mainnet branch rule, link to `AGENTS.md`, `DESIGN.md`, and `/docs`. Zero v1 `"smart contracts distribute Pi tokens"` wording.

- [ ] **Step 5: Run tests**

Run: `pnpm test lib/seo/__tests__/json-ld.test.ts components/content/__tests__/readability.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/content/utils.ts app/sitemap.ts lib/seo/json-ld.ts lib/seo/__tests__/json-ld.test.ts content/legal/terms.mdx content/legal/privacy.mdx content/about.mdx config/rules.ts types/config.d.ts README.md
git commit -m "docs(legal,readme): fix governing law clause, add updatedAt lastmod, remove dead config"
```

---

### Task 5: Homepage SSR Crawlability (`HowItWorks` Tabs & Native `<details>` FAQs)

**Files:**
- Modify: `components/marketing/home/how-it-works.tsx:130-145`
- Modify: `components/marketing/home/faqs.tsx:96-156`
- Create: `components/marketing/home/__tests__/ssr-crawlability.test.ts`

**Interfaces:**
- Consumes: existing `TabsContent` (`components/ui/tabs.tsx:40-52`, spreads `forceMount` cleanly) and Botanical Monograph semantic HSL tokens.
- Produces: all 4 `HowItWorks` stage descriptions and all 8 FAQ Q&A bodies present in initial SSR HTML without JS interaction.

- [ ] **Step 1: Write failing test `components/marketing/home/__tests__/ssr-crawlability.test.ts`**

Mirror `components/content/__tests__/readability.test.ts` (`readFileSync(resolve(process.cwd(), ...))`):
- Assert `how-it-works.tsx` contains `forceMount` and `data-[state=inactive]:hidden`.
- Assert `faqs.tsx` uses native `<details` / `<summary` (so all 8 answers render in SSR DOM without Radix closed-content unmounting or height animation glitches).

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test components/marketing/home/__tests__/ssr-crawlability.test.ts`
Expected: FAIL.

- [ ] **Step 3: Update `how-it-works.tsx` and `faqs.tsx`**

- `components/marketing/home/how-it-works.tsx`: add `forceMount` and `className="... data-[state=inactive]:hidden"` on every `TabsContent` panel so all 4 stages exist in SSR HTML with zero layout/spacing artifact when inactive.
- `components/marketing/home/faqs.tsx`: replace closed Radix `Accordion` with native semantic `<details className="group border-b border-border">` + `<summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left font-medium text-foreground">` (with `ChevronDown` rotating via `group-open:rotate-180` + focus-visible ring matching `DESIGN.md`) and answer `<div className="pb-5 text-sm leading-relaxed text-muted-foreground">`. Zero JS required for crawlers or users. Keep `aria` clarity and exact existing Q&A copy.

- [ ] **Step 4: Run tests**

Run: `pnpm test components/marketing/home/__tests__/ssr-crawlability.test.ts components/ui/__tests__/overlay-overflow.test.ts components/content/__tests__/readability.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/marketing/home/how-it-works.tsx components/marketing/home/faqs.tsx components/marketing/home/__tests__/ssr-crawlability.test.ts
git commit -m "feat(home): ensure all HowItWorks stages and FAQ answers render in SSR HTML"
```

---

### Task 6: Automated IndexNow & Optional GSC Sitemap Reindexing

**Files:**
- Create: `lib/seo/indexnow.ts`
- Create: `lib/seo/__tests__/indexnow.test.ts`
- Create: `app/indexnow-key.txt/route.ts`
- Create: `scripts/notify-indexnow.ts`
- Create: `.github/workflows/reindex.yml`

**Interfaces:**
- Consumes: `env.INDEXNOW_API_KEY`, `isStagingRuntime()` from `lib/seo/environment.ts`.
- Produces:
  - `export function mapChangedFilesToUrls(files: string[], baseUrl: string): string[]`
  - `export async function submitIndexNowUrls(opts: { urls: string[]; key?: string; host: string; keyLocation: string; fetchImpl?: typeof fetch }): Promise<{ skipped: boolean; reason?: string; status?: number; count: number }>`
  - `GET /indexnow-key.txt` (`404` on staging or when `INDEXNOW_API_KEY` is unset; `200 text/plain` on production when set)
  - `.github/workflows/reindex.yml` (push to `main` only; graceful no-op when secrets absent; optional GSC Sitemaps API `PUT` when `GSC_SERVICE_ACCOUNT_JSON` secret exists)

- [ ] **Step 1: Write failing test `lib/seo/__tests__/indexnow.test.ts`**

Test:
- `mapChangedFilesToUrls`: maps `content/docs/foo.mdx` → `/docs/foo`, `content/blog/bar.mdx` → `/blog/bar`, `content/legal/terms.mdx` → `/legal/terms`, `content/about.mdx` → `/about`, `app/(marketing)/donate/page.tsx` → `/donate`, `lib/seo/llms-txt.ts` → `/llms.txt`; ignores `lib/__tests__/foo.test.ts` and `README.md`; deduplicates results.
- `submitIndexNowUrls`: returns `{ skipped: true, reason: "missing_key" }` when key unset; returns `{ skipped: true, reason: "non_production_host" }` for `testnet.mitimara.com`, `localhost:3000`, or `*.vercel.app` preview hosts; POSTs expected JSON `{ host, key, keyLocation, urlList }` to `https://api.indexnow.org/indexnow` for `www.mitimara.com`.

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm test lib/seo/__tests__/indexnow.test.ts`
Expected: FAIL — cannot resolve `../indexnow`.

- [ ] **Step 3: Implement `lib/seo/indexnow.ts` and `app/indexnow-key.txt/route.ts`**

Strictly refuse non-production hosts (`host !== "www.mitimara.com" && host !== "mitimara.com"`). Batch up to 10,000 URLs per IndexNow spec. `app/indexnow-key.txt/route.ts` serves `env.INDEXNOW_API_KEY` as `text/plain; charset=utf-8` (`Cache-Control: public, max-age=3600`) ONLY when `!isStagingRuntime()` and key is set, else `404`.

- [ ] **Step 4: Create `scripts/notify-indexnow.ts` and `.github/workflows/reindex.yml`**

- `scripts/notify-indexnow.ts`: accepts changed file paths via CLI args (or stdin), calls `mapChangedFilesToUrls` + `submitIndexNowUrls` against `https://www.mitimara.com` with `keyLocation: "https://www.mitimara.com/indexnow-key.txt"`. Always exits `0` with clear log if `INDEXNOW_API_KEY` is unset. If `GSC_SERVICE_ACCOUNT_JSON` is set, also pings Google Search Console Sitemaps API (`PUT`) using Node's built-in `crypto` JWT signing (**zero new npm deps**); do **NOT** call the restricted Google Indexing API.
- `.github/workflows/reindex.yml`: triggers **only** on `push: branches: [main]`. Computes `git diff --name-only ${{ github.event.before }} ${{ github.sha }}`, runs `pnpm exec tsx scripts/notify-indexnow.ts <files>` with `INDEXNOW_API_KEY` and optional `GSC_SERVICE_ACCOUNT_JSON` secrets.

- [ ] **Step 5: Run tests**

Run: `pnpm test lib/seo/__tests__/indexnow.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/seo/indexnow.ts lib/seo/__tests__/indexnow.test.ts app/indexnow-key.txt/route.ts scripts/notify-indexnow.ts .github/workflows/reindex.yml
git commit -m "feat(seo): add host-guarded IndexNow and optional GSC sitemap reindex workflow"
```

---

### Task 7: Full Verification, Visual Review & Cross-Family Merge Review

**Files:** None edited unless review surfaces fixes.

- [ ] **Step 1: Run full fresh verification suite**

```powershell
pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build
```
Expected: all 4 pass with exit code `0`.

- [ ] **Step 2: Verify Pi sandbox & prohibited-change invariants**

```powershell
git diff develop -- components/providers/pi-provider.tsx lib/pi/sdk-store.ts components/providers/session-provider.tsx hooks/use-pi-payment.ts package.json pnpm-lock.yaml
```
Expected: empty output.

- [ ] **Step 3: Delegate visual review (`opencode-go/muse-ember-1.1`, `variant: "high"`)**

Inspect Light (Herbarium Warmth) + Dark (Deep Canopy Night) at mobile (`375px`) and desktop (`1280px`) for: staging banner spacing over sticky header, unified metric tiles on `/` & `/donate` & `/trees` & `/revenue-pots`, `HowItWorks` tabs (zero hidden spacing artifact), and native `<details>` FAQs.

- [ ] **Step 4: Delegate whole-branch cross-family review (`opencode-go/subq-savant-1.5`, `variant: "high"`)**

Pass full `git diff develop...HEAD`, this plan, and all Review Focus items. Escalate the Prisma migration (`Tree.countryCode`) to **Antigravity `gemini-helium` (`high`)** before merging if any schema question arises.

- [ ] **Step 5: Fix any findings, re-verify, and update `.scratch/killer-app-roadmap/README.md` checklist**

Mark Phase 1 `[x]` only after all checks pass and founder approves merging `feat/phase-1-trust-staging-seo` into `develop`.
