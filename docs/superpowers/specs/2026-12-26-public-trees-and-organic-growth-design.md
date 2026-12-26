# Phase 2 Design Spec: Public `/trees`, Organic & AI SEO, Depot OG Cards, and Official Pi Sign-In

**Date:** 2026-12-26
**Branch:** `feat/public-trees-and-growth`
**North Star (90-day goal):** Organic search, AI search, and Pi Ecosystem Directory traffic (driving downstream planting, verification, Pi donations, Local Bounties, and shares).

## Approach Selected: Approach A
Launch public **`/trees`** and **`/trees/[treeId]`** proof pages in the Backlit Depot marketing layout while keeping **`/app/trees`** and **`/app/tree/[treeId]`** inside the authenticated Operate workspace shell. Extract shared map/filter/query seams so logic is not duplicated, and disallow `/app/` in `robots.ts` to avoid duplicate-content cannibalization.

## Workstreams

### 1. Pure SEO, JSON-LD, `/llms.txt`, `robots.ts`, `sitemap.ts`, and Canonical Metadata
- Pure, env-free `lib/seo/json-ld.ts` (`serializeJsonLd` XSS-safe escaping; `Organization` + `WebSite` + `SoftwareApplication` on `/`; `CollectionPage` + `BreadcrumbList` on `/trees`; `Place` + `GeoCoordinates` + `BreadcrumbList` on `/trees/[treeId]`; `BlogPosting` + `BreadcrumbList` on `/blog/[slug]`; `BreadcrumbList` on `/donate`, `/revenue-pots`, `/blog`, `/[slug]`). No retired `FAQPage` / `HowTo` / `SearchAction` rich-result markup.
- Pure, env-free `lib/seo/llms-txt.ts` + `app/llms.txt/route.ts` exposing MitiMara rules, live public routes, and field guides for AI search engines.
- Public tree queries: `queryRecentVerifiedTrees(db, limit = 4)` and `queryPublicTreeSitemapItems(db, limit = 200)` with DB-error fallbacks to `[]`.
- `app/robots.ts`: allow `/`, disallow `/app/`, `/api/`, `/validation-key`, advertise `/sitemap.xml`.
- `app/sitemap.ts`: async, deduplicated by URL; include `/`, `/trees`, `/donate`, `/revenue-pots`, `/blog`, `/llms.txt`, blog/legal/content posts, and up to 200 public `/trees/[treeId]` pages; drop `/app/invite`.
- Canonical URLs, titles, descriptions, and encoded OG URLs across public routes; `noindex, nofollow` on `/app/layout.tsx` and `/signin/callback`.

### 2. Public `/trees` Explorer, `/trees/[treeId]` Proof Pages & Homepage Proof Loop
- Extract shared search params (`lib/trees/map-search-params.ts`), marker helpers (`lib/trees/map-utils.ts`), and map/filter UI components (`components/trees/`). Re-export from existing `app/app/(geo-needed)/trees/` paths so `/app/trees` remains backwards compatible.
- Create `hooks/use-opt-in-location.ts` so public `/trees` NEVER triggers GPS permission prompts on mount — only when a visitor clicks "Near Me".
- Public `/trees`: Calico lead course (breadcrumbs, `<h1>`, live counts, Pi CTA), opt-in interactive MapLibre explorer, and server-rendered crawlable **Recorded Trees Ledger** (up to 24 cards) linking directly to `/trees/[treeId]`.
- Public `/trees/[treeId]`: Dynamic metadata & OG card, `StalledQuorumStrip`, `ShareTreeButton` (`window.Pi?.openShareDialog` / `navigator.share` / clipboard copy), read-only details + map, read-only Tree Evidence gallery (NO secret `TreeCode`, NO edit/delete controls), `VerificationTable`, and context-aware CTAs (`Manage in App` when signed in, `Sign in with Pi` / `Verify Nearby` for visitors).
- Update public marketing links (`Hero`, `MarketingHeader`, `MarketingMenu`, `MarketingFooter`, `Stats`) to `/trees` and add `RecentVerifiedTrees` proof strip on `/`.

### 3. Official Pi Sign-In (`accounts.pinet.com`) & Safe External-Browser Payment UX
- Verified against `pi-apps/pi-platform-docs/pi-sign-in.md` and live `sdk.minepi.com/pi-sdk.js`:
  - OAuth 2.0 Implicit Flow (`response_type=token`, public `client_id` via `NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID`, no `client_secret`).
  - External browser scopes strictly `["username", "wallet_address"]` — never `"payments"`.
  - Pure, env-free `lib/auth/pi-sign-in.ts` (`isPiBrowserEnvironment`, `buildPiSignInAuthorizeUrl`, `parsePiSignInHash`, `sanitizePostLoginRedirect`, `getPiSignInErrorMessage`).
  - `/signin/callback`: clears `#` fragment immediately, checks CSRF `state` against `sessionStorage`, guards against React StrictMode double execution, exchanges bearer token via existing `POST /api/session`, saves token to `localStorage["access-token"]`, invalidates `["session"]`, and navigates to sanitized redirect.
  - `LoginModal`: 1-tap `Continue with Pi Browser` in Pi Browser; `Sign in with Pi` OAuth in external browsers when `NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID` is set; 2-step **Open in Pi Browser** booster with copyable URL + `/trees` link when not yet configured.
  - `Donate` / `Subscribe`: detect external browser (`!inPiBrowser`) and show inline Depot guidance + copyable URL instead of calling `window.Pi.createPayment` or logging the user out.

### 4. Depot-Branded OG Share Cards & Content Internal Linking
- Pure URL validator `isSafeOgImageUrl` preventing SSRF/open-proxy abuse on `/api/og` and `/api/og/post`.
- Redesign `/api/og` and `/api/og/post` to Backlit Depot palette (`#0e3a2e`, `#09271f`, `#ffd200`, `#f2efe6`, `#c2d4cb`).
- Add visible `Breadcrumbs` + `RelatedGuidesCta` on `/blog/[slug]` and next-step links on `/[slug]`.

## Constraints & Verification
- Follow `DESIGN.md` (Three-Dye Rule, Rank-by-Inversion Calico lead, no kickers/eyebrows/emojis above `<h1>`, upright labels inside bias-cut buttons) and `GLOSSARY.md`.
- Maintain zero-env purity enforced by `config/__tests__/env-isolation.test.ts`.
- Never read, modify, or commit `.env*` files.
- Fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` + cross-family code review (`antigravity: gemini-4-neon` `high` or `opencode-go/glm-5.3` `high` code-only fallback) and vision-capable UI review (`opencode-go/glm-5.3-flash` `high` or `antigravity: gemini-helium` `medium` — never text-only `glm-5.3`).
