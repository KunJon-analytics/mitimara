---
version: 1
slug: "app-marketing-page-tsx"
primary_target: "app/(marketing)/page.tsx"
related_targets: ["app/(marketing)/donate/page.tsx","app/(marketing)/revenue-pots/page.tsx","app/(marketing)/blog/page.tsx","app/(content)/layout.tsx"]
---

# MitiMara Public Site Surface Brief

- **Scope:** Public site Phase 1 — Home (`/`), Donate (`/donate`), Revenue Pots (`/revenue-pots`), Blog (`/blog`, `/blog/[slug]`), About (`/about`), Roadmap (`/roadmap`), Legal (`/legal/*`), shared marketing navigation and footer.
- **Mode:** Persuade (`/`, `/donate`, `/revenue-pots`) and Read (`/blog`, `/about`, `/roadmap`, `/legal/*`).
- **Audience & Job:** Pi Browser mobile users on live Pi Mainnet evaluating MitiMara's 2-of-3 physical tree verification mechanism and taking working actions (sign in via Pi Browser, explore verified trees, inspect Revenue Pots, donate Pi).
- **Proof:** Live database counts from `getSiteStats()` and `getPublicOpenPots()`, `ACTIVE_COUNTRIES` (`29`), domain rules in `config/rules.ts`, Pi Explorer wallet link, GitHub open-source repo, and published MDX guides.
- **Constraints:** UI/UX only; keep backend/Prisma/Pi auth & payments untouched; preserve AdSense, circular `BrandLogo`, and light + dark mode; canonical `GLOSSARY.md` terms; no fabricated testimonials or dead "Coming Soon" buttons.
- **Critique References:** `.impeccable/mocks/decision/challenger-depot-blind.png` and `.impeccable/reference/operate-c-depot-blind-courses-hero.webp`.

## Direction contract

- **THESIS:** MitiMara's public site is a backlit woven Depot Destination Blind where stacked bias-cut cloth courses step visitors from live Pi Mainnet proof through the 2-of-3 physical Verification Quorum into working Pi Browser and Donate actions—refusing generic green SaaS cards and neon Web3 hype.
- **OWN-WORLD:** Strict three-dye cloth palette (`#0E3A2E` bottle-green duck cloth, `#FFD200` chrome-yellow legends and primary actions, `#F2EFE6` bleached calico prose; backlit `#09221B`/`#0E3A2E` duck cloth ground in dark mode), condensed uppercase `Barlow Condensed` display paired with readable `Barlow` body and tabular numerals, `-10deg` bias-cut parallelogram controls with level text inside, stitched double-hairline course seams, punched brass-eyelet left binding rail, and rank-by-inversion where the lead panel alone prints dark on pale calico.
- **STORY:** A mobile Pi Browser visitor sees live Mainnet totals and understands the 2 km 2-of-3 Verification Quorum within seconds, steps interactively through the 4-stage verification roll (including the mid-step stalled seam for pending trees awaiting a 2nd verifier), verifies open Pi Revenue Pot splits, and clicks directly into Start in Pi Browser, Explore Verified Trees, or Donate Pi.
- **FIRST VIEWPORT:** Edge-to-edge bottle-green top trim bar (`MitiMara` circular tree emblem + wordmark, concise links, theme toggle, mobile menu) over a slim left brass-eyelet binding tape and an inverted bleached-calico lead course with display headline `"PLANT REAL TREES. VERIFY 2 OF 3. EARN PI."`, plain-language summary, and two bias-cut working buttons (`Start in Pi Browser` solid chrome yellow + `Explore Verified Trees` crisp bottle-green outline), directly above the stitched-seam bottle-green live Mainnet telemetry course and the opening of Stage 01 below the fold.
- **FORM:** Depot Blind (`operate-c-depot-blind-courses`, competitive catalog alternate chosen by user); seed:776fefd9fb91bf22.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
