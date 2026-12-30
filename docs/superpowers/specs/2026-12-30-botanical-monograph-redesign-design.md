# Botanical Monograph Redesign — Design Spec & 4-Slice Migration Plan

**Date:** 2026-12-30  
**Branch:** `feat/botanical-monograph-redesign` (off `develop` at `dcc7f49`)  
**Chosen Direction:** **Botanical Monograph** (`botanical-monograph`, Round 2 `IMPECCABLE’S PICK`, `seed:f21daca38fd942a8`)  
**Scope:** All 39 Next.js App Router pages, shared UI primitives, marketing/content layouts, map & tree explorer, Mara AI chat, `/app/*` workspace, and OG image templates.

---

## 1. Intent & Why

A local read-only Impeccable audit (`impeccable detect --json app components`, static token/shadcn inventory, marketing review against `.agents/product-marketing.md` v4, and existing `.impeccable/review/` desktop/mobile captures) scored the incumbent UI **11/20 (Acceptable — systemic drift & theme fracture)** with **0 P0, 6 P1, 5 P2, and 2 P3** issues:

- **Broken Light/Dark separation (P1):** Light mode locks headers, footers, mobile dock, chat header, live telemetry, open pools, and donation cards to dark `#09271f`/`#0e3a2e` green; dark mode keeps heroes and `RecentVerifiedTrees` locked to bright `#f2efe6` calico white ("Rank-by-Inversion").
- **Dual competing token systems (P1):** `.depot-surface` (public) and `.depot-operate` (`/app/*`) create **552 `depot-*` references across 57 files**, **299 hardcoded hexes across 47 files**, and **163 manual `dark:` overrides across 33 files**.
- **Global `0.01ms` `prefers-reduced-motion` kill switch (P1):** Wildcard CSS rule strips purposeful state-change transitions and loading feedback instead of providing calm alternatives.
- **Phone-first CRO dilution & duplicated journey content (P1):** Three stacked full-width skewed buttons push proof off the first phone screen while the 3-pillar summary is hidden below `lg`; `HowItWorks` prints all four stages twice (rolling window + full 4-column list underneath).
- **Excess mobile payload (P1):** `app/layout.tsx` loads 3 Google Fonts (`Geist`, `Barlow`, `Barlow Condensed`) even though `Geist` is overridden everywhere; `BrandLogo` inlines ~22 KB of traced SVG paths 2–3× per SSR HTML response (~45–65 KB wasted per page).
- **Shadcn primitive drift (P1):** Mixed `rounded-none`/`sm`/`md`/`lg`, mismatched heights (`h-9` inputs/selects/tabs vs `h-10` buttons), legacy drop shadows on `Select`/`DropdownMenu`/`Tabs`, manual `dark:` classes on `Alert`, missing `DropdownMenuGroup` in `ModeToggle`, and hand-rolled empty/callout/skeleton divs.
- **All-caps condensed display type in Operate UI (P1):** `Barlow Condensed uppercase` across dashboard titles, cards, empty states, and section labels slows word-shape recognition for mobile and ESL planters.
- **Additional P2/P3 defects:** 80-SVG `DepotEyeletRail` eating `28px` of mobile width; 5× `animate-bounce` hits in legacy `app/(marketing)/loading.tsx`; overshoot curve in `app/globals.css:444`; duplicated `variant="public" | "operate"` forks in `TreeExplorerCard` and `TreesFilters*`; sub-`12px` micro-text (`10px`/`11px`/`0.8rem`); split `/donate` preset list vs custom card; 10× legacy `Cal` font hits in `app/api/og/*`; 18 hardcoded hexes in `/app/settings/appearance`; 273 `space-x/y-*` utilities across 87 files.

This redesign replaces the depot transit-blind costume with **Botanical Monograph** — an editorial, tactile, clearly separated Light/Dark design system grounded in reusable shadcn/ui components, semantic theme tokens, crisp CRO, and low-bandwidth mobile Pi Browser ergonomics.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Clear Light/Dark theme separation:** Every surface (headers, footers, mobile 5-tab dock, drawers, sheets, dialogs, telemetry, forms, Mara AI) adapts cleanly between *Herbarium Warmth* (Light) and *Deep Canopy Night* (Dark).
- **One unified semantic token system:** `:root` and `.dark` in `app/globals.css` drive all 39 routes identically (zero hardcoded hexes in components, zero manual `dark:` color overrides, zero `public` vs `operate` style forks).
- **100% reusable shadcn/ui composition:** Uniform radii, matched control heights (`h-10` desktop / `min-h-11` mobile touch), `gap-*` / `size-*`, full `Alert`/`Badge`/`Empty`/`Field`/`SegmentedControl`/`Skeleton`/`Tabs` composition.
- **Phone-first CRO & clean IA:** Five-second 3-pillar clarity, visible Mainnet proof on mobile, non-duplicated interactive `HowItWorks`, unified `/donate` flow, and 5-link top navigation.
- **1 GB internet data budget discipline:** Zero new npm installs; 2 lean Google Font families (`Source Serif 4` + `Barlow`, retiring `Barlow Condensed` and unused `Geist`); `BrandLogo` served via cached `public/logo.svg` CSS mask; offline `tsc`/`lint`/`test`/`impeccable detect` verification first.

### Non-Goals & Hard Constraints
- Zero Prisma schema or migration changes (`prisma/` untouched).
- Zero `lib/payments/*` settlement or server-action contract changes.
- Zero `package.json` or `pnpm-lock.yaml` dependency changes (reuse already-installed Radix UI, `vaul`, `sonner`, `lucide-react`, `cva`, Tailwind v4, `next/font/google`).
- Preserve **100% of existing URLs** (zero redirects or SEO loss).
- Keep the Google AdSense script in `app/(content)/layout.tsx`.
- Preserve the official MitiMara tree emblem (`public/logo.svg`) via CSS `mask-image`.
- Preserve all scroll/overflow safeguards asserted in `components/ui/__tests__/overlay-overflow.test.ts`.
- Keep **two-layer copy discipline**: plain everyday English on Layer 1 pages, blogs, and default Mara answers; canonical `GLOSSARY.md` precision and exact `config/rules.ts` numbers in `/docs/*` and technical Mara responses.
- Keep `.env*` files untouched.

### Anti-Goals
- No eyebrows, kickers, or pill badges above `<h1>` or section headings.
- No fabricated testimonials, fake metrics, unverified audit claims, or dead "Coming Soon" buttons.
- No Unicode emoji as UI icons (use `lucide-react` consistently).
- No gradient text, translucent glassmorphism, or soft drop shadows on flat hairline cards/menus.
- No forced dark chrome in Light mode or blinding white heroes in Dark mode.
- No AI copy tells (*"it's not X, it's Y"*, *"no X, no Y, no Z"*, hype adjectives like *revolutionary/seamless/unlock/empower*).

---

## 3. Approaches Considered & Decision Rationale

Two local HTML sketch rounds (`0` image downloads, `0` external font requests) were served via `impeccable serve-question`:

### Round 1 — Minimal Candidates
- **Field Ledger** *(assigned)*: Alabaster paper / obsidian pine, `Geist`, crisp `6px/10px` radii.
- **Botanical Paper** *(pick)*: Warm linen / volcanic earth, `Barlow`, soft `8px/12px` radii.
- **Calibrated MitiMara** *(grounded)*: Pure daylight white / deep forest night keeping bottle green + chrome yellow (`Barlow`, `4px/6px` radii).
- *User feedback:* Re-rolled with steer **"these are too minimal. make it a bit interesting."**

### Round 2 — Bolder, Structurally Distinct Candidates (`seed:f21daca38fd942a8`)
- **Topographic Atlas** *(assigned)*: Full-bleed contour linework, GPS coordinate tag, inline SVG 2 km / 150 m verification radar, horizontal 5-part ledger strip (*Survey Daylight* vs *Night Radar*).
- **Botanical Monograph** *(pick — **Selected**)*: Editorial serif display paired with an asymmetric 12-column bento grid anchored by one committed deep-canopy **3-stage tree growth-ring** card (*Herbarium Warmth* vs *Deep Canopy Night*).
- **Civic Ledger** *(grounded)*: Exposed 12-column Swiss 1px hairline grid with Pi-gold telemetry rail and clickable 4-step quorum strip (*Daylight Ledger* vs *Carbon Pine*).
- All 6 dealt non-minimal catalog challengers (jackfield, drum machine, curved-crease shell, 16mm film, torn poster hoarding, code cascade) were declined for clashing with Light/Dark separation, environmental trust, and shadcn/mobile ergonomics; their durable disciplines (stroke-encoded state, horizontal step rhythm, curved arc geometry, evidence-paired numerals, layered depth, crisp dark-mode focal clarity) informed the comparison.

**Decision:** The user selected **Botanical Monograph** and explicitly confirmed **all prior decisions carry forward** (strict Light/Dark separation, unified semantic tokens, reusable shadcn/ui components, CRO/copy/IA choices, zero new deps / 1 GB budget, and 4-slice migration).

---

## 4. Botanical Monograph Design System Contract

### 4.1 Semantic Color Tokens (`app/globals.css`)

| CSS Variable | Light (*Herbarium Warmth*) | Hex Approx | Dark (*Deep Canopy Night*) | Hex Approx | Purpose / Contrast Notes |
|---|---|---|---|---|---|
| `--background` | `42 38% 95%` | `#F8F5EE` | `140 8% 7%` | `#101311` | Global page canvas, headers, footers, dock |
| `--foreground` | `120 7% 11%` | `#1A1E1A` | `42 29% 94%` | `#F4F1EA` | Primary text (>14:1 on Light & Dark canvas) |
| `--card` | `0 0% 100%` | `#FFFFFF` | `144 9% 10%` | `#181D1A` | Elevated bento/UI cards & form controls |
| `--card-foreground` | `120 7% 11%` | `#1A1E1A` | `42 29% 94%` | `#F4F1EA` | Card body & heading ink |
| `--popover` | `0 0% 100%` | `#FFFFFF` | `140 9% 13%` | `#1E2420` | Dropdown, popover, select surfaces |
| `--popover-foreground` | `120 7% 11%` | `#1A1E1A` | `42 29% 94%` | `#F4F1EA` | Overlay ink |
| `--primary` | `156 53% 19%` | `#174B36` | `146 58% 57%` | `#52D18A` | Primary CTA & active nav/focus accent |
| `--primary-foreground` | `45 44% 96%` | `#FAF8F2` | `149 61% 8%` | `#082114` | Primary button ink (~9.5:1 Light, ~9.2:1 Dark) |
| `--secondary` | `46 27% 91%` | `#EFECE2` | `146 10% 14%` | `#212824` | Soft subtle chips, sidebar rails, alternate bands |
| `--secondary-foreground` | `120 7% 11%` | `#1A1E1A` | `42 29% 94%` | `#F4F1EA` | Secondary text |
| `--muted` | `46 27% 91%` | `#EFECE2` | `146 10% 14%` | `#212824` | Skeletons, tracks, recessed wells |
| `--muted-foreground` | `127 5% 34%` | `#535C54` | `127 5% 64%` | `#9DA69E` | Supporting prose (>=5.9:1 Light, >=6.6:1 Dark) |
| `--accent` | `44 26% 86%` | `#E6E1D3` | `147 10% 17%` | `#27302B` | Hover & subtle active states |
| `--accent-foreground` | `120 7% 11%` | `#1A1E1A` | `42 29% 94%` | `#F4F1EA` | Hover ink |
| `--border` | `43 22% 85%` | `#E2DDD0` | `143 9% 18%` | `#2B332E` | Crisp 1px hairline borders |
| `--input` | `43 20% 80%` | `#D7D1C2` | `144 9% 22%` | `#323C36` | Form field borders |
| `--ring` | `156 53% 19%` | `#174B36` | `146 58% 57%` | `#52D18A` | Keyboard focus ring |
| `--canopy` | `155 49% 16%` | `#153E2D` | `154 39% 12%` | `#12291F` | Committed deep-canopy Growth Rings card & code blocks |
| `--canopy-foreground` | `44 33% 94%` | `#F5F2EA` | `42 29% 94%` | `#F4F1EA` | Primary ink inside canopy surface |
| `--canopy-muted` | `144 17% 81%` | `#C7D6CD` | `142 15% 75%` | `#B5C8BC` | Secondary ink inside canopy surface |
| `--canopy-accent` | `41 79% 61%` | `#EAB84B` | `39 87% 62%` | `#F2B84B` | Gold growth-ring & highlight accent on canopy |
| `--pi` | `32 78% 34%` | `#9A5B13` | `39 87% 62%` | `#F2B84B` | Pi currency / Supporter / italic emphasis (>=4.7:1 Light, >=10:1 Dark) |
| `--pi-foreground` | `45 44% 96%` | `#FAF8F2` | `47 29% 6%` | `#14120B` | Text on solid `bg-pi` |
| `--pi-soft` | `42 91% 92%` | `#FDF1D6` | `39 51% 11%` | `#2B210E` | Soft tint background for Pi badges & open quorum slot |
| `--success` | `155 60% 26%` | `#1B6B49` | `146 58% 57%` | `#52D18A` | Confirmed / live states |
| `--success-foreground` | `45 44% 96%` | `#FAF8F2` | `149 61% 8%` | `#082114` | Text on solid `bg-success` |
| `--warning` | `38 92% 46%` | `#E19509` | `39 87% 62%` | `#F2B84B` | Pending / stalled / caution states |
| `--warning-foreground` | `120 7% 11%` | `#1A1E1A` | `47 29% 6%` | `#14120B` | Text on solid `bg-warning` |
| `--destructive` | `6 66% 43%` | `#B63525` | `6 77% 64%` | `#EA6A5B` | Fake / rejected / destructive actions |
| `--destructive-foreground` | `45 44% 96%` | `#FAF8F2` | `6 33% 6%` | `#140B0A` | Text on solid `bg-destructive` |
| `--info` | `190 62% 27%` | `#1A6070` | `188 61% 60%` | `#5CC3D6` | In-progress / informational states |
| `--info-foreground` | `45 44% 96%` | `#FAF8F2` | `190 62% 7%` | `#071A1D` | Text on solid `bg-info` |
| `--radius` | `0.5rem` | `8px` | `0.5rem` | `8px` | Base control radius (`rounded-md`) |

**Chart tokens (`--chart-1..5`):** Harmonized botanical palette (deep moss, lichen/emerald, harvest ochre, deep teal, terracotta earth) across Light and Dark.  
**Viewport `theme-color`:** `#F8F5EE` (Light) and `#101311` (Dark).

### 4.2 Typography
- **Editorial Display (`--font-serif`):** `Source Serif 4` (`next/font/google`, `normal` + `italic`, weights `400`, `500`, `600`, `700`) — used for public/content `<h1>`/`<h2>` display headings, key bento figures (`π` balance, growth-ring title), and editorial emphasis (warm ochre `italic` on closing phrase).
- **UI, Body & Operate (`--font-sans`):** `Barlow` (`next/font/google`, weights `400`, `500`, `600`, `700`) — sentence-case across every button, nav link, form label, badge, table, prose body, and `/app/*` workspace heading.
- **Data & Coordinates:** `tabular-nums` on every live count, Pi balance, date, and percentage; `font-mono` strictly for GPS coordinates, Tree IDs, and code blocks.
- **Minimum readable font size:** `12px` (`text-xs`) floor everywhere (no `10px`/`11px`/`0.8rem` overrides).
- **Retired fonts:** `Barlow Condensed` and unused `Geist` removed from `app/layout.tsx` (and legacy `Cal` removed from `app/api/og/*` in Slice 4).

### 4.3 Shape, Elevation & Motion
- **Radii:** `rounded-sm` (`6px`) inner tabs/micro-items; `rounded-md` (`8px`) buttons, inputs, selects, toggles; `rounded-lg` (`12px`) alerts, dialogs, popovers, dropdowns; `rounded-xl` (`16px`) bento & featured cards; `rounded-full` badges, icon pills, quorum tracks, and official circular tree emblem frame.
- **Elevation:** Flat hairline borders (`border border-border`). Zero soft drop shadows on cards/menus/buttons; zero backdrop-blur glassmorphism.
- **Motion:** Exponential ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`) replacing the overshoot curve. Replace the wildcard `0.01ms` `prefers-reduced-motion` kill with targeted rules that keep color/opacity state feedback while disabling spatial travel and continuous spins.
- **Browser surfaces:** Themed `caret-color: hsl(var(--primary))`, `::selection` tinted from `--primary`, semantic focus rings (`ring-2 ring-ring ring-offset-2 ring-offset-background`).

### 4.4 Signature Visual Mechanisms
1. **Committed Canopy Growth-Rings Card (`components/marketing/growth-rings-visual.tsx`):** The single intentionally dark-green focal bento panel (`bg-canopy text-canopy-foreground` in both Light and Dark) displaying crisp concentric inline SVG survival rings: **Day 0 Planting · 30%**, **Day 90 Survival · 35%**, **Day 365 Mature · 35%**.
2. **Unified 2-of-3 Verification Quorum Strip (`StalledQuorumStrip`):** Flat `rounded-full` horizontal track visualizing recorded vs open Tree Verifications against a crisp `bg-pi` quorum tick marker (`2 of 3`).
3. **Lightweight `BrandLogo`:** Renders official `public/logo.svg` via CSS `mask-image: url("/logo.svg")` with `bg-current`, adapting seamlessly to Light/Dark while cutting ~45–65 KB of repeated inline SVG DOM per SSR page.

---

## 5. Shadcn/ui & Component Architecture

- **Primitives harmonized in Slice 1:** `button` (+ `pi` variant), `card`, `badge` (`<span>`, + `pi` variant), `input`, `textarea`, `select`, `tabs`, `alert` (`default`/`destructive`/`warning`/`success`/`info`, zero manual `dark:`), `dialog`, `sheet`, `drawer`, `popover`, `dropdown-menu`, `skeleton`, `progress`, `radio-group`, `sonner`, `input-group`, `bubble`, `form`, `calendar`.
- **New local shadcn-pattern primitives in Slice 1:**
  - `components/ui/empty.tsx` (`Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`)
  - `components/ui/field.tsx` (`FieldGroup`, `Field`, `FieldLabel`, `FieldTitle`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend`)
  - `components/ui/segmented-control.tsx` (`SegmentedControl`, `SegmentedControlItem` built on `@radix-ui/react-radio-group`)
- **Overlay safety:** Every class and DOM order asserted by `components/ui/__tests__/overlay-overflow.test.ts` stays intact; raw `bg-black/80` scrims become the semantic deep-forest scrim `bg-canopy/75` (dark in both Light and Dark with zero manual `dark:` overrides).
- **Temporary CSS legacy bridge (Slice 1 only):** Keep `/* LEGACY BRIDGE — removed in Slices 2–4 */` at the bottom of `app/globals.css` preserving `--depot-*` variables, `.depot-surface`, `.depot-operate`, `.depot-display`, `.depot-label`, `.depot-bias`, `.depot-seam-*`, `.depot-weave-*`, and `.depot-prose` so unmigrated Slices 2–4 pages and `components/content/__tests__/readability.test.ts` stay 100% green until Slice 2 removes `.depot-surface`/`.depot-prose` and Slice 4 removes `.depot-operate`.
- **Shadcn authoring rules:** `gap-*` (no `space-x/y-*`), `size-*` for equal dimensions, `truncate`, `cn()`, `DropdownMenuGroup`/`SelectGroup`, `DialogTitle`/`SheetTitle`/`DrawerTitle`, icons as objects with `data-icon` inside buttons, semantic tokens only.

---

## 6. Marketing, CRO, Copy & Site Architecture Contract

Grounded in `.agents/product-marketing.md` v4 (Situation B — real plain-English voice already present; tighten hierarchy, CTAs, and IA without inventing claims):

- **Hero H1 (sentence-case `Source Serif 4`, no eyebrow above `<h1>`):** `Plant trees. Verify nearby.` + italic `pi`-colored `Fund real growth.` *(or two-line balanced break preserving the exact three pillars).*
- **Hero CTAs & phone-first proof:**
  - Primary CTA: `Open in Pi Browser` (signed-out) / `Open MitiMara App` (signed-in).
  - Secondary CTA: `Explore Live Trees`.
  - Quiet text link: `Fund trees with Pi →` (`/donate`).
  - Inline Mainnet proof visible on the first phone screen: live dot + `Live on Pi Mainnet · 29 countries`.
- **Asymmetric Botanical Monograph Bento (directly below/with masthead):**
  - Left tall `bg-canopy` card: 3-stage Growth Rings (`Day 0 · 30%`, `Day 90 · 35%`, `Day 365 · 35%`) + live Trees Planted & Active Users counts.
  - Center stacked pair: Open Pi Pools (`π` live balance + proportional `70/20/5/5` stacked bar + 4 rows) and 2-of-3 Neighbor Quorum (`Check 01`, `Check 02 · Within 150 m`, `Slot 03`).
  - Right stacked pair: Three Ways to Take Part editorial index (`Plant a tree`, `Verify nearby`, `Fund growth`) and concise live Mainnet cycle readout linking into `/app` / `/revenue-pots`.
- **Single-pass `HowItWorks`:** One clean interactive shadcn `Tabs` stepper (`01 Plant`, `02 Neighbor Check`, `03 Survival Check-Ins`, `04 Earn Pi`) — retiring the duplicated 4-column list underneath.
- **Unified `/donate` Flow:**
  - Hero CTA: `Fund Open Pi Pools`.
  - Single clean Donate card with `SegmentedControl` amount selector (`5`, `10`, `25`, `50`, `Custom` Pi) + live 70/5/5/20 breakdown + one primary `Donate {n} Pi` button, paired beside a distinct `1 Pi Supporter` card.
- **Site Architecture (100% URL preservation):**
  - **Header Nav (5 links, down from 6):** `Trees` (`/trees`) · `Pi Pools` (`/revenue-pots`, renamed from `Pots`) · `Donate` (`/donate`) · `Guides` (`/blog`) · `Docs` (`/docs`) + `ModeToggle` + `Open App`.
  - **Footer:** Moves `About` beside `Roadmap`, `Terms`, `Privacy`, and `GitHub`; keeps `Platform` and `Guides` columns + `Fund Trees With Pi` action.
  - **Mobile Drawer (`MarketingMenu`):** Grouped into **Explore** (`Home`, `Trees Map`, `Pi Pools`, `Donate`) and **Learn** (`Guides`, `Docs`, `About`, `Roadmap`), with `Terms` and `Privacy` as a quiet footer row.

---

## 7. Complete 4-Slice Migration Plan (All 39 Page Routes)

Every slice branches sequentially on `feat/botanical-monograph-redesign`, follows `docs/AI_SETUP_AND_WORKFLOW.md` (`opencode-go/deepseek-v4.1-flash` `high` builder + cross-family `opencode-go/muse-ember-1.1` `medium` reviewer, or `glm-5.3-flash` `high` for whole-branch final review), and avoids any package installs.

| Slice | Scope & Deliverables | Exact Routes / Modules Covered | Exit Verification Gate |
|---|---|---|---|
| **Slice 1: Foundation, Tokens & shadcn Core** | `app/globals.css` semantic Light/Dark tokens + calm `prefers-reduced-motion` + `.monograph-prose` + temporary legacy bridge; `Source Serif 4` + `Barlow` in `app/layout.tsx`; lightweight `BrandLogo` (`mask-image`); `ModeToggle` (`DropdownMenuGroup` + active check); `Shell`; `SupporterBadge`; harmonized `components/ui/*`; new `empty.tsx`, `field.tsx`, `segmented-control.tsx`, `growth-rings-visual.tsx`; upgraded sentence-case `operate-primitives.tsx`; updated `DESIGN.md`, `.impeccable/design-full.md`, `.impeccable/design.json`. | Foundation (`app/globals.css`, `app/layout.tsx`, `components/ui/*`, `components/common/*`, `components/app/operate-primitives.tsx`, `components/app/supporter-badge.tsx`, `components/marketing/growth-rings-visual.tsx`, `DESIGN.md`) | `tsc --noEmit`, `lint`, `test` (`overlay-overflow` + `readability`), `impeccable detect` clean on Slice 1 files; cross-family review |
| **Slice 2: Public Shell, Bento Home, CRO & Content** | Adaptive Light/Dark `MarketingHeader` (5 links), `MarketingFooter`, grouped `MarketingMenu`, `BrandName`; retire `depot-primitives.tsx` (eyelet rail, skewed buttons, stitched seams); Botanical Monograph Hero + Asymmetric Bento + `Stats` + single-pass `HowItWorks` + `HomeAccountability` + `RecentVerifiedTrees` + `FAQs`; unified `/donate` card + `/revenue-pots`; `.monograph-prose` MDX reading shell (`ContentContainer`, `Timeline`, `Breadcrumbs`, `RelatedGuidesCta`); clean semantic `app/(marketing)/loading.tsx`; update `readability.test.ts` to assert `.monograph-prose` and remove `.depot-surface`/`.depot-prose` legacy CSS. | **10 `page.tsx` + layout/loading/error files:** `/`, `/donate`, `/revenue-pots`, `/blog`, `/blog/[slug]`, `/docs`, `/docs/[slug]`, `/[slug]` (`/about`, `/roadmap`), `/legal/[slug]`, `/signin/callback`, plus `app/(marketing)/layout.tsx`, `app/(marketing)/loading.tsx`, `app/(content)/layout.tsx`, `app/not-found.tsx`, `app/global-error.tsx` | `tsc`, `lint`, `test`, `impeccable detect` (0 errors on public routes), Light/Dark desktop (`1440px`) + mobile (`390px`) screenshots, cross-family review |
| **Slice 3: Unified Trees Explorer, Maps, Payments UI & Mara AI** | Remove `variant="public" | "operate"` hardcoded hex forks in `TreeExplorerCard`, `TreesFilters*`, `TreesMapLegend`, `TreesMapOverlays`, `TreePopup`, `maplibre-theme.css`; harmonize `config/map.ts` overlay colors; migrate `/trees`, `/trees/[treeId]`; harmonize `components/payments/*` visual chrome (zero changes to `lib/payments/*` logic!); migrate Mara AI (`components/chat/*`) to adaptive Light/Dark semantic tokens. | **2 `page.tsx` + shared modules:** `/trees`, `/trees/[treeId]`, `/app/trees` explorer components, `components/trees/*`, `components/map/*`, `components/chat/*`, `components/payments/*` | `tsc`, `lint`, `test`, `impeccable detect`, Light/Dark map & Mara chat visual check, cross-family review |
| **Slice 4: `/app/*` Workspace, OG Images & Final Polish** | Adaptive Light/Dark `DashboardHeader`, `AppSidebar`, `DashboardFooter` (5-tab dock); migrate all 25 `/app/*` pages (plus layouts, loading skeletons, and not-found states) to unified shadcn primitives, sentence-case hierarchy, and concise copy; replace 18 hardcoded hexes in `/app/settings/appearance`; replace legacy `Cal` font in `app/api/og/*` with Botanical Monograph palette & typography; delete final `.depot-operate` legacy bridge in `app/globals.css` (`0` remaining `depot-*` classes, `0` hardcoded component hexes); final `$impeccable polish`. | **25 `page.tsx` + layouts/loading/not-found + OG:** `/app`, `/app/trees`, `/app/my-trees`, `/app/plant-tree`, `/app/tree/[treeId]` (`report`), `/app/verify-tree`, `/app/reports/[id]`, `/app/local-bounty` (`active`, `create`, `creator/[creatorId]`, `[bountyId]`, `[bountyId]/hunt`), `/app/rewards` (`bounty-contest`, `bounty-contest/[rewardId]`), `/app/exchange/ecosystem` (`[id]`), `/app/my-recommendations`, `/app/recommended-tree/[id]`, `/app/referrals`, `/app/invite`, `/app/settings/appearance`, `/app/admin/users/[id]/reward`, all `app/app/**/{layout,loading,not-found}.tsx`, plus `app/api/og/*` | `tsc`, `lint`, `test`, `pnpm build`, `impeccable detect` clean repo-wide, full Light/Dark QA, whole-branch cross-family review (`glm-5.3-flash` `high`) |

*Route total check:* `10` (Slice 2) + `2` (Slice 3) + `25` (Slice 4) = **`37` UI `page.tsx` routes** + **`2` zero-UI server redirect routes** (`app/(redirect)/telegram/page.tsx`, `app/(redirect)/twitter/page.tsx`) = **`39` total `page.tsx` files** in `app/`.

### What's Left to Each Slice Builder
- Exact responsive spacing tuning (`gap-*`/`px-*`) within the token and grid rules above.
- Minor copy trimming on dense `/app` cards to match Layer 1 readability without altering factual `config/rules.ts` numbers or `GLOSSARY.md` terms.
- Progressive conversion of `space-x/y-*` → `gap-*` and `w-X h-X` → `size-*` in files touched by each slice.
