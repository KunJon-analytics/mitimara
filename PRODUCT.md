# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Three equal primary audiences on mobile and desktop:
1. **Everyday Planters & Farmers** opening MitiMara inside Pi Browser on mobile to log real trees, take clear check-in photos as they grow, and earn Pi rewards.
2. **Nearby Verifiers (Pi Pioneers)** walking to check trees within 2 km with a fresh photo from within 50 m (up to 100 m when GPS accuracy is worse than 25 m) to earn Pi rewards and keep records honest.
3. **Pi Donors & Local Sponsors** funding open Pi pools or city/community tree drives where every tree pin, photo, and payout pool stays public.

Depth-layer readers (auditors, Pi Core / Directory reviewers, Stewards, and power users) consult `/docs/*` and ask Mara AI technical questions.

## Product Purpose
MitiMara connects real-world tree planting to nearby peer checks and Pi Network rewards — live on Pi Mainnet, with active country counts rendered live from the map database (`getSiteStats().activeCountries`). Everyday visitors grasp the three ways to participate within five seconds (**Plant Trees**, **Verify Nearby**, **Fund Real Growth**). Behind the plain-English front door, Release 1 (three-stage verification, 2 km discovery, 50 m physical presence (100 m when GPS accuracy is worse than 25 m), 2-of-3 local quorum, 7-day blind 3-of-5 Steward Jury fallback), Release 2 (28-day Reward Epochs, open 70/5/5/20 Revenue Pots, Survival Escrow Local Bounties, operational-only Ecosystem Points, and non-dilutive 1 Pi Supporter perks), and Release 3 (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, privacy-safe Res-9 GeoJSON audit packs, and embeddable Verified Impact Widgets; Pi.Ads rewarded credits remain flag-off pending Pi Core Team approval) are fully documented in `/docs/*` and indexed into the public Mara AI assistant.

## Positioning
MitiMara is Pi's KYC'd-Pioneer, H3-indexed proof and environmental-action network, anchored live in the Living Grid and survival-escrowed tree network. Guardrail: **Pi KYC proves personhood, not honesty or proximity** — every physical claim still requires locked GPS coordinates, live photo or video evidence, 50 m standard / 100 m adaptive nearby checks, 2-of-3 local quorum (7-day fallback to a blind 3-of-5 Steward Jury), 10% honeypots, collusion checks, and Trust Score stakes.

Real trees, nearby photo checks, and open Pi pools — explained plainly so a farmer, neighbor, or donor understands it immediately, with exact rules, math, and anti-fraud protections openly auditable in `/docs/*` and live telemetry pages.

Live on Pi Mainnet today: tree planting, nearby verification, 28-day Reward Epochs, Survival Escrow Local Bounties, Adopt-a-Tree, Adopt-a-Hex, and Persistent Sponsor Groves with Res-9 GeoJSON audit packs and Verified Impact Widgets. Planned roadmap (not live yet): weekly care tasks (dry-season watering and damage checks), hex leagues, followed-hex alerts, sponsor analytics, non-extractive achievement badges, and multi-mission expansion beyond trees (waste, water, and cleanup missions) once neighborhood hex density is proven.

## Operating Context
Live on Pi Mainnet (repo branches: `develop` for testnet/integration, `main` for mainnet). Primarily used inside mobile Pi Browser; public marketing, `/trees`, `/donate`, `/revenue-pots`, `/blog`, `/docs`, and protected public Mara AI work on ordinary mobile and desktop browsers (with Pi Sign-In OAuth for external sign-in). Community channels run on Telegram (`https://t.me/mitimara_pi`), X (`@MitimaraPi`), and GitHub (`https://github.com/KunJon-analytics/mitimara`).

## Capabilities and Constraints
- Next.js 16 (App Router), Tailwind CSS v4, shadcn/ui, Prisma/Neon, Inngest, MapLibre GL + OpenFreeMap, Pi SDK, AI SDK, Pinecone, Vercel Firewall WAF + BotID (`botid`). Package manager: `pnpm` only.
- Wave 1 covers public marketing (`/`, `/donate`, `/revenue-pots`, `/trees`, `/about`, `/roadmap`, `/blog`, `/blog/[slug]`), new public reference docs (`/docs`, `/docs/[slug]`), protected public Mara AI (`POST /api/ai-chat` + `ChatSupport`), and the repo-first knowledge compiler (`pnpm ai:reindex`). Wave 2 covers `/app/*` plain-English polish, expanded `content/mara/` app help docs, and new targeted blog guides.
- Hard constraints: zero Prisma schema/migration changes and zero `lib/payments/*` settlement changes; keep Google AdSense script loaded in `app/layout.tsx`; preserve light and dark theme toggle (`next-themes`); preserve `DESIGN.md` tokens and rules.
- Copy rule: plain everyday language on Layer 1 pages, blogs, and default Mara answers; canonical `GLOSSARY.md` precision and exact `config/rules.ts` numbers in `/docs/*` and technical Mara responses.
- Mainnet accuracy: Release 1, Release 2, and Release 3 are live on Pi Mainnet (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, Res-9 GeoJSON audit packs, and Verified Impact Widgets; rewarded `Pi.Ads` credits stay flag-off pending Pi Core Team approval); remove stale Testnet cutover notices, legacy Points Exchange conversion claims, and misleading donation-to-points previews; remove unused placeholder testimonials.
- Roadmap boundary: weekly care tasks, hex leagues, followed-hex alerts, sponsor analytics, and waste/water/cleanup missions are planned roadmap items and must never be described as live.

## Brand Commitments
- Product name: **MitiMara** (from Swahili *miti* = trees, *mara* = era/time).
- Existing tree emblem logo (`components/common/brand-logo.tsx`, `public/logo.svg`, `public/logo.png`) preserved.
- Light and dark mode support preserved.
- Anti-goals: no speculative crypto/Web3 hype; no whitepaper jargon on the front door; no fabricated testimonials, dead "Coming Soon" buttons, stale Testnet copy, roadmap missions claimed as live, Unicode emoji UI icons, or eyebrows/kickers above headings.

## Evidence on Hand
- Live DB queries (`lib/queries/stats.ts`): `getSiteStats()`, `getPublicOpenPots()`, `getActiveRewardEpoch()`, `getRecentVerifiedTrees()`.
- Static config (`config/site.ts`, `config/rules.ts`): every live verification, Trust Tier, operational point, Reward Epoch, Survival Escrow, Supporter, Adopt-a-Tree, Adopt-a-Hex, Sponsor Grove, and Policing constant. Active country count is read live from the database via `getSiteStats().activeCountries` (no hardcoded country constant).
- Public Pi Explorer wallet link (`env.PI_EXPLORER_LINK` + `env.NEXT_PUBLIC_WALLET_ADDRESS`), live public trees explorer (`/trees`), GitHub repository, 9 MDX blog articles (retaining existing slugs), 5 technical reference docs (`/docs/*`), and Mara AI compiled from repo sources.
- Absences NOT to fabricate: no verified community testimonials, no third-party security audit certificate, no finalized multi-tier subscription grid.

## Product Principles
- **Plain front door, exact back room:** Farmers and donors understand the site in five seconds; auditors get every exact number in `/docs/*`.
- **Proof over slogans:** Lead with real live counts, open Pi pool splits, and nearby photo verification.
- **Pi Browser mobile-first ergonomics:** Fast, legible, one-handed clarity on mid-range mobile devices in both light and dark modes.
- **Zero dead ends or placeholder claims:** Every visible control works and every claim matches live Pi Mainnet reality.

## Accessibility & Inclusion
Must remain fast, legible, and usable on mid-range mobile devices inside Pi Browser as well as desktop browsers, across light and dark color schemes, with semantic HTML, keyboard focus visibility, and reduced-motion support.
