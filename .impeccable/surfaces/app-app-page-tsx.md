---
version: 1
slug: "app-app-page-tsx"
primary_target: "app/app/page.tsx"
related_targets: ["app/app/(geo-needed)/trees/page.tsx","app/app/(geo-needed)/plant-tree/page.tsx","app/app/(geo-needed)/verify-tree/page.tsx","app/app/(geo-needed)/local-bounty/page.tsx","app/app/rewards/page.tsx"]
---

# MitiMara `/app/*` Workspace Surface Brief

- **Scope:** Authenticated workspace — Dashboard (`/app`), Trees Map (`/app/trees`), Plant Tree (`/app/plant-tree`), Verify Tree (`/app/verify-tree`), Tree Detail & Evidence (`/app/tree/[treeId]`), Tree Report (`/app/tree/[treeId]/report`), My Trees (`/app/my-trees`), Local Bounties (`/app/local-bounty/**`), Rewards & Bounty Claims (`/app/rewards/**`), Legacy Points Exchange Archive (`/app/exchange/ecosystem/**`), Tree Recommendations (`/app/my-recommendations`, `/app/recommended-tree/[id]`), Referrals & Invite (`/app/referrals`, `/app/invite`), Appearance (`/app/settings/appearance`), Admin (`/app/reports/[id]`, `/app/admin/users/[id]/reward`), and shared Mara/Auth/Payment/Map components.
- **Mode:** Operate (with Read support for guides, Tree Evidence, and detail records).
- **Audience & Job:** Pi Browser mobile users (often outdoors) and desktop sponsors/admins completing core field and economic actions: plant a Tree, attach Tree Evidence & code, verify nearby Trees within 2 km / 150 m, explore the Trees Map, fund/join Local Bounties, claim 28-day/tranche rewards, and manage Tree Reports.
- **Proof:** Live DB queries, `config/rules.ts` stakes/rewards/cooldowns, live GPS coordinates, real MapLibre + OpenFreeMap tiles, and Pi Mainnet settlement status.
- **Constraints:** UI/UX and client-state migration only; zero Prisma/API/server-action/`lib/payments/*` logic changes; zero `package.json`/`pnpm-lock.yaml` changes; canonical `GLOSSARY.md` terms; strict Light/Dark separation; zero emoji icons; zero shadows/glassmorphism; preserve `overlay-overflow.test.ts` scroll safeguards.

## Direction contract

- **THESIS:** Botanical Monograph Operate brings the same clear Herbarium Warmth (Light) and Deep Canopy Night (Dark) palette into a calm, high-clarity field console for mobile Pi Browser and desktop, refusing forced-dark chrome, all-caps condensed UI labels, and hand-rolled widgets.
- **OWN-WORLD:** Identical unified semantic CSS tokens (`:root` / `.dark`), sentence-case `Barlow` UI typography with `tabular-nums` (zero condensed display caps on controls or tables), `8px` shadcn controls and `12px` hairline-bordered cards, AA+ semantic status badges, and a flat `bg-pi`-marked 2-of-3 Verification Quorum strip.
- **STORY:** A signed-in Pioneer sees live operational points and field status at a glance, reaches any workflow in one tap (adaptive 5-tab mobile dock or sticky desktop sidebar), plants or verifies trees within 150 m with clear recovery states, and claims 28-day or local bounty Pi payouts confidently.
- **FIRST VIEWPORT:** Adaptive Light/Dark sticky top bar (`BrandName`, live points pill, `ModeToggle`, `UserNav`), desktop sticky sidebar or mobile 5-tab bottom dock, and native-scrolling main canvas opening with sentence-case `PageHeader`, concise `MetricTile` stats, and scannable `Plant a Tree` / `Verify a Tree` actions above the fold.
- **FORM:** Botanical Monograph Operate extending public Botanical Monograph (`botanical-monograph`), `seed:f21daca38fd942a8`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
