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

<!-- impeccable:design-map -->
Name: MitiMara
Colors: light background #F8F5EE, foreground #1A1E1A, primary #174B36, canopy #153E2D, pi #9A5B13; dark background #101311, foreground #F4F1EA, primary #52D18A, canopy #12291F, pi #F2B84B; semantic success, warning, destructive, info tokens adapt across both themes
Fonts: Source Serif 4 (display, headline); Barlow (title, body, label); monospace only for coordinates, Tree IDs, and code
Type sizes: display clamp(2.75rem, 8vw, 4.75rem), headline clamp(2rem, 5vw, 3rem), title 1.5rem, body 1rem, label 0.875rem; minimum readable size 0.75rem (12px)
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 40px, 2xl 56px
Radius: sm 6px, md 8px, lg 12px, xl 16px, full 9999px
North Star: "The Botanical Monograph"
Rules:
- The One-Token-System Rule. Every route and component reads the same semantic HSL tokens in app/globals.css. Light mode is Herbarium Warmth; dark mode is Deep Canopy Night. No surface uses hardcoded hexes or manual dark: color overrides.
- The Committed-Canopy Rule. One focal panel per page may commit to `bg-canopy text-canopy-foreground` in both themes (Growth Rings or code blocks). Every other surface adapts to the active theme.
- The Flat-Hairline Rule. Hierarchy comes from 1px semantic borders, token tint fills, and typographic scale. Cards, menus, inputs, and buttons carry zero drop shadows or backdrop-blur glassmorphism.
- The 2-of-3 Quorum Rule. Verification progress is rendered as a flat rounded horizontal track with a crisp `bg-pi` quorum tick marker, never a stitched seam or skewed banner.
- The Sentence-Case Field Rule. Workspace and public UI use sentence-case Barlow with tight tracking and table numerals. Uppercase is retired outside genuinely code-like labels.
Components (12+): Primary Button (default / pi / outline / secondary / ghost / destructive), Pi Badge, StatusBadge, Card, Input, Textarea, Select, Tabs, Alert (default / destructive / warning / success / info), Dialog, Drawer, Sheet, Popover, DropdownMenu, ContextMenu, NavigationMenu, Empty, Field, SegmentedControl, MetricTile, EmptyState, ErrorStateCard, AuthGateCard, StalledQuorumStrip, GrowthRingsVisual
Map: app/globals.css
Map: app/layout.tsx
Map: components/app/operate-primitives.tsx
Map: components/marketing/growth-rings-visual.tsx
Map: lib/app/status-mappers.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
-->

## Overview

**Creative North Star: "The Botanical Monograph."**

MitiMara is an editorial field ledger for verifiable reforestation on Pi Mainnet. It pairs an expressive **Source Serif 4** display voice with a calm, highly legible **Barlow** UI face, an asymmetric 12-column bento rhythm, and one committed deep-canopy focal panel. Light mode is **Herbarium Warmth** (warm paper grounds, crisp white cards, forest-green ink); dark mode is **Deep Canopy Night** (deep green-black grounds, softly raised cards, living emerald accents). Every surface adapts cleanly between the two through a single semantic HSL token layer in `app/globals.css`.

The design system replaces the former Depot transit-blind costume and the dual public/workspace legacy style forks. It prioritizes clear Light/Dark separation, reusable shadcn/ui composition, phone-first clarity in Pi Browser, and a low-bandwidth budget (two font families, a CSS-masked logo, zero new dependencies).

## Design Tokens

All tokens are defined as HSL triples on `.light, :root` (Light — *Herbarium Warmth*) and `.dark` (Dark — *Deep Canopy Night*) inside `@layer base`, then exposed as Tailwind theme colors in `@theme inline`. Scoping Light under `.light` lets appearance previews render either theme live on any page.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--background` | `42 38% 95%` `#F8F5EE` | `140 8% 7%` `#101311` | Page canvas, header, footer, dock |
| `--foreground` | `120 7% 11%` `#1A1E1A` | `42 29% 94%` `#F4F1EA` | Primary text |
| `--card` | `0 0% 100%` `#FFFFFF` | `144 9% 10%` `#181D1A` | Cards and form controls |
| `--popover` | `0 0% 100%` `#FFFFFF` | `140 9% 13%` `#1E2420` | Menus, popovers, selects |
| `--primary` | `156 53% 19%` `#174B36` | `146 58% 57%` `#52D18A` | Primary CTA, focus ring |
| `--primary-foreground` | `45 44% 96%` `#FAF8F2` | `149 61% 8%` `#082114` | Text on primary |
| `--secondary` / `--muted` | `46 27% 91%` `#EFECE2` | `146 10% 14%` `#212824` | Recessed bands, tracks, skeletons |
| `--muted-foreground` | `127 5% 34%` `#535C54` | `127 5% 64%` `#9DA69E` | Supporting prose |
| `--accent` | `44 26% 86%` `#E6E1D3` | `147 10% 17%` `#27302B` | Hover and subtle active states |
| `--border` / `--input` | `43 22% 85%` `#E2DDD0` / `43 20% 80%` `#D7D1C2` | `143 9% 18%` `#2B332E` / `144 9% 22%` `#323C36` | Hairline borders |
| `--canopy` | `155 49% 16%` `#153E2D` | `154 39% 12%` `#12291F` | Committed focal card and code |
| `--canopy-foreground` | `44 33% 94%` `#F5F2EA` | `42 29% 94%` `#F4F1EA` | Ink on canopy |
| `--canopy-muted` | `144 17% 81%` `#C7D6CD` | `142 15% 75%` `#B5C8BC` | Secondary ink on canopy |
| `--canopy-accent` | `41 79% 61%` `#EAB84B` | `39 87% 62%` `#F2B84B` | Gold ring accent on canopy |
| `--pi` | `32 78% 34%` `#9A5B13` | `39 87% 62%` `#F2B84B` | Pi currency, Supporter, quorum marker |
| `--pi-foreground` | `45 44% 96%` `#FAF8F2` | `47 29% 6%` `#14120B` | Text on `bg-pi` |
| `--pi-soft` | `42 91% 92%` `#FDF1D6` | `39 51% 11%` `#2B210E` | Soft tint for Pi badges and open quorum slots |
| `--destructive` | `6 66% 43%` `#B63525` | `6 77% 64%` `#EA6A5B` | Fake, rejected, destructive |
| `--warning` | `38 92% 46%` `#E19509` | `39 87% 62%` `#F2B84B` | Pending, stalled, caution |
| `--success` | `155 60% 26%` `#1B6B49` | `146 58% 57%` `#52D18A` | Confirmed, live |
| `--info` | `190 62% 27%` `#1A6070` | `188 61% 60%` `#5CC3D6` | In progress, informational |
| `--radius` | `0.5rem` | `0.5rem` | Base control radius |

`--chart-1..5` use a harmonized botanical palette (deep moss, emerald lichen, harvest ochre, deep teal, terracotta earth). Viewport `theme-color` is `#F8F5EE` (Light) and `#101311` (Dark). `body` uses `caret-color: hsl(var(--primary))`; `::selection` uses `hsl(var(--primary) / 0.2)`.

### Named Rules
**The One-Token-System Rule.** Every route and component reads the same semantic HSL tokens. Never reintroduce hardcoded hexes, `--depot-*` variables, or manual `dark:` color overrides in product UI.

**The Committed-Canopy Rule.** One focal panel per page may commit to `bg-canopy text-canopy-foreground` in both themes. Every other surface follows the active Light/Dark theme.

## Typography

- **Editorial Display (`--font-serif`, `--font-display`):** `Source Serif 4` (`normal` + `italic`, weights 400–700), loaded via `next/font/google` as `--font-source-serif`. Used for public/content `<h1>`/`<h2>` display headings, key bento figures, and italic editorial emphasis (ochre `pi`-colored closing phrase in the hero).
- **UI, Body & Operate (`--font-sans`, `--font-body`):** `Barlow` (weights 400–700), loaded as `--font-barlow`. Sentence-case across every button, nav link, form label, badge, table, prose body, and `/app/*` workspace heading.
- **Data & Coordinates:** `tabular-nums` on every live count, Pi balance, date, and percentage. `font-mono` strictly for GPS coordinates, Tree IDs, and code blocks.
- **Minimum readable size:** `12px` (`text-xs`) floor everywhere. No `text-[10px]`, `text-[11px]`, or `text-[0.8rem]`.

Retired fonts: `Barlow Condensed` and `Geist` are removed from `app/layout.tsx`.

### Hierarchy
- **Display:** `Source Serif 4`, 600, `clamp(2.75rem, 8vw, 4.75rem)`, line-height `1.04`, tracking `-0.025em`, sentence case.
- **Headline:** `Source Serif 4`, 600, `clamp(2rem, 5vw, 3rem)`, line-height `1.1`, tracking `-0.02em`.
- **Title:** `Barlow`, 600, `1.25rem–1.5rem`, tracking `-0.015em`.
- **Body:** `Barlow`, 400–600, `0.875rem–1.0625rem`, line-height `1.65–1.7`.
- **Label:** `Barlow`, 500–600, `0.75rem–0.875rem`, sentence case.

## Shape, Elevation & Motion

- **Radii:** `rounded-sm` 6px inner tabs/micro-items; `rounded-md` 8px buttons, inputs, selects, toggles; `rounded-lg` 12px alerts, dialogs, popovers, dropdowns; `rounded-xl` 16px bento cards, Shell, MetricTile, Empty, AuthGate; `rounded-full` badges, icon pills, quorum tracks, and the circular MitiMara tree emblem frame.
- **Elevation:** Flat hairline borders (`border border-border`). No soft drop shadows on cards, menus, or buttons; no `backdrop-blur` glassmorphism. Overlay scrims use semantic `bg-canopy/75`.
- **Motion:** Exponential ease-out `cubic-bezier(0.22, 1, 0.36, 1)`. `prefers-reduced-motion: reduce` uses the targeted calm rule `html { scroll-behavior: auto; }` rather than the retired wildcard `0.01ms` kill switch.
- **Focus:** `ring-2 ring-ring ring-offset-2 ring-offset-background`.

## Signature Visual Mechanisms

1. **Committed Canopy Growth-Rings Card (`components/marketing/growth-rings-visual.tsx`):** An inline SVG of three concentric survival rings on the single intentionally dark-green focal bento panel (`bg-canopy text-canopy-foreground` in both themes): **Day 0 Planting · 30%**, **Day 90 Survival · 35%**, **Day 365 Mature · 35%**. Colors come only from `hsl(var(--canopy-accent))`, `hsl(var(--canopy-foreground))`, and `hsl(var(--canopy-muted))`.
2. **Unified 2-of-3 Verification Quorum Strip (`StalledQuorumStrip`):** A flat `rounded-full` `h-2.5` track visualizing recorded vs open Tree Verifications against a crisp `bg-pi ring-2 ring-card` quorum tick marker.
3. **Lightweight `BrandLogo`:** Renders the official `public/logo.svg` via CSS `mask-image` with `bg-current` inside a two-span wrapper that never masks caller borders or padding, adapting to both themes and cutting ~45–65 KB of repeated inline SVG DOM per SSR page.

## shadcn/ui Component Architecture

All primitives live in `components/ui/*` and use semantic tokens only. Shared conventions: `gap-*` instead of `space-x/y-*`; `size-*` for equal dimensions; `cn()` for overrides; `DropdownMenuGroup` / `SelectGroup` for grouped menus; accessible titles on every Dialog/Drawer/Sheet; icons as `size-4` Lucide components.

- **Harmonized in Slice 1:** `button` (+ `pi` variant), `card`, `badge` (`<span>`, + `pi` variant), `input`, `textarea`, `select`, `tabs`, `alert` (`default`/`destructive`/`warning`/`success`/`info`), `dialog`, `drawer`, `sheet`, `popover`, `dropdown-menu`, `context-menu`, `navigation-menu`, `skeleton`, `progress`, `radio-group`, `sonner`, `input-group`, `bubble`, `form`, `calendar`, `date-picker`, `accordion`, `avatar`.
- **New local primitives in Slice 1:** `empty.tsx` (`Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`), `field.tsx` (`FieldGroup`, `Field`, `FieldLabel`, `FieldTitle`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend`), `segmented-control.tsx` (`SegmentedControl`, `SegmentedControlItem` on `@radix-ui/react-radio-group`).
- **Upgraded app primitives:** `components/app/operate-primitives.tsx` keeps its exported names and prop signatures while moving to sentence-case `font-sans` hierarchy, `Badge`-based `StatusBadge`, `Empty`-based `EmptyState`, `Alert`-based `ErrorStateCard`, and the flat Pi-marker `StalledQuorumStrip`.
- **Overlay safety:** Every class and DOM order required by `components/ui/__tests__/overlay-overflow.test.ts` is preserved.
- **Legacy CSS bridge removed (Slice 4):** `app/globals.css` contains zero `--depot-*` variables or `.depot-operate` rules. Slices 2–4 retired the former prose, surface, display, label, bias, seam, weave, roll, and operate legacy classes plus the public marketing primitives module. New work must not reintroduce legacy classes.
- **OG image templates (Slice 4):** `app/api/og/*` render Botanical Monograph literal tokens (`#153E2D` canopy canvas, `#12291F` deep panels, `#F8F5EE` parchment ink/frame, `#EAB84B` amber accent, `#C7D6CD` canopy muted, `#1A1E1A` ink on amber) with Satori's built-in default sans font, solid hairline borders, and 12px card / 8px badge radii. `CalSans-SemiBold.ttf` is no longer loaded at runtime.

## Migration Status

| Slice | Scope | Status |
|---|---|---|
| **Slice 1** | Foundation tokens + calm reduced motion + `.monograph-prose` + legacy bridge; `Source Serif 4` + `Barlow`; lightweight `BrandLogo`; `ModeToggle`; `Shell`; `SupporterBadge`; harmonized `components/ui/*`; new `empty.tsx`, `field.tsx`, `segmented-control.tsx`, `growth-rings-visual.tsx`; sentence-case `operate-primitives.tsx`; design docs | **Complete** |
| **Slice 2** | Public shell/header/footer/mobile menu, Hero + asymmetric bento home, single-pass `HowItWorks`, unified `/donate` + `/revenue-pots`, `.monograph-prose` content shell, loading/error states, remove `.depot-prose` and `animate-bounce` rules | **Complete** |
| **Slice 3** | Unified Trees explorer, maps, payment UI chrome, Mara AI chat semantic Light/Dark migration; retired the public marketing primitives module and public legacy CSS rules | **Complete** |
| **Slice 4** | `/app/*` workspace layouts and 25 pages, dashboard header/sidebar/5-tab dock, live Light/Dark appearance previews, Botanical Monograph OG templates with Satori default sans font, remove `--depot-*`/`.depot-operate` bridge, final polish | **Complete** |

## Do's and Don'ts

### Do
- **Do** use semantic tokens (`bg-background`, `text-foreground`, `bg-card`, `border-border`, `bg-canopy`, `text-canopy-foreground`, `bg-pi`, `text-pi-foreground`, `bg-pi-soft`, status tokens) exclusively in components.
- **Do** keep literal hex values strictly to the four exemptions where CSS variables cannot apply: MapLibre WebGL paint definitions (`config/map.ts`, `lib/trees/map-utils.ts`, `components/trees/trees-map-layers.ts`, `components/trees/living-grid-layers.ts`), Satori OG templates (`app/api/og/*`), standalone error fallback (`app/global-error.tsx`), and viewport `themeColor` metadata (`app/layout.tsx`).
- **Do** keep long-form copy aligned to `GLOSSARY.md` terms and use Layer 1 plain English on public pages, blogs, and default Mara answers.
- **Do** use `tabular-nums` for live counts, Pi balances, dates, and percentages.
- **Do** compose shadcn primitives (`Empty`, `Field`, `SegmentedControl`, `Alert`, `Badge`, `Tabs`, `Dialog`, `Sheet`, `Drawer`) instead of hand-rolled divs.
- **Do** keep `components/ui/__tests__/overlay-overflow.test.ts` and `components/content/__tests__/readability.test.ts` green as permanent regression guards.

### Don't
- **Don't** place eyebrow labels, kicker pills, or badge rows above `<h1>` or section headings.
- **Don't** use gradient text, soft drop shadows, glassmorphism, hardcoded hexes, `--depot-*` classes, or manual `dark:` color overrides in product UI.
- **Don't** use uppercase condensed display type for workspace or public headings.
- **Don't** drop below `text-xs` (12px) anywhere.
- **Don't** substitute Unicode emoji for `lucide-react` icons.
- **Don't** ship dead "Coming Soon" buttons, stale Testnet copy, fake metrics, or fabricated testimonials.
- **Don't** change existing URLs or dependency manifests as part of design migration slices.
