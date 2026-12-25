---
version: 1
slug: "app-app-page-tsx"
primary_target: "app/app/page.tsx"
related_targets: ["app/app/(geo-needed)/trees/page.tsx","app/app/(geo-needed)/plant-tree/page.tsx","app/app/(geo-needed)/verify-tree/page.tsx","app/app/(geo-needed)/local-bounty/page.tsx","app/app/rewards/page.tsx"]
---

# MitiMara `/app/*` Workspace Surface Brief

- **Scope:** Phase 2 authenticated workspace — Dashboard (`/app`), Trees Map (`/app/trees`), Plant Tree (`/app/plant-tree`), Verify Tree (`/app/verify-tree`), Tree Detail & Evidence (`/app/tree/[treeId]`), Tree Report (`/app/tree/[treeId]/report`), My Trees (`/app/my-trees`), Local Bounties (`/app/local-bounty/**`), Rewards & Bounty Claims (`/app/rewards/**`), Points Exchange (`/app/exchange/ecosystem/**`), Tree Recommendations (`/app/my-recommendations`, `/app/recommended-tree/[id]`), Referrals & Invite (`/app/referrals`, `/app/invite`), Settings Appearance (`/app/settings/appearance`), Admin (`/app/reports/[id]`, `/app/admin/users/[id]/reward`), Mara Assistant, and shared Auth/Payment/Map components.
- **Mode:** Operate (with Read support for guides, Tree Evidence, and detail records).
- **Audience & Job:** Pi Browser mobile users (often outdoors) and desktop sponsors/admins completing core field and economic actions: plant a Tree, attach Tree Evidence & code, verify nearby Trees within 2 km, explore the Trees Map, fund/join Local Bounties, claim rewards, exchange Ecosystem Points for Pi, and manage Tree Reports.
- **Proof:** Real live database queries, `config/rules.ts` stakes/rewards/cooldowns, live GPS coordinates, real MapLibre + OpenFreeMap tiles, and Pi Mainnet settlement status.
- **Constraints:** UI/UX and client-state fixes only; keep backend API routes, Prisma schema/queries, server action contracts, Pi payment metadata/callbacks, and Phase 1 public routes untouched; canonical `GLOSSARY.md` terms; light + dark mode; zero emoji icons; zero shadows/glassmorphism.

## Direction contract

- **THESIS:** MitiMara's `/app/*` workspace is a **Calibrated Depot Operate** field console extending Phase 1's Backlit Depot Destination Blind into high-clarity daily operation—pairing flat architectural duck-cloth surfaces and restrained semantic verification states with unambiguous one-handed mobile Pi Browser workflows, refusing generic SaaS drop-shadow cards, decorative clutter, and buried icon-only controls.
- **OWN-WORLD:** Bottle green (`#0e3a2e` / `#09271f` / `#144a3b`), chrome yellow (`#ffd200` / `#0b2d23`), bleached calico (`#f2efe6` / `#faf8f3` / `#e7e2d4` light; `#09221b` / `#0e3a2e` dark), restrained semantic emerald/amber/brick-red/teal state indicators, `Barlow Condensed` uppercase headings and tabular telemetry numerals paired with crisp `Barlow` body/forms/tables, strict flat `0–2px` borders, zero shadows, zero blur, and zero decorative eyelet rails or skewed form buttons.
- **STORY:** A signed-in User lands on live balances and clear stake-to-reward field actions, reaches any route in one tap (5-tab mobile bottom dock or compact desktop left sidebar), inspects Tree Evidence and 2-of-3 Verification Quorum progress inline without hunting through pulsing icons, and recovers cleanly from missing GPS, low points, loading, error, or logged-out states.
- **FIRST VIEWPORT:** Sticky deep bottle-green top bar (`BrandName` + live Ecosystem Points pill + theme toggle + accessible `UserNav`), desktop sticky left sidebar (hidden below `lg`) or 5-tab mobile bottom dock (`Home`, `Trees`, `Plant`, `Verify`, `Bounties`), and native-scrolling main column opening with the page heading, key live metrics or stalled 2-of-3 quorum readout, and primary working action above the fold.
- **FORM:** Calibrated Depot Operate extending Phase 1 Depot Blind; seed: none (pinned) "Calibrated Depot Operate — Keep bottle-green/chrome-yellow/calico palette, flat 0-2px architectural edges (no shadows/glass), Barlow Condensed headings/metrics, and Barlow UI copy; drop decorative eyelet rails and -10deg button skew on dense app forms/tables; add restrained semantic status colors for verified/pending/fake states."
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
