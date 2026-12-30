---
version: 1
slug: "app-marketing-page-tsx"
primary_target: "app/(marketing)/page.tsx"
related_targets: ["app/(marketing)/layout.tsx","app/(marketing)/loading.tsx","app/(marketing)/donate/page.tsx","app/(marketing)/revenue-pots/page.tsx","app/(marketing)/trees/page.tsx","app/(marketing)/trees/[treeId]/page.tsx","app/(marketing)/blog/page.tsx","app/(marketing)/docs/page.tsx","app/(content)/layout.tsx","app/(content)/[slug]/page.tsx","app/(content)/blog/[slug]/page.tsx","app/(content)/docs/[slug]/page.tsx","app/(content)/legal/[slug]/page.tsx","app/signin/callback/page.tsx","app/not-found.tsx","app/global-error.tsx"]
---

# MitiMara Public Site Surface Brief

- **Scope:** All public marketing, content, and system UI surfaces — Homepage (`/`, `app/(marketing)/page.tsx`), marketing layout & loading (`app/(marketing)/layout.tsx`, `app/(marketing)/loading.tsx`), Donate (`/donate`), Open Pi Pools (`/revenue-pots`), Live Trees (`/trees`, `/trees/[treeId]`), Guides (`/blog`, `/blog/[slug]`), Technical Docs (`/docs`, `/docs/[slug]`), Content pages (`/about`, `/roadmap` via `app/(content)/[slug]/page.tsx`), Legal (`/legal/[slug]`), content layout (`app/(content)/layout.tsx`), Pi Sign-In callback (`/signin/callback`), `app/not-found.tsx`, and `app/global-error.tsx`. *(Pure server redirects `app/(redirect)/telegram/page.tsx` and `app/(redirect)/twitter/page.tsx` render no UI.)*
- **Mode:** Persuade (with Read mode for `/blog/*`, `/docs/*`, `/about`, `/roadmap`, and `/legal/*`).
- **Audience & Job:** Equal three-pillar front door for Everyday Planters & Farmers, Nearby Verifiers (Pi Pioneers), and Pi Donors & Local Sponsors — plus auditors/reviewers reading `/docs/*`. Understand the three ways to participate in five seconds and act immediately on mobile Pi Browser or desktop.
- **Proof:** Live DB queries (`getSiteStats`, `getPublicOpenPots`, `getActiveRewardEpoch`, `getRecentVerifiedTrees`), `ACTIVE_COUNTRIES = 29`, exact `config/rules.ts` parameters in `/docs/*`, and real tree photos/GPS pins.
- **Constraints:** Zero Prisma/migration changes, zero `lib/payments/*` settlement changes, zero `package.json`/`pnpm-lock.yaml` changes, 100% URL preservation, keep Google AdSense in `app/(content)/layout.tsx`, preserve `public/logo.svg` emblem via CSS mask, plain English on Layer 1 / exact math in `/docs/*`, strict Light/Dark separation, zero eyebrows above headings, zero fabricated claims/testimonials, zero emoji UI icons.

## Direction contract

- **THESIS:** Botanical Monograph replaces the dark transit-blind costume with a warm editorial herbarium-and-ledger surface where real tree survival and open Pi pools lead immediately, refusing both dark-locked crypto templates and generic SaaS card grids.
- **OWN-WORLD:** Warm parchment light (`#F8F5EE` / `#FFFFFF` / `#174B36` moss / `#9A5B13` Pi ochre) and deep obsidian-loam dark (`#101311` / `#181D1A` / `#52D18A` lichen / `#F2B84B` honey gold), `Source Serif 4` editorial display paired with `Barlow` UI and `tabular-nums`, `8px–16px` hairline-bordered shadcn cards, and one committed deep-canopy 3-stage growth-ring panel.
- **STORY:** A farmer, neighbor, or Pi donor understands all three ways to participate within five seconds, sees live Mainnet counts, 2-of-3 quorum proof, and 70/5/5/20 pool splits immediately, and opens Pi Browser, explores `/trees`, or funds Pi pools with one click.
- **FIRST VIEWPORT:** Adaptive sticky masthead (5 links: `Trees`, `Pi Pools`, `Donate`, `Guides`, `Docs`, Light/Dark toggle, `Open App`) over sentence-case serif `<h1>` (`Plant trees. Verify nearby. Fund real growth.`), primary/secondary CTAs, inline Mainnet proof line, and an asymmetric 12-column Bento showcase (tall deep-canopy 3-stage Growth Rings card beside Open Pi Pools, 2-of-3 Neighbor Quorum, and 3-pillar index).
- **FORM:** Botanical Monograph (Round 2 `IMPECCABLE’S PICK`, `botanical-monograph`), `seed:f21daca38fd942a8`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
