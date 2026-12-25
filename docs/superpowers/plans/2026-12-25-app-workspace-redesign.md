# Phase 2 `/app/*` Workspace UX/UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign all 14 `/app/*` routes, Mara Assistant, and shared Auth/Payment/Map components in the **Calibrated Depot Operate** system while fixing all audited UX bugs and keeping backend/Prisma/Pi settlement contracts untouched.

**Architecture:** Lift shared Depot dyes and restrained Operate semantic tokens into `:root`/`.dark` in `app/globals.css` (preserving `.depot-surface` for Phase 1 public routes). Replace the broken `h-screen` + `ScrollArea` + overlapping footer with native scrolling, sticky top header with live Ecosystem Points pill, 5-tab mobile bottom dock, and compact desktop left sidebar. Build reusable pure helpers (`lib/location/status.ts`, `lib/app/status-mappers.ts`, `lib/app/nav.ts`) with Vitest unit tests and Operate UI primitives (`components/app/operate-primitives.tsx`), then migrate routes milestone-by-milestone.

**Tech Stack:** Next.js 16 (App Router), React, TypeScript, Tailwind CSS v4, shadcn/ui (Radix), MapLibre GL + OpenFreeMap, TanStack Query, React Hook Form + Zod, `nuqs`, `lucide-react`, Vitest, `pnpm`.

**Spec:** `docs/superpowers/specs/2026-12-25-app-workspace-redesign-design.md`

## Global Constraints

- Package manager: `pnpm` only; do NOT edit `package.json`, `pnpm-lock.yaml`, `.env*`, Prisma schema/migrations, `app/api/**`, `lib/queries/**`, `actions/**`, or `lib/pi/callbacks.ts`.
- Preserve `window.Pi.createPayment` payloads/metadata/callbacks and `window.Pi.authenticate` scopes verbatim.
- Preserve Phase 1 public routes (`/`, `/donate`, `/revenue-pots`, `/blog`, `/about`, `/roadmap`, `/legal/*`) visually identical.
- Enforce `GLOSSARY.md` canonical terminology; zero Unicode emoji as UI icons (`lucide-react` only); zero kickers/eyebrows above headings; zero drop shadows or `backdrop-blur` glassmorphism.
- All icon-only controls require explicit labels or `aria-label` and `>= 44px` mobile touch ergonomics where interactive.
- Run `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` (+ `pnpm build` at finish).

## Review Focus

- **Phase 1 visual regression:** Lifting Depot tokens into `:root`/`.dark` must NOT alter colors, fonts, spacing, or shadows on `/`, `/donate`, `/revenue-pots`, `/blog`, `/about`, `/roadmap`, or `/legal/*`.
- **Zero-location / equator coordinates:** `(0, 0)` must be treated as valid coordinates in Local Bounty creation when `latitude !== null && longitude !== null`.
- **Hydration & loading flashes:** Admin pages, Report authorization, My Trees, Dashboard stats, and Points Exchange must never flash false "unauthorized", "0", or "empty" states while session/queries are loading or logged out.
- **Pi Payment safety:** `Donate`, `Subscribe`, and `DepositBountyModal` must keep exact `metadata` (`purpose`, `type`) and `createPiPaymentCallbacks(accessToken)` intact while surfacing non-scope errors cleanly.
- **Mobile 390px ergonomics & fixed dock clearance:** No horizontal overflow in tables (`ExchangeDataTable`, `VerificationTable`, `ReferralLeaderboard`), no clipped map popups, and zero content covered by the 5-tab mobile bottom dock or Mara Assistant FAB.

---

### Milestone 1: Tokens, Shared UI Primitives, Pure Helpers & Hooks (TDD)
- [ ] Write failing tests: `lib/location/__tests__/status.test.ts`, `lib/app/__tests__/status-mappers.test.ts`, `lib/app/__tests__/nav.test.ts`.
- [ ] Run `pnpm test` to confirm red.
- [ ] Implement `lib/location/status.ts`, `lib/app/status-mappers.ts`, `lib/app/nav.ts`.
- [ ] Update `app/globals.css`, `components/ui/{button,card,badge,dialog,drawer,sheet,sonner}.tsx`, `components/common/{loading-animation,shell,video-player}.tsx`, `components/map/maplibre-theme.css`.
- [ ] Create `components/app/operate-primitives.tsx`.
- [ ] Update `components/providers/location-provider.tsx` (`retry()`), `hooks/queries/{use-profile,use-my-trees,use-profile-rewards}.ts` (`refetch`, `isFetching`, `error`).
- [ ] Verify `pnpm test`, `pnpm exec tsc --noEmit`, commit.

### Milestone 2: App Shell, Responsive Navigation, Auth/Payment Modals & Mara Assistant
- [ ] Create `app/app/_components/app-sidebar.tsx`.
- [ ] Update `app/app/layout.tsx`, `app/app/_components/{app-layout-container,dashboard-header,dashboard-footer}.tsx`.
- [ ] Update `components/app/{user-nav,user-avatar,user-nav-loading,user-nav-logout}.tsx`.
- [ ] Update `components/auth/login-modal.tsx`, `components/payments/{payment-button,donate,subscribe}.tsx`.
- [ ] Update `components/chat/chat-support.tsx`, `components/ui/chat/expandable-chat.tsx`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 3: Dashboard Home (`/app`) & Shared Geo/Points Gates
- [ ] Update `app/app/page.tsx`, `app/app/_components/{profile-stats,quick-links}.tsx`.
- [ ] Update `app/app/(geo-needed)/_components/{location-error-card,insufficient-points}.tsx`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 4: Plant Tree & Verify Tree
- [ ] Update `app/app/(geo-needed)/plant-tree/**`.
- [ ] Update `app/app/(geo-needed)/verify-tree/**`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 5: Trees Map Explorer & Shared Map Components
- [ ] Update `components/map/{map-pin,tree-map,map-with-radius}.tsx`.
- [ ] Update `app/app/(geo-needed)/trees/**`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 6: Tree Detail, Evidence, Tree Report & My Trees
- [ ] Update `app/app/tree/[treeId]/**` (and create `loading.tsx`).
- [ ] Update `app/app/tree/[treeId]/report/**`.
- [ ] Update `app/app/my-trees/**`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 7: Local Bounties
- [ ] Align `formBSchema` limits/messages in `lib/validations/local-bounty/create.ts`.
- [ ] Create `app/app/(geo-needed)/local-bounty/_components/bounty-nav-tabs.tsx`.
- [ ] Update all files under `app/app/(geo-needed)/local-bounty/**`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 8: Rewards, Exchange, Recommendations, Referrals, Invite, Settings & Admin
- [ ] Update `app/app/rewards/**`, `app/app/exchange/**`.
- [ ] Update `app/app/my-recommendations/**`, `app/app/recommended-tree/[id]/**` (+ `loading.tsx`).
- [ ] Update `app/app/referrals/**`, `app/app/invite/**`.
- [ ] Update `app/app/settings/appearance/**`.
- [ ] Update `app/app/reports/[id]/**`, `app/app/admin/users/[id]/reward/**`.
- [ ] Verify `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, commit.

### Milestone 9: Verification, Visual Capture, Cross-Family Reviews & `DESIGN.md`
- [ ] Run Impeccable detector on changed files.
- [ ] Capture desktop (`1440x900`) & mobile (`390x844`) screenshots (light + dark) including `/` regression check.
- [ ] Dispatch vision-capable cross-family UI review + whole-branch code/payment safety review (`antigravity`: `claude-sonnet-5-5` `medium`).
- [ ] Address material findings and recapture.
- [ ] Update `DESIGN.md` with Phase 2 Calibrated Depot Operate conventions.
- [ ] Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`.
