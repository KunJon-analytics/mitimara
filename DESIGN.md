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

<!-- impeccable:design-map -->
Name: MitiMara
Colors: primary: depot-green #0e3a2e; secondary: depot-ground-dark #09221b; neutral: calico-white #f2efe6; primary: depot-green-deep #09271f; primary: depot-green-raised #144a3b (+8 more in the sidecar)
Fonts: Barlow Condensed (display, headline, title, label); Barlow (body)
Type sizes: display 4.9rem, headline 3rem, title 1.875rem, body 1rem, label 0.875rem
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 40px, 2xl 56px
Radius: none 0px, sm 2px, full 9999px
North Star: "The Backlit Depot Destination Blind"
Rules:
- The Three-Dye Rule. Every public surface pulls exclusively from bottle green, chrome yellow, and bleached calico tones (plus muted tints of those same inks).
- The Rank-by-Inversion Rule. The opening lead course prints dark bottle-green ink on pale bleached calico—even in dark mode—so the primary offer and working actions dominate the first viewport before the eye drops into drenched bottle-green telemetry below.
- The Level-Type Bias Rule. Bias-cut containers apply `transform: skewX(-10deg)` while every direct child label wrapper applies `transform: skewX(10deg)`, preserving sharp `1.5px` borders on all four sides and unclipped keyboard focus rings while keeping text and icons upright...
- The Stalled-Seam Rule. Pending 2-of-3 verification states render as the roll halted mid-step across a full-width chrome-yellow seam band—showing the recorded listing above the seam and the pending verification slots below—turning an abstract quorum rule into the system's...
Don't:
- Don't place kickers, pill badges, or eyebrows above `<h1>` or section headings.
- Don't use gradient text (`bg-clip-text text-transparent`), soft drop shadows, or translucent glassmorphism cards.
- Don't substitute Unicode emoji for UI icons—use crisp `lucide-react` icons in matching weight.
- Don't ship dead "Coming Soon" buttons, stale Testnet copy, or unverified claims/testimonials.
- Don't tint or crop editorial/blog photography inside the dyed cloth frame; mat foreign images cleanly on neutral ground with a hairline border.
- Don't pass user-supplied MDX content into `CustomMDX` while `blockJS: false` is enabled for trusted static `content//*.mdx` interpolation.
Components (9): Primary Bias Button, Outline Bias Button, Live Telemetry Cell, Named Rules, PageHeader, StatusBadge, MetricTile, EmptyState`, `ErrorStateCard`, `AuthGateCard, StalledQuorumStrip
Map: app/globals.css
Map: GLOSSARY.md
Map: components/app/operate-primitives.tsx
Map: lib/app/status-mappers.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
