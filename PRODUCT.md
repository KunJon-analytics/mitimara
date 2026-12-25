# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary users are Pi Network users opening MitiMara inside Pi Browser on mobile phones (often outdoors or on mobile connections) to plant geotagged trees, physically verify nearby plantings, earn Ecosystem Points, exchange points for Pi, or join Local Bounties. Secondary audiences are Pi donors and Local Bounty sponsors funding transparent Revenue Pots, and broader web visitors evaluating MitiMara's reforestation impact and guides before opening Pi Browser.

## Product Purpose
MitiMara connects real-world tree planting to peer-verified proof and Pi Network rewards on live Pi Mainnet. Users stake Ecosystem Points to submit planted trees with geotagged photo or video Tree Evidence and unique tree codes; nearby Users within 2 km submit Tree Verifications toward a 2-of-3 Verification Quorum; verified contributions earn Ecosystem Points exchangeable for Pi from publicly auditable Revenue Pots, while Policing Points reward community reporting of fraudulent trees. Success for the public site means a Pi Browser visitor understands the verification and reward mechanism within seconds, trusts the live impact data and Revenue Pot transparency, and takes a working action (sign in via Pi Browser, explore verified trees, or donate Pi).

## Positioning
Geolocation-bounded physical peer verification (2 km verifier radius, strict 2-of-3 Verification Quorum, unique tree code) paired with a dual-point accountability economy (Ecosystem Points + Policing Points) and live, publicly visible Pi Revenue Pots—distinguishing MitiMara from both speculative Web3/crypto projects and opaque corporate eco-charities.

## Operating Context
Live on Pi Mainnet (repo branches: `develop` for testnet, `main` for mainnet). Primarily experienced inside the mobile Pi Browser app; public marketing, donation, revenue-pot, blog, and documentation pages are also visited on standard mobile and desktop browsers. Community channels run on Telegram (`https://t.me/mitimara_pi`), X (`@MitimaraPi`), and GitHub (`https://github.com/KunJon-analytics/mitimara`).

## Capabilities and Constraints
- Existing Next.js 16 (App Router), Tailwind CSS v4, shadcn/ui, Prisma/Neon, Inngest, MapLibre GL + OpenFreeMap, Pi SDK, and AI SDK codebase (`pnpm` only).
- Redesign Phase 1 covers the public site only: Home (`/`), Donate (`/donate`), Revenue Pots (`/revenue-pots`), Blog (`/blog`, `/blog/[slug]`), About (`/about`), Roadmap (`/roadmap`), Legal (`/legal/terms`, `/legal/privacy`), and shared marketing navigation/footer. The authenticated `/app/*` workspace is deferred to Phase 2.
- Hard technical constraints: UI/UX redesign only—backend routes, Prisma schema/migrations, Pi payment settlement, and Pi auth/session flows remain untouched; keep Google AdSense script loaded in `app/layout.tsx`; preserve light and dark theme toggle support (`next-themes`).
- Canonical terminology from `GLOSSARY.md` applies across all copy: User, Tree, Tree Evidence, Tree Verification, Verification Quorum, Tree Report, Ecosystem Points, Policing Points, Local Bounty, Revenue Pot, Points Exchange, Mara Assistant, Tree Recommendation.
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
- Published domain rules (`config/rules.ts`): 5 Ecosystem Points stake to plant (30 pts reward on verification), 3 pts stake to verify (6 pts reward), 2 km max verifier distance, 2-of-3 Verification Quorum, 100 Ecosystem Points / ~9 trees per Pi, 28-day exchange cooldown, 1 Policing Point stake (+2 reward on valid report).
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
