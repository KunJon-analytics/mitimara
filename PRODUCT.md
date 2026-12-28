# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary users are Pi Network users opening MitiMara inside Pi Browser on mobile phones (often outdoors or on mobile connections) to plant geotagged trees, physically verify nearby plantings, earn operational Ecosystem Points and Reward Epoch shares, claim Pi payouts from 28-day Reward Epochs or Survival Escrow tranches, or join Local Bounties. Secondary audiences are Pi donors and Local Bounty sponsors funding transparent Revenue Pots, and broader web visitors evaluating MitiMara's reforestation impact and guides before opening Pi Browser.

## Product Purpose
MitiMara connects real-world tree planting to peer-verified proof and Pi Network rewards on live Pi Mainnet. Users stake operational Ecosystem Points to submit planted trees with geotagged photo or video Tree Evidence and unique tree codes. Nearby Users within 2 km discover pending Trees and inspect them within 150 m with a fresh photo toward a 2-of-3 local Verification Quorum, with a 7-day fallback to a blind 3-of-5 Steward Jury. Verified open-world milestones earn non-transferable Epoch Shares that settle in 28-day Reward Epochs funded by public Revenue Pots split 70/5/5/20, with each Epoch releasing up to 25% of each active pool under per-share ceilings and a 10% WORK concentration cap. Pre-funded Local Bounties of 10 Pi or more use Survival Escrow with 30%/35%/35% planting and survival tranches, while Policing Points and Tree Reports protect authenticity. Success for the public site means a Pi Browser visitor understands the verification and reward mechanism within seconds, trusts the live impact data and Revenue Pot transparency, and takes a working action (sign in via Pi Browser, explore verified trees, or donate Pi).

## Positioning
Geolocation-bounded physical peer verification (2 km discovery, 150 m physical presence, strict 2-of-3 local Verification Quorum with blind Steward Jury fallback, unique tree code) paired with a three-ledger economy (operational Ecosystem Points, non-transferable Reward Epoch shares, and Policing Points), Survival Escrow Local Bounty tranches, and live, publicly visible Pi Revenue Pots split 70/5/5/20—distinguishing MitiMara from both speculative Web3/crypto projects and opaque corporate eco-charities.

## Operating Context
Live on Pi Mainnet (repo branches: `develop` for testnet, `main` for mainnet). Primarily experienced inside the mobile Pi Browser app; public marketing, donation, revenue-pot, blog, and documentation pages are also visited on standard mobile and desktop browsers. Community channels run on Telegram (`https://t.me/mitimara_pi`), X (`@MitimaraPi`), and GitHub (`https://github.com/KunJon-analytics/mitimara`).

## Capabilities and Constraints
- Existing Next.js 16 (App Router), Tailwind CSS v4, shadcn/ui, Prisma/Neon, Inngest, MapLibre GL + OpenFreeMap, Pi SDK, and AI SDK codebase (`pnpm` only).
- Redesign Phase 1 covers the public site only: Home (`/`), Donate (`/donate`), Revenue Pots (`/revenue-pots`), Blog (`/blog`, `/blog/[slug]`), About (`/about`), Roadmap (`/roadmap`), Legal (`/legal/terms`, `/legal/privacy`), and shared marketing navigation/footer. The authenticated `/app/*` workspace is deferred to Phase 2.
- Hard technical constraints: UI/UX redesign only—backend routes, Prisma schema/migrations, Pi payment settlement, and Pi auth/session flows remain untouched; keep Google AdSense script loaded in `app/layout.tsx`; preserve light and dark theme toggle support (`next-themes`).
- Canonical terminology from `GLOSSARY.md` applies across all copy: User, Tree, Tree Milestone, Tree Evidence, Tree Verification, Verification Quorum, Tree Report, Ecosystem Points, Policing Points, Reward Epoch, Epoch Share, Local Bounty, Revenue Pot, Mara Assistant, Tree Recommendation, and the read-only Points Exchange archive.
- Confirmed Phase 1 content fixes: update `content/roadmap.mdx` from Testnet to Mainnet; replace the "Coming Soon" Open Source button on `/donate` with a working link to `https://github.com/KunJon-analytics/mitimara`; remove the scrolling top ticker banner on `/` and surface live Mainnet proof cleanly; keep Pi Subscribe & Donate payment buttons functional while keeping unfinished Subscription Tiers and Testimonials omitted.
- Explicitly undecided / out of scope for Phase 1: `/app/*` workspace redesign (Phase 2); Subscription Tiers pricing grid and community testimonials (omitted until real verified content exists).

## Brand Commitments
- Product name: **MitiMara** (from Swahili *miti* = trees, *mara* = era/time).
- Existing tree emblem logo (`components/common/brand-logo.tsx`, `public/logo.svg`, `public/logo.png`) must be preserved.
- Light and dark mode support must both be preserved.
- Anti-goals: no generic speculative crypto/Web3 hype; no vague corporate eco-charity abstraction that hides the 2-of-3 Verification Quorum and Pi reward mechanics; no heavy desktop-first layouts that feel sluggish or cramped inside Pi Browser on mobile; no fabricated testimonials, "Coming Soon" dead controls, or stale Testnet copy.

## Evidence on Hand
- Live database queries (`lib/queries/stats.ts`): `getSiteStats()` (Active Users, Trees Planted, Tree Verifications, total Revenue Pot Pi balance, open public Revenue Pots) and `getPublicOpenPots()` (pot names, balances, revenue fractions).
- Configured geographic footprint: `ACTIVE_COUNTRIES` (`29`, in `config/site.ts`).
- Published domain rules (`config/rules.ts`): 10-point starter reserve; 5 operational points to plant, 3 to local verify, 2 for jury verify, 2 for AI Tree Recommendations, 5 to create a Local Bounty; 2 km verifier discovery and 150 m physical check; 2-of-3 local quorum escalating after 7 days to a 3-of-5 Steward Jury with 10% honeypot audits and 3 pairwise verifications per 30 days; 3-member Dispute Panel with 72-hour timeout and 5 Pi high-value Admin threshold; 70/5/5/20 Revenue Pot splits; 28-day Reward Epochs releasing up to 25% of each active pool (0.40 Pi minimum active pot), 0.01 Pi minimum claim with dust rollover, 90-day claim expiry, 0.005 / 0.02 / 0.01 Pi per-share caps, 10% WORK concentration cap at 10+ earners; share weights 30/35/35 plus 8 local verify, 3 jury/honeypot, 10 policing report, 3 dispute panel, 10/5 verified referral activation; Survival Escrow 10% deposit fee plus 30%/35%/35% tranches unlocking at end date, +120 days, and +410 days with empty-tranche sweep; 1 Pi Supporter perk +100 operational points, 30 days status, and 3 free AI recommendations with zero Epoch shares; 1 Policing Point stake (+2 reward on valid report).
- Public Pi Explorer wallet link (`env.PI_EXPLORER_LINK` + `env.NEXT_PUBLIC_WALLET_ADDRESS`), live public trees explorer (`/app/trees`), open-source repository (`https://github.com/KunJon-analytics/mitimara`), and 8 published MDX blog articles in `content/blog/` plus `content/about.mdx`, `content/roadmap.mdx`, and `content/legal/*`.
- Existing brand & OG assets in `public/logo.svg`, `public/logo.png`, `public/logo-green.png`, and `public/assets/og/*`.
- Absences NOT to fabricate: no verified community testimonials, no third-party security audit certificate, no finalized subscription tier matrix.

## Product Principles
- **Proof over slogans:** Lead with real live counts, Revenue Pot allocations, and the concrete 2-of-3 Verification Quorum instead of generic green promises.
- **Pi Browser mobile-first ergonomics:** Design for fast, one-handed clarity on mobile phones inside Pi Browser first, scaling cleanly to desktop without clutter.
- **Transparent mechanics, zero hype:** Communicate Ecosystem Points, Policing Points, and Pi payouts plainly using `GLOSSARY.md` terms—grounded reforestation, never speculative token marketing.
- **Zero dead ends or placeholder claims:** Every visible action must work and every claim must match live Mainnet reality.

## Accessibility & Inclusion
Must remain fast, legible, and usable on mid-range mobile devices inside Pi Browser as well as desktop browsers, across both light and dark color schemes, with semantic HTML, keyboard focus visibility, and reduced-motion support.
