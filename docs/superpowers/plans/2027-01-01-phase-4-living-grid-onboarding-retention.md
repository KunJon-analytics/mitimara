# Phase 4 Implementation Plan: Living Grid Explorer, First-Run Onboarding & Retention

> **For agentic workers:** Use `subagent-driven-development` / delegated OpenCode Go builders (`opencode-go/deepseek-v4.1-flash`, `variant: "high"`) task-by-task with TDD and atomic commits.

**Goal:** Transform `/trees` into the zoom-adaptive MitiMara Living Grid, replace the cold `/app` dashboard with a 3-path Starter Checklist & H3 Verification Missions, ship a Layer 1 DB-backed `Notification` inbox (+ feature-flagged Layer 2 Pi Notification Center adapter), and add 1-tap privacy-safe Botanical Proof Cards.

**Architecture:** Hybrid H3 + exact authority (`H3CellStats` for Living Grid zoom levels 6–9, `gridDisk` for mission discovery, exact `greatCircleDistance` & `isPublicExactPin` privacy unchanged). Dual-layer notifications persist Layer 1 in PostgreSQL and dispatch Layer 2 strictly behind `PI_NOTIFICATIONS_ENABLED` / `NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED` flags. Zero new npm dependencies.

**Tech Stack:** Next.js App Router, Prisma/PostgreSQL, Tailwind CSS (Botanical Monograph HSL tokens), MapLibre GL / react-map-gl, `h3-js`, Inngest, nuqs, Zod, Vitest, Satori OG.

**Spec:** [2026-12-31-mitimara-killer-app-roadmap.md](../specs/2026-12-31-mitimara-killer-app-roadmap.md) & `.scratch/killer-app-roadmap/phases/04-living-grid-onboarding-retention.md`

---

## Global Constraints

- Base branch: `develop` (`aa0a861`). Active branch: `feat/phase-4-living-grid-onboarding`.
- Zero new dependencies: do NOT modify `package.json` or `pnpm-lock.yaml`.
- Never read, modify, or commit `.env*` files (`.env.example` only).
- Never alter Pi SDK `sandbox` detection (`NODE_ENV !== "production"`).
- Obey `DESIGN.md`: Botanical Monograph semantic HSL tokens only; flat 1px hairlines; zero drop shadows, backdrop-blur, eyebrows above headings, hardcoded hexes outside the 4 exemptions (`config/map.ts`, `lib/trees/map-utils.ts`, `components/trees/trees-map-layers.ts`, `app/api/og/*`, `app/global-error.tsx`, `app/layout.tsx`), or emoji UI icons; `text-xs` (12px) floor; `tabular-nums`; Light (*Herbarium Warmth*) & Dark (*Deep Canopy Night*) parity.
- Keep `config/rules.ts`, `config/site.ts`, and `inngest/client.ts` strictly env-free (`config/__tests__/env-isolation.test.ts`).
- Preserve `components/ui/__tests__/overlay-overflow.test.ts`, `components/content/__tests__/readability.test.ts`, and `config/__tests__/map.test.ts`.
- Actual verify route is `/app/verify-tree` (NOT `/app/verify`).
- Mobile bottom dock (`MOBILE_DOCK_ITEMS`) stays strictly 5 columns — keep `NotificationBell` in `DashboardHeader` and `Notifications` in `SIDEBAR_ACTIVITY_ITEMS` only.
- `User.referrer` is a username string (not FK); no `referralCode` column — referral links always use `?ref=<username>`.
- Approved Ask-First gates:
  1. Prisma schema (`Notification` model + `User` onboarding/notification fields) + migration SQL applied to local/dev DB via `pnpm exec prisma migrate dev --name phase_4_living_grid_onboarding_notifications`. Never run `migrate reset`.
  2. `"in_app_notifications"` added to `Scope` and appended to `Pi.authenticate` ONLY when `NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED === "true"` (default `"false"`).

## Review Focus

1. **Pi Notification Center rate/payload guards:** 300 notifications chunk into 2 requests (`256 + 44`); a User at 48 delivered in 24h is skipped cleanly (no unhandled `403`/throw); a `subroute` missing leading `/` is rejected; bare-host and `/v2`-suffixed `PI_PLATFORM_API_URL` both produce `.../v2/in_app_notifications/notify` (never `/v2/v2`).
2. **Feature flag isolation:** With `PI_NOTIFICATIONS_ENABLED` / `NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED` OFF (`"false"`), zero outbound requests hit `api.minepi.com`, `getPiAuthScopes(false)` returns exact `["payments", "username", "wallet_address"]`, and Layer 1 DB inbox still persists and renders every alert.
3. **Onboarding checklist honesty:** Dismissal persists across reload; a returning User with `>= 1` verified action sees real `ProfileStats` immediately without getting trapped in first-run chrome; endowed Step 1 (*"10 Starter Ecosystem Points credited"*) is always checked.
4. **Living Grid Light/Dark & empty states:** Herbarium Warmth (Light) and Deep Canopy Night (Dark) modes plus zero-tree cells render cleanly at `375px` mobile Pi Browser viewport and desktop, with Safeguard #9 caption present.
5. **Proof Card coordinate privacy:** Sharing a `!isPublicExactPin` milestone card generates an OG card and share payload with zero raw lat/lng coordinates; `hideAmount: true` omits exact Pi amount; `?ref=<username>` attached when signed in.

---

## Tasks

### Task 1: Schema Migration, Feature Flags, Pi Auth Scope Gate, Layer 1 Notification Core & Layer 2 Pi Adapter
- [ ] Create `prisma/schema/notifications.prisma` (`NotificationType`, `Notification`) and extend `prisma/schema/user.prisma` (`onboardingState`, `starterChecklistDismissedAt`, `piNotificationsEnabled`, `notifications`).
- [ ] Run `pnpm exec prisma migrate dev --name phase_4_living_grid_onboarding_notifications`.
- [ ] Add `PI_NOTIFICATIONS_ENABLED` & `NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED` to `env.mjs` and `.env.example`.
- [ ] Add `"in_app_notifications"` to `Scope` (`types/pi.d.ts`), create `lib/pi/auth-scopes.ts`, wire `components/providers/session-provider.tsx`.
- [ ] Create `lib/notifications/{validation,pi-center,store,core,index}.ts`.
- [ ] TDD tests: `lib/pi/__tests__/auth-scopes.test.ts`, `lib/notifications/__tests__/pi-center.test.ts`, `lib/notifications/__tests__/core.test.ts`.
- [ ] Commit atomically.

### Task 2: Layer 1 In-App Notification Inbox UI & Retention Event/Cron Wiring
- [ ] `app/api/me/notifications/route.ts`, `actions/notifications/manage.ts`, `hooks/queries/use-notifications.ts`.
- [ ] `components/app/notification-bell.tsx` in `dashboard-header.tsx`, `Notifications` in `SIDEBAR_ACTIVITY_ITEMS` (`lib/app/nav.ts`, `app-sidebar.tsx`, `dashboard-footer.tsx`). Keep 5-col `MOBILE_DOCK_ITEMS`.
- [ ] `app/app/notifications/page.tsx` + `notifications-inbox.tsx`.
- [ ] `"notifications/user.notify"` in `inngest/client.ts`, `inngest/functions/notifications/user-notification.ts`, registered in `app/api/inngest/route.ts`.
- [ ] Wire all 6 idempotent notification triggers (survival open + 14d/3d reminders, verification verdict, dispute/admin resolution, epoch claimable + new 14d/3d expiry cron `inngest/functions/epochs/notify-expiring-payouts.ts`, bounty funded/rolled-over/swept/3d expiring, referral activated).
- [ ] TDD tests: `lib/notifications/__tests__/triggers.test.ts`, `actions/notifications/__tests__/manage.test.ts`.
- [ ] Commit atomically.
- [ ] Cross-review Tasks 1–2 (`opencode-go/muse-ember-1.1`, `medium`).

### Task 3: Living Grid Explorer (`/trees`) & Initial Payload Optimization
- [ ] `lib/geo/living-grid.ts`, `lib/queries/geo/living-grid.ts`, `app/api/trees/grid/route.ts`.
- [ ] Frozen `LIVING_GRID_CELL_COLORS` in `config/map.ts`, `components/trees/living-grid-layers.ts`, `components/trees/living-grid-cell-sheet.tsx`.
- [ ] Zoom-adaptive hex layers, stage/bounty/time-range filters, Safeguard #9 legend caption in `trees-map.tsx`, `trees-map-legend.tsx`, `trees-filters*.tsx`, `map-search-params.ts`, `public-trees-view.tsx`.
- [ ] `TreesMapSkeleton` in `dynamic-trees-map.tsx`; reduce `/trees` SSR initial payload from 500 trees to Res-6 cell stats + 24 public trees.
- [ ] TDD tests: `lib/geo/__tests__/living-grid.test.ts`, `lib/queries/__tests__/living-grid.test.ts`.
- [ ] Commit atomically.

### Task 4: First-Run `/app` Onboarding & H3 Verification Missions
- [ ] `lib/onboarding/state.ts`, `actions/onboarding/update-onboarding.ts`, extend `lib/queries/profile.ts` & `lib/validations/profile.ts`.
- [ ] `onboarding-role-router.tsx`, `starter-checklist.tsx`, wire into `app/app/page.tsx` & `profile-stats.tsx`.
- [ ] `lib/queries/trees/missions.ts`, `app/api/me/missions/route.ts`, `hooks/queries/use-verification-missions.ts`, `nearby-missions-card.tsx`, `missions-strip.tsx`.
- [ ] TDD tests: `lib/onboarding/__tests__/state.test.ts`, `lib/queries/__tests__/verification-missions.test.ts`.
- [ ] Commit atomically.

### Task 5: 1-Tap Botanical Proof Cards (`Pi.openShareDialog`)
- [ ] `lib/share/proof-card.ts`, `app/api/og/proof/route.tsx`, `components/share/proof-card-share-button.tsx`.
- [ ] Wire into `milestone-timeline.tsx`, `epoch-panel.tsx`, `tranche-claims.tsx`, `bounty-reward-detail-shell.tsx`, and `?ref=<username>` in `share-tree-button.tsx`.
- [ ] TDD tests: `lib/share/__tests__/proof-card.test.ts`, `app/api/og/__tests__/proof-route.test.ts`.
- [ ] Commit atomically.
- [ ] Cross-review Tasks 3–5 (`opencode-go/muse-ember-1.1`, `medium`).

### Task 6: Fresh Verification & Final Tri-Model Cross-Family Merge Review
- [ ] Fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`.
- [ ] Parallel final reviews: `muse-ember-1.1` (`high` visual), `subq-savant-1.5` (`high` whole-branch code), Antigravity `gemini-helium` (`high` high-stakes migration/auth/adapter/privacy).
- [ ] Fix findings, re-verify fresh, report verdicts without pushing or merging.
