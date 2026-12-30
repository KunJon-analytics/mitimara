---
name: MitiMara
description: Botanical Monograph design system for MitiMara's Pi Mainnet reforestation product — editorial Source Serif 4 display paired with Barlow UI, unified semantic Light (Herbarium Warmth) and Dark (Deep Canopy Night) tokens, a committed canopy Growth Rings focal card, and flat shadcn/ui primitives.
colors:
  background-light: "#F8F5EE"
  background-dark: "#101311"
  foreground-light: "#1A1E1A"
  foreground-dark: "#F4F1EA"
  card-light: "#FFFFFF"
  card-dark: "#181D1A"
  popover-light: "#FFFFFF"
  popover-dark: "#1E2420"
  primary-light: "#174B36"
  primary-dark: "#52D18A"
  primary-foreground-light: "#FAF8F2"
  primary-foreground-dark: "#082114"
  secondary-light: "#EFECE2"
  secondary-dark: "#212824"
  muted-light: "#EFECE2"
  muted-dark: "#212824"
  muted-foreground-light: "#535C54"
  muted-foreground-dark: "#9DA69E"
  accent-light: "#E6E1D3"
  accent-dark: "#27302B"
  canopy-light: "#153E2D"
  canopy-dark: "#12291F"
  canopy-foreground-light: "#F5F2EA"
  canopy-foreground-dark: "#F4F1EA"
  canopy-muted-light: "#C7D6CD"
  canopy-muted-dark: "#B5C8BC"
  canopy-accent-light: "#EAB84B"
  canopy-accent-dark: "#F2B84B"
  pi-light: "#9A5B13"
  pi-dark: "#F2B84B"
  pi-foreground-light: "#FAF8F2"
  pi-foreground-dark: "#14120B"
  pi-soft-light: "#FDF1D6"
  pi-soft-dark: "#2B210E"
  border-light: "#E2DDD0"
  border-dark: "#2B332E"
  input-light: "#D7D1C2"
  input-dark: "#323C36"
  ring-light: "#174B36"
  ring-dark: "#52D18A"
  destructive-light: "#B63525"
  destructive-dark: "#EA6A5B"
  warning-light: "#E19509"
  warning-dark: "#F2B84B"
  success-light: "#1B6B49"
  success-dark: "#52D18A"
  info-light: "#1A6070"
  info-dark: "#5CC3D6"
typography:
  display:
    fontFamily: "Source Serif 4, Georgia, Times New Roman, serif"
    fontSize: "clamp(2.75rem, 8vw, 4.75rem)"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Source Serif 4, Georgia, Times New Roman, serif"
    fontSize: "clamp(2rem, 5vw, 3rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0em"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "56px"
components:
  button-primary:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.primary-foreground-light}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  button-pi:
    backgroundColor: "{colors.pi-light}"
    textColor: "{colors.pi-foreground-light}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  badge-pi:
    backgroundColor: "{colors.pi-soft-light}"
    textColor: "{colors.pi-light}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  growth-rings-card:
    backgroundColor: "{colors.canopy-light}"
    textColor: "{colors.canopy-foreground-light}"
    rounded: "{rounded.xl}"
    padding: "24px"
  quorum-strip:
    backgroundColor: "{colors.card-light}"
    textColor: "{colors.foreground-light}"
    rounded: "{rounded.xl}"
    padding: "16px"
  field-control:
    backgroundColor: "{colors.card-light}"
    textColor: "{colors.foreground-light}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: MitiMara — Botanical Monograph

## Overview

**Creative North Star: "The Botanical Monograph."**

MitiMara's interface is an editorial field ledger for verifiable reforestation on Pi Mainnet. Instead of speculative Web3 glow or a transit-blind costume, the system pairs an expressive **Source Serif 4** display voice with a calm, highly legible **Barlow** interface face, an asymmetric 12-column bento rhythm, and a single committed deep-canopy focal panel. It is designed for phone-first Pi Browser users who need to understand the mechanism, check Mainnet proof, and take action within seconds.

The system has two clearly separated themes driven by one semantic token layer:

- **Light — Herbarium Warmth:** warm paper canvas (`#F8F5EE`), crisp white cards (`#FFFFFF`), deep forest-green primary (`#174B36`), botanical hairline borders (`#E2DDD0`), and warm Pi ochre (`#9A5B13`).
- **Dark — Deep Canopy Night:** green-black canvas (`#101311`), softly raised card surfaces (`#181D1A`), living emerald primary (`#52D18A`), deep hairline borders (`#2B332E`), and bright Pi gold (`#F2B84B`).

Every surface—headers, footers, mobile dock, drawers, sheets, dialogs, telemetry, forms, and Mara AI—adapts cleanly between the two themes. Only the committed canopy focal panel (`bg-canopy text-canopy-foreground`) and code blocks stay deep green in both modes by design.

### Key Characteristics
- Source Serif 4 editorial display headings paired with sentence-case Barlow UI, labels, and body copy
- One unified semantic HSL token system in `app/globals.css` (`:root` and `.dark`)
- Flat hairline borders with zero soft drop shadows and zero `backdrop-blur` glassmorphism
- Controlled radii from `6px` inner items to `16px` bento cards, plus `rounded-full` badges and quorum markers
- Reusable shadcn/ui composition with `gap-*`, `size-*`, `cn()`, and semantic tokens only
- Signature Growth Rings SVG visual and 2-of-3 Verification Quorum strip
- Two Google font families only (`Source Serif 4` + `Barlow`), a CSS-masked `BrandLogo`, and zero new npm dependencies

## Colors

All color tokens are HSL triples applied through `hsl(var(--token))` and exposed as Tailwind utilities in `@theme inline` (`--color-*`). Components never use hardcoded hex values or manual `dark:` color overrides.

### Light — Herbarium Warmth (`:root`)
- **Background** `42 38% 95%` (`#F8F5EE`): page canvas, headers, footers, mobile dock.
- **Foreground** `120 7% 11%` (`#1A1E1A`): primary ink with >14:1 contrast on canvas.
- **Card / Popover** `0 0% 100%` (`#FFFFFF`): raised bento cards, form controls, menus.
- **Primary** `156 53% 19%` (`#174B36`) with **Primary Foreground** `45 44% 96%` (`#FAF8F2`): primary CTA, active nav/focus accent (~9.5:1).
- **Secondary / Muted** `46 27% 91%` (`#EFECE2`): soft chips, sidebar rails, skeletons, tracks.
- **Muted Foreground** `127 5% 34%` (`#535C54`): supporting prose (>=5.9:1).
- **Accent** `44 26% 86%` (`#E6E1D3`): hover and subtle active states.
- **Border / Input** `43 22% 85%` (`#E2DDD0`) / `43 20% 80%` (`#D7D1C2`): crisp hairline borders.
- **Ring** `156 53% 19%` (`#174B36`): keyboard focus ring.
- **Canopy** `155 49% 16%` (`#153E2D`) with **Canopy Foreground** `44 33% 94%` (`#F5F2EA`), **Canopy Muted** `144 17% 81%` (`#C7D6CD`), **Canopy Accent** `41 79% 61%` (`#EAB84B`): committed focal panel and code blocks.
- **Pi** `32 78% 34%` (`#9A5B13`) with **Pi Foreground** `45 44% 96%` (`#FAF8F2`) and **Pi Soft** `42 91% 92%` (`#FDF1D6`): Pi currency, Supporter badge, quorum marker, hero italic emphasis.
- **Status:** Success `155 60% 26%` (`#1B6B49`), Warning `38 92% 46%` (`#E19509`), Destructive `6 66% 43%` (`#B63525`), Info `190 62% 27%` (`#1A6070`).

### Dark — Deep Canopy Night (`.dark`)
- **Background** `140 8% 7%` (`#101311`): page canvas.
- **Foreground** `42 29% 94%` (`#F4F1EA`): primary ink.
- **Card** `144 9% 10%` (`#181D1A`), **Popover** `140 9% 13%` (`#1E2420`): raised surfaces and menus.
- **Primary** `146 58% 57%` (`#52D18A`) with **Primary Foreground** `149 61% 8%` (`#082114`): living emerald CTA (~9.2:1).
- **Secondary / Muted** `146 10% 14%` (`#212824`), **Accent** `147 10% 17%` (`#27302B`), **Muted Foreground** `127 5% 64%` (`#9DA69E`).
- **Border / Input** `143 9% 18%` (`#2B332E`) / `144 9% 22%` (`#323C36`), **Ring** `146 58% 57%` (`#52D18A`).
- **Canopy** `154 39% 12%` (`#12291F`) with **Canopy Foreground** `42 29% 94%` (`#F4F1EA`), **Canopy Muted** `142 15% 75%` (`#B5C8BC`), **Canopy Accent** `39 87% 62%` (`#F2B84B`).
- **Pi** `39 87% 62%` (`#F2B84B`) with **Pi Foreground** `47 29% 6%` (`#14120B`) and **Pi Soft** `39 51% 11%` (`#2B210E`).
- **Status:** Success `146 58% 57%` (`#52D18A`), Warning `39 87% 62%` (`#F2B84B`), Destructive `6 77% 64%` (`#EA6A5B`), Info `188 61% 60%` (`#5CC3D6`).

### Chart & Browser Surfaces
- `--chart-1..5` use a harmonized botanical palette (deep moss, emerald lichen, harvest ochre, deep teal, terracotta earth) across both themes.
- Viewport `theme-color`: `#F8F5EE` (Light) and `#101311` (Dark).
- `body` uses `caret-color: hsl(var(--primary))`; global `::selection` uses `hsl(var(--primary) / 0.2)` with `hsl(var(--foreground))` text.
- Editorial code blocks use `.monograph-prose` with semantic canopy colors and high-contrast Sugar High `--sh-*` tokens. Plaintext fences (`language-plain`, `language-plaintext`, `language-text`, `language-txt`) wrap with `pre-wrap` and `overflow-wrap: anywhere`.

### Named Rules
**The One-Token-System Rule.** Every route and component reads the same semantic HSL tokens in `app/globals.css`. Light mode is Herbarium Warmth; dark mode is Deep Canopy Night. Never reintroduce hardcoded hexes, `--depot-*` variables, or manual `dark:` color overrides in product UI.

**The Committed-Canopy Rule.** One focal panel per page may commit to `bg-canopy text-canopy-foreground` in both themes (Growth Rings card or code blocks). Every other surface follows the active theme.

**The Flat-Hairline Rule.** Hierarchy comes from 1px semantic borders, token tint fills, and typographic scale. Cards, menus, inputs, and buttons carry zero drop shadows or backdrop-blur glassmorphism.

## Typography

### Font Families
- **Editorial Display (`--font-serif`, `--font-display`):** `Source Serif 4` (normal + italic, weights 400–700), loaded through `next/font/google` as `--font-source-serif`. Used for public/content `<h1>` and `<h2>` display headings, key bento figures (`π` balance, growth-ring title), and italic editorial emphasis (warm ochre `pi`-colored closing phrase).
- **UI, Body & Operate (`--font-sans`, `--font-body`):** `Barlow` (weights 400–700), loaded as `--font-barlow`. Sentence-case across every button, nav link, form label, badge, table, prose body, and `/app/*` workspace heading.
- **Data & Coordinates:** `tabular-nums` on every live count, Pi balance, date, and percentage. `font-mono` strictly for GPS coordinates, Tree IDs, and code blocks.

Retired fonts: `Barlow Condensed` and unused `Geist` are removed from `app/layout.tsx`; the legacy `Cal` OG font is no longer loaded by `app/api/og/*`, which now uses Satori's built-in default sans font.

### Minimum Size
`12px` (`text-xs`) is the floor everywhere. No `text-[10px]`, `text-[11px]`, or `text-[0.8rem]` overrides.

### Hierarchy
- **Display:** `Source Serif 4`, 600, `clamp(2.75rem, 8vw, 4.75rem)`, line-height `1.04`, tracking `-0.025em`, sentence case. Lead hero headlines.
- **Headline:** `Source Serif 4`, 600, `clamp(2rem, 5vw, 3rem)`, line-height `1.1`, tracking `-0.02em`. Section titles and editorial moments.
- **Title:** `Barlow`, 600, `1.25rem–1.5rem`, line-height `1.25`, tracking `-0.015em`. Cards, workspace headings, dialogs, and panel titles.
- **Body:** `Barlow`, 400–600, `0.875rem–1.0625rem`, line-height `1.65–1.7`, max measure `65–68ch`. Supporting copy, FAQ answers, and MDX field guides.
- **Label:** `Barlow`, 500–600, `0.75rem–0.875rem`, sentence case. Navigation, buttons, badges, telemetry captions, and dates.

## Layout

Mobile-first breakpoints: `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), `xl` (`1280px`). Public pages use a responsive 12-column bento system anchored by one committed canopy card; content and legal pages constrain long-form copy to `max-w-[68ch]`. Workspace pages use a native document-scrolling shell with an adaptive flat sticky top bar, compact left sidebar on `lg+`, and an adaptive 5-tab mobile dock below `lg` (migrated in Slice 4).

Control heights are matched across inputs, selects, triggers, and buttons: `h-10` default desktop, `h-8` small, `h-11` large; mobile touch targets stay at least `44px` where practical.

## Elevation & Depth

Flat hairline layering only: `1px` `border-border` borders, token surface contrast (`--background`, `--card`, `--popover`, `--muted`, `--canopy`), and restrained tint overlays. There are no soft drop shadows on cards, menus, buttons, or drawers and no translucent glassmorphism. Overlays use the semantic deep-forest scrim `bg-canopy/75` in both themes.

## Shapes

- `rounded-sm` (`6px`): inner tabs, small menu items, inline controls, inline code.
- `rounded-md` (`8px`): buttons, inputs, textareas, selects, segmented control container, toggles.
- `rounded-lg` (`12px`): alerts, dialogs, popovers, dropdown menus, toasts, code blocks, icon tiles.
- `rounded-xl` (`16px`): bento cards, Shell, MetricTile, Empty state, AuthGateCard, Growth Rings card, dialog content.
- `rounded-full` (`9999px`): badges, icon pills, progress/quorum tracks, quorum marker, and the circular official tree emblem frame.

### Named Rules
**The Sentence-Case Field Rule.** Workspace and public headings use sentence-case Barlow or Source Serif 4 with tight tracking and tabular numerals. Uppercase condensed display type is retired.

## Signature Visual Mechanisms

### 1. Committed Canopy Growth-Rings Card
`components/marketing/growth-rings-visual.tsx` renders an inline SVG of three concentric survival rings inside a panel styled `bg-canopy text-canopy-foreground`. The rings display **Day 0 Planting · 30%**, **Day 90 Survival · 35%**, and **Day 365 Mature · 35%** with progress arcs, aligned legend rows, and tabular percentages. Every fill and stroke uses CSS custom properties only: `hsl(var(--canopy-accent))`, `hsl(var(--canopy-foreground))`, and `hsl(var(--canopy-muted))`. The SVG exposes `role="img"` with a descriptive `<title>` and `aria-label` and scales crisply with `h-auto w-full`.

### 2. Unified 2-of-3 Verification Quorum Strip
`StalledQuorumStrip` in `components/app/operate-primitives.tsx` renders a flat `rounded-full` `h-2.5` track showing recorded vs open Tree Verifications (`success` / `destructive` / `info` fills by authenticity state) with a crisp `bg-pi ring-2 ring-card` vertical quorum tick marker positioned at the quorum slot. It replaces the former skewed, stitched seam treatment with a calm semantic progress control.

### 3. Lightweight `BrandLogo`
`components/common/brand-logo.tsx` renders the official `public/logo.svg` via CSS `mask-image: url("/logo.svg")` with `bg-current`. A two-span wrapper (`inline-flex` outer, `block size-full bg-current` inner mask) guarantees caller borders, backgrounds, padding, and rounded frames are never masked out. This cuts ~45–65 KB of repeated inline SVG DOM per SSR page while adapting automatically to Light and Dark themes.

## Shadcn/ui & Component Architecture

All primitives live in `components/ui/*` and follow shadcn authoring rules: semantic tokens only, `gap-*` instead of `space-x/y-*`, `size-*` for equal dimensions, `truncate` where needed, `cn()` for class overrides, `DropdownMenuGroup` / `SelectGroup` for grouped menus, accessible titles on every Dialog/Drawer/Sheet, and icons as `lucide-react` components with `size-4`.

### Harmonized in Slice 1
- `button.tsx`: `rounded-md` across sizes, `size-10` icon, `size-8` icon-sm, new `pi` variant (`bg-pi text-pi-foreground hover:bg-pi/90`).
- `card.tsx`: `rounded-xl border border-border bg-card text-card-foreground`; `CardHeader` uses `flex flex-col gap-1.5 p-6`; `CardTitle` uses `text-base font-semibold leading-snug tracking-tight`.
- `badge.tsx`: semantic `<span>`, `rounded-full border px-2.5 py-0.5 text-xs font-medium`, non-interactive variants without hover shifts, new `pi` variant (`border-pi/25 bg-pi-soft text-pi`).
- `input.tsx` / `textarea.tsx`: `h-10` / `min-h-[84px]`, `rounded-md border-input bg-card`, semantic `ring-2` focus ring and offset.
- `select.tsx`: `h-10` trigger, `rounded-lg` popover, `rounded-sm` items, `bg-border` separators, `size-4` icons.
- `tabs.tsx`: `h-10 rounded-md bg-muted p-1` list and `rounded-sm` bordered active tab with no shadow.
- `alert.tsx`: `rounded-lg border px-4 py-3 text-sm` with `default`, `destructive`, `warning`, `success`, and `info` variants driven solely by semantic tokens.
- `dialog.tsx`, `drawer.tsx`, `sheet.tsx`, `popover.tsx`, `dropdown-menu.tsx`: `bg-canopy/75` scrims, flat hairline surfaces, `rounded-xl` dialog, `rounded-t-xl` drawer, `rounded-lg` popovers/menus, and all overflow guarantees required by `components/ui/__tests__/overlay-overflow.test.ts` preserved.
- `context-menu.tsx`, `navigation-menu.tsx`, `skeleton.tsx`, `progress.tsx`, `radio-group.tsx`, `sonner.tsx`: flat semantic surfaces, `rounded-full` tracks, `size-*` icons, no legacy shadows or dark overrides.
- `input-group.tsx`, `bubble.tsx`, `form.tsx`, `calendar.tsx`, `date-picker.tsx`, `accordion.tsx`, `avatar.tsx`: `h-10` input group, semantic tinted bubble, `text-xs` form/calendar text, Skeleton-driven date picker loading, `size-*` cleanup.

### New Local Primitives in Slice 1
- `components/ui/empty.tsx`: composable empty state (`Empty`, `EmptyHeader`, `EmptyMedia` with `default`/`icon` variants, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) on `rounded-xl border border-dashed border-border bg-card`.
- `components/ui/field.tsx`: form field composition (`FieldGroup`, `Field` with `vertical`/`horizontal`/`responsive` orientation, `FieldLabel`, `FieldTitle`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend`) using `gap-*` and `text-xs` supporting/error text.
- `components/ui/segmented-control.tsx`: accessible horizontal `SegmentedControl` / `SegmentedControlItem` built on `@radix-ui/react-radio-group` with `rounded-md bg-muted p-1`, `min-h-10` touch targets, `tabular-nums`, and native arrow-key navigation.

### Upgraded App Primitives
`components/app/operate-primitives.tsx` preserves 100% backwards-compatible exported names and prop signatures (`PageHeader`, `StatusBadge`, `MetricAccent`, `MetricTile`, `EmptyState`, `ErrorStateCard`, `AuthGateCard`, `StalledQuorumStrip`):

- **`PageHeader`:** sentence-case `font-sans` heading, tight tracking, `gap-*` layout, `size-4` back icon.
- **`StatusBadge`:** composes `Badge` with semantic status variants (`success`, `warning`, `destructive`, `info`, `neutral`).
- **`MetricTile`:** `rounded-xl border border-border bg-card`, sentence-case label, tabular `font-sans` value.
- **`EmptyState`:** composes `Empty` primitives with default `Inbox` icon.
- **`ErrorStateCard`:** composes `Alert variant="destructive"` with recoverable retry action.
- **`AuthGateCard`:** `rounded-xl` centered card with sentence-case heading and `LoginModal`.
- **`StalledQuorumStrip`:** flat rounded track with `bg-pi ring-2 ring-card` quorum marker and `gap-*` layout.

`components/app/supporter-badge.tsx` removes all legacy hexes, `dark:` overrides, and sub-12px text: public variant composes `Badge variant="pi"`, app variant composes `StatusBadge tone="success"` with `HeartHandshake`, `text-xs`, and `size-3.5`/`size-3` compact icons.

### Workspace Shell & OG Templates (Slice 4)
- **Workspace chrome:** `DashboardHeader` is a flat adaptive sticky bar (`border-b border-border bg-background text-foreground`) with `<BrandName homeLink="/app" />`, a semantic `bg-pi-soft text-pi` Ecosystem Points pill, default `ModeToggle`, and `UserNav`. `AppSidebar` uses `border-r border-border bg-card` with sentence-case `font-sans` group labels and `border-primary/30 bg-primary/10 text-primary` active links. `DashboardFooter` is an adaptive 5-tab mobile dock with `text-primary` active state, top `h-0.5 bg-primary` bar, `min-h-14` targets, and `safe-area-inset-bottom`.
- **All 25 `/app/*` routes:** migrated to unified shadcn primitives, sentence-case `font-sans` hierarchy, `rounded-xl` cards, `rounded-lg` controls/alerts, `rounded-md` badges/skeletons, `rounded-full` pills/tracks, `gap-*`, `size-*`, and semantic tokens with zero `depot-*`, hardcoded hexes, `dark:` color overrides, sub-12px text, or drop shadows. Appearance settings render live semantic mini-previews scoped with `.light` and `.dark` classes.
- **OG templates:** `app/api/og/route.tsx`, `app/api/og/post/route.tsx`, `app/api/og/_components/background.tsx`, and `basic-layout.tsx` use Botanical Monograph literal hex/rgba tokens (`#153E2D`, `#12291F`, `#F8F5EE`, `#EAB84B`, `#C7D6CD`, `#1A1E1A`), sentence-case labels, solid borders, 12px frames/cards, 8px badges, and Satori's built-in default sans font. `getCalSemiBold()` and the `Cal` font payload were removed from `app/api/og/utils.ts`; `public/fonts/CalSans-SemiBold.ttf` and `url-guard.ts` remain untouched.

## Do's and Don'ts

### Do
- **Do** use semantic tokens (`bg-background`, `text-foreground`, `bg-card`, `border-border`, `bg-canopy`, `text-canopy-foreground`, `bg-pi`, `text-pi-foreground`, `bg-pi-soft`, status tokens) exclusively in components.
- **Do** preserve `GLOSSARY.md` terminology in technical docs and `/docs/*`, while keeping Layer 1 public pages, blogs, and default Mara answers in plain everyday English.
- **Do** keep numeric balances, counts, dates, and percentages in `tabular-nums`.
- **Do** use `PaymentButton` (`purpose="donate"` / `"subscribe"`) for working Pi actions on public surfaces.
- **Do** compose shadcn primitives (`Empty`, `Field`, `SegmentedControl`, `Alert`, `Badge`, `Tabs`, `Dialog`, `Sheet`, `Drawer`) instead of hand-rolled divs.
- **Do** honor `prefers-reduced-motion: reduce` through the targeted calm rule `html { scroll-behavior: auto; }` that keeps color/opacity feedback while disabling smooth scrolling.
- **Do** keep `components/ui/__tests__/overlay-overflow.test.ts` and `components/content/__tests__/readability.test.ts` passing as permanent regression guards.

### Don't
- **Don't** place kickers, pill badges, or eyebrow labels above `<h1>` or section headings.
- **Don't** use gradient text (`bg-clip-text text-transparent`), soft drop shadows, translucent glassmorphism, or forced dark chrome in Light mode / white heroes in Dark mode.
- **Don't** use hardcoded hex values, `--depot-*` variables/classes, or manual `dark:` color overrides in product UI.
- **Don't** use uppercase condensed display type for public or workspace headings.
- **Don't** drop below `text-xs` (12px).
- **Don't** substitute Unicode emoji for UI icons—use `lucide-react` icons consistently.
- **Don't** ship dead "Coming Soon" buttons, stale Testnet copy, fabricated testimonials, or unverified metrics.
- **Don't** change existing URLs or add dependencies during design migration slices.
- **Don't** pass user-supplied MDX content into `CustomMDX` while `blockJS: false` is enabled for trusted static `content/**/*.mdx` interpolation.

## Legacy Bridge Removed

The Slice 4 migration retired the final CSS legacy bridge. `app/globals.css` now defines Light tokens on `.light, :root` and Dark tokens on `.dark`, with zero `--depot-*` variables and no `.depot-operate` / `.dark .depot-operate` / `.depot-operate ::selection` / `.depot-operate .tabular-nums` rules. The targeted `@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }` rule and all `.monograph-prose` rules remain intact; `components/content/__tests__/readability.test.ts` continues to assert the `:root`/`.dark` canopy tokens and Sugar High code rules.

Slice 2 retired the legacy prose class in favor of `.monograph-prose` (whose code rules are guarded by `:not(:where([class~="not-prose"], [class~="not-prose"] *))`) and removed the reduced-motion `animate-bounce` rule. Slice 3 deleted the public marketing primitives module and retired the former surface, display, label, bias, seam, weave, and roll legacy classes plus the reduced-motion roll transition rule. Slice 4 removed `.depot-operate` and all remaining `--depot-*` variables. New work must not reintroduce any legacy classes.

## 4-Slice Migration Status

| Slice | Deliverables | Routes / Modules | Status |
|---|---|---|---|
| **Slice 1: Foundation, Tokens & shadcn Core** | Semantic Light/Dark tokens, calm reduced motion, `.monograph-prose`, temporary legacy bridge; `Source Serif 4` + `Barlow`; lightweight `BrandLogo`; `ModeToggle`; `Shell`; `SupporterBadge`; harmonized `components/ui/*`; new `empty.tsx`, `field.tsx`, `segmented-control.tsx`, `growth-rings-visual.tsx`; sentence-case `operate-primitives.tsx`; updated design docs | `app/globals.css`, `app/layout.tsx`, `components/ui/*`, `components/common/*`, `components/app/operate-primitives.tsx`, `components/app/supporter-badge.tsx`, `components/marketing/growth-rings-visual.tsx`, `DESIGN.md` | **Complete** |
| **Slice 2: Public Shell, Bento Home, CRO & Content** | Adaptive Light/Dark `MarketingHeader` (5 links), `MarketingFooter`, grouped `MarketingMenu`, `BrandName`; Botanical Monograph Hero + asymmetric bento + `Stats` + single-pass `HowItWorks` + `HomeAccountability` + `RecentVerifiedTrees` + `FAQs`; unified `/donate` card + `/revenue-pots`; `.monograph-prose` MDX shell; semantic loading states; update `readability.test.ts` and remove `.depot-prose`/`animate-bounce` CSS | `/`, `/donate`, `/revenue-pots`, `/blog`, `/blog/[slug]`, `/docs`, `/docs/[slug]`, `/[slug]`, `/legal/[slug]`, `/signin/callback`, marketing/content layouts and error/loading states | **Complete** |
| **Slice 3: Unified Trees Explorer, Maps, Payments UI & Mara AI** | Remove `variant="public" | "operate"` forks and hardcoded hexes in tree explorer/map components; harmonize `components/payments/*` visual chrome without touching `lib/payments/*`; migrate Mara AI chat to adaptive semantic tokens; delete the public marketing primitives module and retire legacy public CSS rules | `/trees`, `/trees/[treeId]`, `/app/trees`, `components/trees/*`, `components/map/*`, `components/chat/*`, `components/payments/*` | **Complete** |
| **Slice 4: `/app/*` Workspace, OG Images & Final Polish** | Adaptive Light/Dark `DashboardHeader`, `AppSidebar`, `DashboardFooter` (5-tab dock); migrate all 25 `/app/*` pages; live `.light`/`.dark` appearance previews; replace legacy `Cal` and depot palette in `app/api/og/*` with Botanical Monograph tokens + Satori default sans; remove all `--depot-*` variables and `.depot-operate` bridge; final polish | `/app` workspace routes and layouts/loading/not-found states + `app/api/og/*` | **Complete** |
