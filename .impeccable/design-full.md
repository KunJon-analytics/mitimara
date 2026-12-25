---
name: MitiMara
description: Backlit woven destination-blind design system for MitiMara's Pi Mainnet reforestation public site.
colors:
  depot-green: "#0e3a2e"
  depot-green-deep: "#09271f"
  depot-green-raised: "#144a3b"
  depot-ground-dark: "#09221b"
  depot-prose-dark: "#0d2f25"
  chrome-yellow: "#ffd200"
  chrome-yellow-hover: "#f2c400"
  chrome-yellow-ink: "#0b2d23"
  calico-white: "#f2efe6"
  calico-band: "#e7e2d4"
  calico-ink: "#0e2b22"
  calico-muted: "#3a564c"
  on-green-muted: "#c2d4cb"
typography:
  display:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "4.9rem"
    fontWeight: 800
    lineHeight: 0.94
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 0.96
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  label:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.08em"
rounded:
  none: "0px"
  sm: "2px"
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
    backgroundColor: "{colors.chrome-yellow}"
    textColor: "{colors.chrome-yellow-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "12px 24px"
  button-primary-hover:
    backgroundColor: "{colors.chrome-yellow-hover}"
    textColor: "{colors.chrome-yellow-ink}"
  button-outline-calico:
    backgroundColor: "transparent"
    textColor: "{colors.depot-green}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "12px 24px"
  button-outline-green:
    backgroundColor: "transparent"
    textColor: "{colors.chrome-yellow}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "12px 24px"
  header-trim:
    backgroundColor: "{colors.depot-green-deep}"
    textColor: "{colors.calico-white}"
    height: "64px"
    padding: "0px 32px"
  telemetry-cell:
    backgroundColor: "{colors.depot-green-deep}"
    textColor: "{colors.chrome-yellow}"
    rounded: "{rounded.none}"
    padding: "20px"
  course-window:
    backgroundColor: "{colors.depot-green}"
    textColor: "{colors.calico-white}"
    rounded: "{rounded.none}"
    padding: "28px"
---

# Design System: MitiMara

## Overview
**Creative North Star: "The Backlit Depot Destination Blind"**

MitiMara's public site trades speculative Web3 glow and rounded eco-charity SaaS templates for a physical transit destination blind: stacked courses of dyed duck cloth stepping under a fixed viewing window beside a punched brass-eyelet binding strip. The system puts verifiable proof—live Pi Mainnet tree counts, the 2 km 2-of-3 Verification Quorum, and public Revenue Pot allocations—front and center so Pi Browser mobile users understand the mechanism and take action in seconds.

In Phase 1, the design system is scoped via `.depot-surface` in `app/globals.css` across all public routes (`/`, `/donate`, `/revenue-pots`, `/blog`, `/about`, `/roadmap`, and `/legal/*`) while keeping the existing `/app/*` workspace isolated until Phase 2 migration. Both light mode (calico reading grounds alternating with drenched bottle-green telemetry courses) and dark mode (backlit deep bottle-green duck cloth with an inverted bleached-calico lead course) preserve high contrast and identical structural rhythm.

**Key Characteristics:**
- Full-bleed stacked cloth courses separated by double-hairline stitched seams
- Continuous left-edge punched brass-eyelet binding rail running full page height
- Condensed uppercase `Barlow Condensed` display legends paired with readable `Barlow` prose and tabular numerals
- Bias-cut `-10deg` parallelogram buttons and active nav chips carrying level `+10deg` counter-skewed text
- Strict flat textile elevation relying on dye contrast and crisp borders instead of soft drop shadows or glassmorphism

## Colors
A disciplined three-dye palette—bottle-green duck cloth, chrome-yellow stencil legends, and bleached calico prose—keeps every surface grounded and outdoor-legible inside mobile Pi Browser.

### Primary
- **Depot Green** (`#0e3a2e`): Core dyed duck-cloth surface for telemetry bands, the interactive verification roll window, Revenue Pot courses, and dark-mode panels.
- **Depot Green Deep** (`#09271f`): Sticky trim header, bottom footer course, inset telemetry cells, and code blocks.
- **Depot Green Raised** (`#144a3b`): Subtle raised bottle-green step token available for future interactive depth inside dark courses.
- **Chrome Yellow** (`#ffd200`): Reserved for primary actions, live Pi Mainnet telemetry numerals, active route markers, Revenue Pot progress bars, and focus rings.
- **Chrome Yellow Hover** (`#f2c400`): Active hover tone on primary bias-cut buttons.
- **Chrome Yellow Ink** (`#0b2d23`): High-contrast dark ink printed on chrome-yellow buttons and active banners (~10:1+ contrast).

### Secondary
- **Depot Ground Dark** (`#09221b`): Outer canvas background behind `.depot-surface` in dark mode.
- **Depot Prose Dark** (`#0d2f25`): Long-form dark-mode prose and FAQ course surface so extended reading stays calm and backlit.

### Neutral
- **Calico White** (`#f2efe6`): Unbleached-paper/cloth surface for lead inverted hero courses, light-mode prose, and primary light text over green cloth.
- **Calico Band** (`#e7e2d4`): Matted border frame around blog covers, light-mode ledger panels, and the light-mode eyelet binding strip.
- **Calico Ink** (`#0e2b22`): Primary dark-green ink over calico surfaces.
- **Calico Muted** (`#3a564c`): Secondary supporting prose on calico surfaces (~6.8:1+ contrast).
- **On-Green Muted** (`#c2d4cb`): Secondary supporting prose on bottle-green courses (~8.1:1+ contrast).

### Named Rules
**The Three-Dye Rule.** Every public surface pulls exclusively from bottle green, chrome yellow, and bleached calico tones (plus muted tints of those same inks). Never scatter unrelated rainbow status badges or decorative gradients across cards.

**The Rank-by-Inversion Rule.** The opening lead course prints dark bottle-green ink on pale bleached calico—even in dark mode—so the primary offer and working actions dominate the first viewport before the eye drops into drenched bottle-green telemetry below.

## Typography
**Display / Label Font:** `Barlow Condensed` (600, 700, 800) with fallback `Barlow, sans-serif`.
**Body Font:** `Barlow` (400, 500, 600, 700) with fallback `system-ui, sans-serif`.

Condensed uppercase signage lettering mirrors printed transit legends and fits crisp two-to-four-word headlines cleanly inside narrow mobile Pi Browser viewports without awkward wrapping. `Barlow` keeps long-form field guides, FAQs, and donation math effortless to read, and every live metric, Pi total, and stage numeral uses `tabular-nums`.

### Hierarchy
- **Display** (`Barlow Condensed`, 800, `clamp(2.6rem, 9.2vw, 4.9rem)`, line-height `0.94`, tracking `-0.02em`, uppercase): Lead hero headlines on `/`, `/donate`, `/revenue-pots`, and `/blog`.
- **Headline** (`Barlow Condensed`, 800, `1.875rem–3rem`, line-height `0.96`, tracking `-0.015em`, uppercase): Course section titles (`How a Tree Earns Pi`, `Make a One-Time Impact`, `Complete Transparency`).
- **Title** (`Barlow Condensed`, 700–800, `1.25rem–1.875rem`, line-height `1`, uppercase): Panel headings, Revenue Pot names, stage titles, and blog article titles.
- **Body** (`Barlow`, 400–600, `0.875rem–1.0625rem`, line-height `1.65–1.7`, max measure `65–68ch`): Supporting copy, FAQ answers, and MDX field guides.
- **Label** (`Barlow Condensed`, 700, `0.75rem–0.875rem`, line-height `1.2`, tracking `0.08em`, uppercase): Navigation links, button text, telemetry labels, and date stamps.

## Layout
Full-width edge-to-edge top trim header (`64px` tall) and bottom footer frame a centered `max-w-6xl` cloth blind (`border-x` hairline seams). Inside that frame, a slim vertical brass-eyelet binding rail (`28px` mobile / `40px` desktop) flanks a `min-w-0 flex-1` main column composed of stacked full-width cloth courses (`px-4 py-10` mobile, `sm:px-8 sm:py-14`, `lg:px-12`).

- Mobile-first breakpoints: `sm` (`640px`), `md` (`768px`), `lg` (`1024px`), `xl` (`1280px`).
- Telemetry bands use a 2-column grid on mobile scaling to 4 invariant columns on `lg:` desktop (or balanced 2×2 on `/revenue-pots` for the 4 public pots).
- Long-form MDX reading routes (`/about`, `/roadmap`, `/blog/[slug]`, `/legal/*`) constrain copy to `max-w-[68ch]` inside `ContentContainer`.

## Elevation & Depth
Flat textile layering with **zero drop shadows** and **zero backdrop-blur glassmorphism**. Hierarchy comes strictly from surface dye inversion (`#f2efe6` vs `#0e3a2e` vs `#09271f`), double-hairline stitched horizontal seams (`1px` solid trim + `3px` gap + `1px` dashed stitch), and crisp `1px–2px` borders (`#ffd200` at 30–60% on green, `#0e3a2e` at 25–30% on calico). Subtle `4px × 4px` woven cloth CSS textures sit faintly beneath solid dye surfaces without reducing text contrast.

## Shapes
Architectural square edges (`0px` radius) govern courses, panels, telemetry cells, inputs, code blocks, and matted blog cover frames. Interactive primary/secondary buttons and active nav tabs take a `-10deg` horizontal bias parallelogram skew. Circular radii (`9999px`) are reserved exclusively for the preserved MitiMara circular tree emblem and the small `14px–16px` punched brass eyelets along the binding rail.

### Named Rules
**The Level-Type Bias Rule.** Bias-cut containers apply `transform: skewX(-10deg)` while every direct child label wrapper applies `transform: skewX(10deg)`, preserving sharp `1.5px` borders on all four sides and unclipped keyboard focus rings while keeping text and icons upright and level.

## Components
- **Primary Bias Button** (`button-primary`): Solid chrome-yellow (`#ffd200`) `-10deg` parallelogram button with dark bottle-green text (`#0b2d23`), `44px` minimum touch height, `12px 24px` padding, shifting to `#f2c400` on hover with a crisp `2px` focus ring.
- **Outline Bias Button** (`button-outline-calico` / `button-outline-green`): Transparent `-10deg` parallelogram with `1.5px` bottle-green border on calico (or chrome-yellow border on green), inverting fill and text cleanly on hover.
- **Depot Top Trim Header** (`header-trim`): Sticky `64px` deep bottle-green bar (`#09271f`) carrying the circular MitiMara tree emblem + condensed uppercase wordmark, flat desktop nav links with chrome-yellow bias active chip, theme toggle, desktop `Open App` CTA, and `44px × 44px` mobile menu drawer trigger.
- **Live Telemetry Cell** (`telemetry-cell`): Square inset bottle-green cell bordered in `#ffd200/45`, displaying a large condensed chrome-yellow tabular numeral above a crisp uppercase calico label.
- **Stalled Mid-Step Course Window** (`course-window`): Framed viewing window (`312px` mobile / `236px` desktop) translating stacked cloth courses vertically with a mechanical overshoot easing curve (`cubic-bezier(0.22, 1.22, 0.36, 1)`, `420ms`, instant under `prefers-reduced-motion`). Includes accessible roving-tabindex tabs supporting `ArrowRight`, `ArrowLeft`, `Home`, and `End`.
- **Revenue Pot Allocation Bar**: Full-width flat progress bar (`10px` height) on `#071b15` track filled with solid chrome yellow (`#ffd200`) paired with single-line `whitespace-nowrap` tabular balance and percentage share.
- **Field Dispatch Article Row**: Uncropped matted `aspect-video` blog cover image inside a `1.5px` hairline frame (never tinted), paired with tabular date, condensed uppercase title, summary, and bias-cut `Read Article` link.

### Named Rules
**The Stalled-Seam Rule.** Pending 2-of-3 verification states render as the roll halted mid-step across a full-width chrome-yellow seam band—showing the recorded listing above the seam and the pending verification slots below—turning an abstract quorum rule into the system's signature state cue.

## Do's and Don'ts
### Do:
- **Do** keep all public-site copy aligned to `GLOSSARY.md` terms (`User`, `Tree`, `Tree Evidence`, `Tree Verification`, `Verification Quorum`, `Tree Report`, `Ecosystem Points`, `Policing Points`, `Revenue Pot`, `Points Exchange`).
- **Do** use `PaymentButton` (`purpose="donate"` / `"subscribe"`) rather than raw `Donate`/`Subscribe` components on public surfaces so logged-out visitors always see a working action.
- **Do** wrap button text inside `DepotButtonLabel` (or an inner `<span>`) on every `.depot-bias` control so text stays level.
- **Do** keep numeric balances, dates, and pot percentages in `tabular-nums` with `whitespace-nowrap` where inline beside titles.
- **Do** scope Depot Blind overrides inside `.depot-surface` (including portaled Radix sheets) until `/app/*` migrates in Phase 2.
- **Do** honor `prefers-reduced-motion: reduce` by snapping transitions instantaneously.

### Don't:
- **Don't** place kickers, pill badges, or eyebrows above `<h1>` or section headings.
- **Don't** use gradient text (`bg-clip-text text-transparent`), soft drop shadows, or translucent glassmorphism cards.
- **Don't** substitute Unicode emoji for UI icons—use crisp `lucide-react` icons in matching weight.
- **Don't** ship dead "Coming Soon" buttons, stale Testnet copy, or unverified claims/testimonials.
- **Don't** tint or crop editorial/blog photography inside the dyed cloth frame; mat foreign images cleanly on neutral ground with a hairline border.
- **Don't** pass user-supplied MDX content into `CustomMDX` while `blockJS: false` is enabled for trusted static `content/**/*.mdx` interpolation.

## Phase 2: Calibrated Depot Operate (`/app/*`)
The authenticated workspace extends the Backlit Depot Destination Blind identity into **Operate mode** under `.depot-operate` in `app/globals.css`, trading editorial cloth seams and skewed controls for high-clarity daily field utility on mobile Pi Browser and desktop.

### Operate Surfaces & Semantic Tokens
- **Light ground:** `#f2efe6` calico canvas, `#faf8f3` raised card surface, `#e7e2d4` muted/sidebar rail, `#0e2b22` primary ink, `#3a564c` muted ink, `#c4c8be` crisp borders.
- **Dark ground:** `#09221b` deep bottle-green canvas, `#0e3a2e` card surface, `#144a3b` raised/secondary surface, `#f2efe6` primary ink, `#c2d4cb` muted ink.
- **Restrained semantic status tokens (AA contrast in both modes):** emerald (`--success`) for verified/live states, amber (`--warning`) for pending/draft/stalled states, brick-red (`--destructive`) for fake/denied/destructive states, and deep teal (`--info`) for in-progress/informational states.
- **Architectural flatness:** Uniform `2px` radius (`--radius: 0.125rem`), zero drop shadows, zero `backdrop-blur` glassmorphism, zero decorative brass-eyelet rails, and zero `-10deg` button skew inside dense forms, tables, and maps.

### Navigation Topology
- **Native scrolling shell:** Replaces `h-screen` + nested `<ScrollArea>` with native document scrolling and shell-managed bottom clearance (`pb-24 lg:pb-10`).
- **Sticky top trim bar (`DashboardHeader`):** Deep bottle-green (`#09271f`) header with `BrandName variant="depot" homeLink="/app"`, signed-in live Ecosystem Points balance pill (`/app/rewards`), `ModeToggle`, and accessible `UserNav` (explicit `"Sign in"` button when logged out; lifted `Donate`/`Subscribe` modal state when signed in).
- **Mobile 5-tab bottom dock (`< lg`, `DashboardFooter`):** `Home` (`/app`), `Trees` (`/app/trees`), `Plant` (`/app/plant-tree`), `Verify` (`/app/verify-tree`), and `Bounties` (`/app/local-bounty`) with prefix-aware active matching (`isMobileDockItemActive`), safe-area bottom inset padding, and chrome-yellow top active bar.
- **Desktop compact left sidebar (`lg+`, `AppSidebar`):** Sticky `240px` rail exposing `Field Actions` (`Home`, `Trees Map`, `Plant Tree`, `Verify Tree`, `Local Bounties`) and `Your Activity` (`My Trees`, `Rewards & Exchange`, `Tree Recommendations`, `Referrals`, `Appearance`), plus quiet bottom links (`Donate Pi`, `Public Site`, `Telegram`). Active links use a restrained bordered surface (`border-primary/40` / dark `border-[#ffd200]/50` + raised green fill) so chrome yellow remains reserved for the page's primary CTA.

### Operate Primitives (`components/app/operate-primitives.tsx`)
- **`PageHeader`:** Condensed uppercase `Barlow Condensed` `<h1>`, optional `backHref` link, `Barlow` description, and right-aligned action slot.
- **`StatusBadge`:** Semantic flat badge driven by `lib/app/status-mappers.ts` (`getTreeStageMeta`, `getLocalBountyStatusMeta`, `getExchangeStatusMeta`, `getRecommendationStatusMeta`).
- **`MetricTile`:** Flat bordered tile with uppercase label, tabular `Barlow Condensed` value, optional sublabel/icon/href (uniform border, zero side accent bars).
- **`EmptyState`, `ErrorStateCard`, `AuthGateCard`:** Distinct, recoverable states replacing false zero/empty/unauthorized flashes across loading, error, and logged-out views.
- **`StalledQuorumStrip`:** Flat horizontal progress strip visualizing verified vs remaining Tree Verifications against the strict `2`-of-`3` Verification Quorum marker seam.
