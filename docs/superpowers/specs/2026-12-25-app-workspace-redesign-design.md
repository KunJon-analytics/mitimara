# Phase 2: `/app/*` Workspace UX/UI Redesign — Design Specification

**Date:** 2026-12-25
**Branch:** `feat/app-workspace-redesign` (off `develop`)
**Scope:** All 14 `/app/*` routes, Mara Assistant (`components/chat/*`), shared Auth/Payment/Map components, and supporting pure client helpers/hooks.
**Out of Scope (untouched):** Backend API routes (`app/api/**`), Prisma schema/migrations, `lib/queries/**`, server actions (`actions/**`), Pi Payment settlement callbacks/metadata (`lib/pi/callbacks.ts`, `window.Pi.createPayment` payloads), `package.json`/`pnpm-lock.yaml`, `.env*`, and Phase 1 public marketing/content routes (`/`, `/donate`, `/revenue-pots`, `/blog`, `/about`, `/roadmap`, `/legal/*`).

## 1. Visual System: Calibrated Depot Operate

Extends Phase 1's **Backlit Depot Destination Blind** (`DESIGN.md`) into Operate mode:

- **Palette:**
  - Shared Depot dyes: bottle green (`#0e3a2e`), deep bottle green (`#09271f`), raised bottle green (`#144a3b`), chrome yellow (`#ffd200` / hover `#f2c400` / ink `#0b2d23`), bleached calico (`#f2efe6` / band `#e7e2d4` / ink `#0e2b22` / muted `#3a564c`).
  - Light Operate surfaces: canvas `#f2efe6`, raised card `#faf8f3`, muted/sidebar `#e7e2d4`, primary ink `#0e2b22`, muted ink `#3a564c`, subtle structural borders.
  - Dark Operate surfaces: canvas `#09221b`, card `#0e3a2e`, raised `#144a3b`, primary ink `#f2efe6`, muted ink `#c2d4cb`.
  - Restrained semantic status tokens (outdoor-legible in both light and dark modes): verified emerald (`--success`), pending/stalled amber (`--warning`), fraudulent/destructive brick-red (`--destructive`), info teal (`--info`).
- **Typography:** `Barlow Condensed` for page headings, card headings, and tabular telemetry numerals; `Barlow` for all UI body copy, form labels, controls, and tables. `tabular-nums` on every metric, coordinate, distance, balance, and countdown.
- **Shape & Elevation:** Strict flat `0–2px` architectural borders (`--radius: 0.125rem`). Zero soft drop shadows (`shadow-*`) and zero backdrop-blur glassmorphism (`backdrop-blur-*`). Drop decorative brass-eyelet rails and `-10deg` button skew inside dense `/app/*` forms, tables, and cards.
- **Accessibility & Craft:** Zero Unicode emoji as UI icons (`lucide-react` only; `π` currency glyph acceptable where standard). Zero kickers/eyebrows above `<h1>` or section headings. Every icon-only control has an explicit `aria-label` or visible text label and `>= 44px` mobile touch ergonomics where interactive. Honors `prefers-reduced-motion: reduce`.

## 2. Navigation Topology

- **Shell:** Replaces broken `h-screen` + nested `<ScrollArea>` + overlapping fixed footer with native document scrolling under `.depot-operate`. Bottom clearance managed cleanly once by `<main className="min-w-0 flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">`.
- **Sticky Top Header (`DashboardHeader`):** Deep bottle-green (`#09271f`) bar with `BrandName variant="depot" homeLink="/app"`, signed-in live Ecosystem Points pill linking to `/app/rewards`, `ModeToggle`, and accessible `UserNav` (no permanent `<Skeleton>` overlay behind avatar).
- **Mobile Bottom Dock (`< lg`, `DashboardFooter`):** 5 balanced tabs (`Home` `/app`, `Trees` `/app/trees`, `Plant` `/app/plant-tree`, `Verify` `/app/verify-tree`, `Bounties` `/app/local-bounty`) with safe-area padding, chrome-yellow top active bar + label, and prefix-aware active matching via `isAppNavItemActive`.
- **Desktop Left Sidebar (`lg+`, `AppSidebar`):** Compact sticky `lg:w-60` left rail exposing all 10 app sections in 1 click:
  - Field Actions: `Home`, `Trees Map`, `Plant Tree`, `Verify Tree`, `Local Bounties`
  - Your Activity: `My Trees`, `Rewards & Exchange`, `Tree Recommendations`, `Referrals`, `Appearance`
  - Quiet footer links: `Donate Pi`, `Public Site`, `Telegram`
- **User Menu (`UserNav`):** Depot-palette `UserAvatar`, `aria-label="Account menu"`, username + live Ecosystem & Policing Points balances, canonical links, and decoupled `Donate`/`Subscribe` modal state (never nesting Credenza inside `DropdownMenuItem asChild`).

## 3. Canonical Terminology (`GLOSSARY.md`)

Enforced across all `/app/*` copy:
- **User** (never "pioneer" / "account")
- **Tree** (never "planting" / "submission")
- **Tree Evidence** (never "media evidence" / "upload")
- **Tree Verification** (never "review" / "vote")
- **Verification Quorum**
- **Tree Report** (never "flag" / "ticket")
- **Ecosystem Points** (never "MitiMara points" / "referral points" / "Pi tokens" for points earnings)
- **Policing Points**
- **Local Bounty** (never "Bounty Hunt" / "Hunts" / "contest")
- **Pi Payment** (never "tx" / "Pi transaction")
- **Bounty Claim**, **Points Exchange**, **Revenue Pot**, **Mara Assistant**, **Tree Recommendation**, **Admin** (never "team" / "moderator").

## 4. Route-by-Route Redesign & Audited Bug Fixes

1. **Shared Primitives & Hooks:**
   - `lib/location/status.ts`, `lib/app/status-mappers.ts`, `lib/app/nav.ts` (TDD).
   - `components/app/operate-primitives.tsx`: `PageHeader`, `StatusBadge`, `EmptyState`, `AuthGateCard`, `ErrorStateCard`, `MetricTile`, `StalledQuorumStrip`.
   - `LocationProvider` exposes real `retry()` that re-queries `navigator.geolocation`.
   - `useProfile`, `useMyTrees`, `useProfileRewards` expose `refetch`, `isFetching`, `error`.
   - `LoadingAnimation` uses `bg-current`, removes `direction-alternate`, adds `role="status"` + `sr-only`.
   - `VideoPlayer` shows an accessible fallback panel on invalid URLs and responsive `aspect-video`.
   - `maplibre-theme.css` adds responsive popup max-width and 32px+ close button target.
2. **Auth, Payments & Mara Assistant:**
   - `PaymentButton` stops leaking `purpose` DOM prop and forwards `modalDescription` to `Subscribe`.
   - `LoginModal`, `Donate`, `Subscribe` add `aria-label`, handle missing `window.Pi`, add `min`/`step` to amount input, toast non-scope payment errors, remove debug `console.log`, and keep `window.Pi.createPayment` payloads/callbacks untouched.
   - `Mara Assistant` sits cleanly above mobile bottom dock, uses `<h2>`, hides raw `"calling tool: ..."`, and offers 3 starter prompt chips.
3. **Dashboard Home (`/app`) & Shared Gates:**
   - Greeting header (`Welcome back, @{username}` or `MitiMara Workspace` with inline Pi Sign-In strip).
   - `ProfileStats`: real loading skeletons, error retry, 5 `MetricTile` cards (Ecosystem Points, Policing Points, Trees Planted, Trees Verified, Referrals).
   - `QuickLinks`: prominent Plant/Verify pair showing exact stakes/rewards from `config/rules.ts`, plus clean structured links.
   - `InsufficientPoints`: fix 404 `/dashboard` → `/app`, visual shortfall bar, working Subscribe CTA.
   - `LocationErrorCard`: remove `w-[380px]`, calm acquiring state while loading, real `retry()` button.
4. **Plant Tree (`/app/plant-tree`) & Verify Tree (`/app/verify-tree`):**
   - Plant Tree: `PageHeader` with labeled Guide & AI Tree Recommendation buttons (enabled even when low points so users see Subscribe CTA), 3-step inline progress strip, `h-72 sm:h-80` map with tabular coords, `ConfirmTreeModal` with stake/reward breakdown and `outline` Cancel.
   - Verify Tree: Inline Inspection Deck (Tree `#last6`, distance, Local Bounty chip, notes, inline Tree Evidence thumbnails, labeled View Map button) replacing 5 pulsing unlabelled icons; keep form mounted during submission; uppercase monospace Tree Code; accessible Authentic/Fake segmented toggle; inline validation errors.
5. **Trees Map Explorer (`/app/trees`) & Shared Maps:**
   - `MapPin` 44px touch target + safe `stopPropagation`; `TreeMap` readiness guard for `easeTo`; `MapWithRadius` canonical labels + responsive height.
   - Inline toolbar with Tree count, status chips, 1-tap Near Me, Filters drawer exposing Status/Sort/Radius presets; human active-filter labels; fix premature close & misleading toast; include `radius` in `filterKey`; auto-positioned `TreePopup`; responsive wrapped legend; 0-results empty state overlay.
6. **Tree Detail (`/app/tree/[treeId]`), Tree Report (`/app/tree/[treeId]/report`) & My Trees (`/app/my-trees`):**
   - Tree Detail: back link, `StalledQuorumStrip`, inline Tree Evidence section (Tree Code + Copy Code, responsive evidence grid, Remove confirmation dialog with Cancel + `router.refresh()`, Upload Photo with 1 MB limit & `onError`, Add YouTube Video with `router.refresh()`), `AdditionalInfo` with live `accessToken` & 200-char counter, fix outsider Tree Report gap (`PlanterReportTreeLink`), `VerificationTable` empty state & scroll wrapper, clean `not-found.tsx`.
   - Tree Report: distinct auth/loading/error states (fix `"User not found"` flash), 20–1000 char counter, Cancel link, canonical copy.
   - My Trees: fix `/app//tree/${id}` double slash, single hoisted `useMyTrees()` query, distinct auth/loading/error/empty states, tab count badges, distinct stage badge, canonical copy.
7. **Local Bounties (`/app/local-bounty/**`):**
   - Shared `PageHeader` + `BountyNavTabs` + labeled Create CTA; status badges (`Draft`/`Upcoming`/`Live`/`Ended`), formatted dates, non-negative countdown, canonical copy.
   - Create Wizard: align `formBSchema` limits with `createBountySchema` (title 3–60, desc 3–200), fix `(0,0)` location bug, remove mount warning toast, inline fee/stake breakdown from `localBountyLogicConfig`, live `form.watch()` in summary, clean Stepper & FormStates.
   - Detail & Hunt: labeled action buttons, prominent Deposit CTA for drafts, separated Delete Draft danger zone, read-only summary with Edit Details toggle, `router.refresh()` + `NaN` guard in `EditGeneralInfo`, Copy Link fallback alongside Pi share, preserve `window.Pi.createPayment` payload/callbacks, `.toFixed(2) km` in `DistanceText`, Back link in `hunt/page.tsx`, fixed `not-found.tsx` files.
8. **Rewards, Points Exchange, Tree Recommendations, Referrals, Invite, Settings & Admin:**
   - Rewards: balanced 2-col grid, `AuthGateCard`, empty states, canonical copy, labeled pending button.
   - Points Exchange: fix logged-out copy, 4-row Eligibility Checklist, close modal before nav, `overflow-x-auto` table with human labels & pagination indicator, clean `[id]` detail.
   - Tree Recommendations: remove `console.log`, separate auth vs error, manual Refresh + 15s polling while `PENDING`, deduplicate `"Plant This Tree"` CTA, fix image fallback, add `loading.tsx`.
   - Referrals & Invite: loading skeleton, Copy Link + Share via Pi with fallback, leaderboard empty state, safe `/app/invite` layout & canonical copy.
   - Settings Appearance: `PageHeader`, balanced 3-col `radiogroup`, hydration-safe active ring, Depot previews.
   - Admin (`/reports/[id]`, `/admin/users/[id]/reward`): hydration-safe `isPending`, fix `"autorized"` typo, `AuthGateCard`, back links, reason char counter, Resulting Balance Preview + penalty confirmation.

## 5. Preserved Backend Contracts

- All `app/api/**` routes and `lib/queries/**` signatures/select shapes.
- All `actions/**` signatures and return shapes (`createTree`, `editTreeInfo`, `addTreeEvidence`, `deleteTreeEvidence`, `submitVerification`, `createTreeReport`, `recommendTree`, `createBounty`, `updateBountyHunt`, `deleteBountyHunt`, `exchangePoints`, `resolveReport`, `rewardUser`).
- All Pi SDK contracts: `window.Pi.authenticate` scopes, `window.Pi.createPayment` amounts/memos/metadata, `createPiPaymentCallbacks`, `window.Pi.openShareDialog`.
- Next.js 16 async `params: Promise<...>` and `searchParamsParsers` URL keys (`lat`, `lng`, `sort`, `status`, `radius`, `ref`).
- Phase 1 `.depot-surface` public routes remain visually identical.
