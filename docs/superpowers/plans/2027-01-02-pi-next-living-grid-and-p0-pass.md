# Pi Next Living Grid, Workspace Overhaul, SEO/AEO & Stale U2A Payment Reconciliation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reposition MitiMara's front door and `/app` workspace around Pi's KYC'd-Pioneer, H3-indexed Living Grid & survival-escrowed tree network (while reserving multi-mission expansion strictly for `/roadmap` and the hackathon pitch), harden SEO/AEO/JSON-LD & host redirects, and ship a fail-closed, bounded Inngest cron reconciling stale `INITIALIZED` U2A payments ahead of the Tue Jan 5, 2027 Pi Next Hackathon submission.

**Architecture:** Seven independently testable tasks split into Batch A (`Tasks 1–4`: `WS5` payments/Inngest, `WS1` truth docs/roadmap/Mara/`impeccable`, `WS4` SEO/AEO/JSON-LD/host redirect) and Batch B (`Tasks 5–7`: `WS2` front door/Living Grid/Mara spotlight/`/donate`, `WS3` adoption-aware onboarding, 5-tab mobile dock, empty states, plain-English cleanup). All changes reuse existing Prisma models (`Payment`, `TreeAdoption`, `HexAdoption`, `Grove`, `User.onboardingState` JSON) and Botanical Monograph semantic tokens with zero schema migrations or package changes.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, Prisma/Neon, Inngest, Vitest, MapLibre GL, AI SDK, Impeccable.

**Spec:** [docs/superpowers/specs/2027-01-02-pi-next-living-grid-and-p0-pass-design.md](../specs/2027-01-02-pi-next-living-grid-and-p0-pass-design.md)

## Global Constraints

- **Zero Prisma schema or migration changes** (no new tables, columns, enums, or indexes).
- **Zero dependency changes** (`package.json` and `pnpm-lock.yaml` untouched).
- **Zero URL path renames** (keep `/trees`, `/groves`, `/donate`, `/revenue-pots`, `/blog`, `/docs`, `/roadmap`, `/app/*` intact).
- **Exact domain rules preserved:** Physical check distance stays `50 m` standard / `100 m` adaptive; revenue split stays `70/5/5/20`; `Pi.Ads` stays flag-off (never marketed active); payment settlement math and A2U payout logic stay untouched.
- **Hard claim guardrails:** State *"Pi KYC proves personhood, not honesty or proximity"*; never claim certified carbon credits, legal land/tree ownership, paid verification, bought Trust Scores, active `Pi.Ads`, or roadmap missions (weekly care tasks, hex leagues, followed-hex alerts, waste/water/cleanup) as live.
- **Botanical Monograph (`DESIGN.md`):** Semantic HSL tokens only (no hardcoded hexes outside the 4 exemptions), no eyebrows/kickers above headings, no drop shadows/glassmorphism, no emojis as UI icons, `>= 12px` type floor, no dead disabled buttons, Light/Dark parity.
- **Env isolation (`config/__tests__/env-isolation.test.ts`):** Zero runtime imports of `@/env.mjs`, `@/lib/prisma`, `next`, or telegram in `lib/{seo,ai,geo,…}`; frozen `siteConfig` without `url`/`ogImage` keys or hardcoded `\d+ countries`.
- **Inngest efficiency (`inngest/functions/__tests__/efficiency.test.ts`):** Exact registry count (`37 → 38`), exact cron pins, no `cron: "*/5 * * * *"`, `cron: "0 2 * * *"` restricted strictly to `escalate-unverified-milestones.ts`, single `deleteMediaFile`, `PAYOUT_CONCURRENCY = { limit: 1 }`.
- **Rollout target:** `feat/pi-next-living-grid-pass` → `develop` → `testnet.mitimara.com` QA → **explicit founder approval** to merge & deploy to `main` (`https://www.mitimara.com`) before **Tue, Jan 5, 2027, 11:59 PM PST**.
- **Priority / cut line:** Run Batch A (`Tasks 1–4`) first, then Batch B (`Tasks 5–7`). `WS1`, `WS4`, `WS5`, and `WS2`/`WS3` P0s are submission-blocking; only secondary `/donate` layout polish and P2 copy tweaks may defer post-submission.
- **Model routing (`docs/AI_SETUP_AND_WORKFLOW.md`):** Builders `opencode-go/deepseek-v4.1-flash` (`high`); per-task review `opencode-go/muse-ember-1.1` (`medium`); Light/Dark screenshot review `opencode-go/muse-ember-1.1` (`high`); whole-branch & high-stakes merge review `antigravity: gemini-helium` (`thought_level: "high"`). Never use `glm-5.3`, `glm-5.4`, `*-free`, or `*-contributor*`.
- **Privacy & shell:** Never read `.env*` files (`.env.example` only); never run Neon writes; PowerShell 5.1 shell (`;` instead of `&&`).
- **Pre-merge checks:** Run `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` fresh before claiming completion.

## Review Focus

1. **Stale `INITIALIZED` U2A row that was actually paid on-chain (`transaction !== null`)** → must auto-complete via `settlement.recoverIncomplete(paymentId)` and NEVER cancel (pinned in Task 1).
2. **Stale `INITIALIZED` U2A `ADOPT_TREE`/`ADOPT_HEX` row hitting Pi `409`/`404` during cancel, Pi `404` on `getPayment` (`<72h` vs `>=72h`), or 3 consecutive Pi `503` outages** → must re-verify Pi snapshot once on cancel conflict before local cancel, defer `<72h` 404s, cancel `>=72h` 404s (releasing `PENDING` adoptions), fail closed and break early after 3 consecutive `unavailable` errors, and exclude all A2U types (pinned in Task 1).
3. **DB outage or missing grove on SEO/AEO routes (`/sitemap.xml`, `/llms.txt`, `/embed/groves/[slug]`)** → `sitemap.ts` and `llms.txt` must fall back cleanly instead of HTTP 500, and missing embed groves must call `notFound()` rather than returning HTTP 200 soft-404 (pinned in Task 4).
4. **Clicking `/` "Ask Mara" spotlight on first load AND a second time after closing the drawer (including as an unauthenticated guest)** → `mitimara:open-mara` must mount/open Mara via `ChatSupportLauncher` AND reopen `ChatSupport` when already mounted and closed, while staying suppressed on `/embed/*` (pinned in Task 5).
5. **Returning user with active `TreeAdoption` / `HexAdoption` / `Grove` (zero planted/verified trees) AND user who clicked `"Skip for now"` on the role router** → older `/api/me/profile` payloads lacking the 3 new count fields must parse with `.default(0)`; active adopters/grove sponsors must tick `first_action` and count as `isReturningActiveUser`; `"Skip for now"` must persist `roleRouterDismissedAt` without setting `starterChecklistDismissedAt`, keeping the checklist visible on return visits with a `"Choose a path"` re-open trigger (pinned in Task 6).

---

## File Map

- **Batch A · WS5 (Payments & Inngest):**
  - Modify: `lib/payments/types/ports.ts`, `lib/payments/adapters/prisma-payments.ts`, `lib/payments/testing/stores-u2a.ts`, `lib/payments/workers/index.ts`, `lib/payments/index.ts`, `app/api/inngest/route.ts`, `inngest/functions/__tests__/efficiency.test.ts`, `lib/payments/__tests__/adapters-prisma-payments.test.ts`
  - Create: `lib/payments/workers/reconcile-stale-u2a.ts`, `inngest/functions/payments/reconcile-stale-u2a.ts`, `lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts`
- **Batch A · WS1 (Positioning, Roadmap, Mara, Design Sidecar):**
  - Modify: `.agents/product-marketing.md`, `PRODUCT.md`, `content/roadmap.mdx`, `lib/seo/llms-txt.ts`, `lib/ai/knowledge.ts`, `.impeccable/design.json`, `lib/seo/__tests__/llms-txt.test.ts`, `lib/seo/__tests__/groves-seo.test.ts`, `lib/ai/__tests__/rules-mara.test.ts`
- **Batch A · WS4 (SEO, AEO, JSON-LD, Host Redirect):**
  - Modify: `app/sitemap.ts`, `app/llms.txt/route.ts`, `app/embed/groves/[slug]/page.tsx`, `lib/seo/json-ld.ts`, `app/(marketing)/groves/page.tsx`, `app/shared-metadata.ts`, `app/(marketing)/page.tsx`, `app/(marketing)/donate/page.tsx`, `app/(marketing)/trees/page.tsx`, `app/(marketing)/revenue-pots/page.tsx`, `app/robots.ts`, `app/(marketing)/blog/feed.xml/route.ts`, `next.config.ts`, `lib/seo/__tests__/json-ld.test.ts`, `lib/seo/__tests__/groves-seo.test.ts`
  - Create: `lib/seo/__tests__/routes-hardening.test.ts`
- **Batch B · WS2 (Front Door, Living Grid Nav, Mara Spotlight, `/donate`, `/trees`, `/groves`):**
  - Modify: `components/marketing/layout/marketing-nav-links.tsx`, `components/marketing/layout/marketing-menu.tsx`, `components/marketing/layout/marketing-footer.tsx`, `components/marketing/home/hero.tsx`, `components/marketing/home/stats.tsx`, `components/marketing/home/how-it-works.tsx`, `components/marketing/home/faqs.tsx`, `app/(marketing)/page.tsx`, `components/chat/chat-support-launcher.tsx`, `components/chat/chat-support.tsx`, `app/(marketing)/donate/page.tsx`, `app/(marketing)/donate/_components/donate-hero.tsx`, `app/(marketing)/donate/_components/adoption-discovery.tsx`, `app/(marketing)/trees/_components/public-trees-cta-course.tsx`, `app/(marketing)/trees/_components/public-trees-nearby-banner.tsx`, `app/(marketing)/groves/page.tsx`
  - Create: `components/marketing/home/mara-spotlight.tsx`, `components/chat/__tests__/mara-open-event.test.ts`, `app/(marketing)/trees/_components/__tests__/public-trees-nearby-banner.test.ts`
- **Batch B · WS3 (Onboarding State, `/app` Dock, Empty States, Plain English):**
  - Modify: `lib/queries/profile.ts`, `lib/validations/profile.ts`, `lib/onboarding/state.ts`, `lib/onboarding/store.ts`, `actions/onboarding/update-onboarding.ts`, `lib/onboarding/__tests__/state.test.ts`, `actions/onboarding/__tests__/update-onboarding.test.ts`, `lib/queries/__tests__/queries-profile-rewards.test.ts`, `lib/app/nav.ts`, `app/app/_components/quick-links.tsx`, `app/app/_components/workspace-home.tsx`, `app/app/_components/onboarding-role-router.tsx`, `app/app/_components/starter-checklist.tsx`, `components/app/operate-primitives.tsx`, `components/auth/login-modal.tsx`, `app/app/(geo-needed)/verify-tree/_components/no-nearby-tree.tsx`, `app/app/_components/nearby-missions-card.tsx`, `app/app/tree/[treeId]/_component/tree-location-card.tsx`, `app/app/groves/_components/groves-page-content.tsx`, `app/app/groves/create/_components/create-grove-wizard.tsx`, `app/app/(geo-needed)/local-bounty/create/_components/form-a.tsx`, `app/app/tree/[treeId]/_component/milestone-timeline.tsx`, `app/app/tree/[treeId]/_component/add-image-evidence-form.tsx`

---

### Task 1 (Batch A · WS5 Part 1): Store Port `findStaleInitializedU2A` + `reconcileStaleInitializedU2A` Worker

**Files:**
- Modify: `lib/payments/types/ports.ts` (`PiPaymentStorePort`)
- Modify: `lib/payments/adapters/prisma-payments.ts` (`createPrismaPaymentStore` / `findStaleInitializedU2A`)
- Modify: `lib/payments/testing/stores-u2a.ts` (in-memory mirror)
- Create: `lib/payments/workers/reconcile-stale-u2a.ts`
- Modify: `lib/payments/workers/index.ts` (export worker & constants)
- Modify: `lib/payments/index.ts` (wire `reconcileStaleInitializedU2A` onto `paymentWorkers`)
- Create: `lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts`
- Modify: `lib/payments/__tests__/adapters-prisma-payments.test.ts`

**Interfaces:**
- Consumes: `U2A_PAYMENT_TYPES` and `U2APaymentType` from `lib/payments/types/domain.ts:9-14`; `PaymentPortError` from `lib/payments/types/ports.ts`; `settlement.recoverIncomplete(paymentId)` from `lib/payments/core/u2a.ts:401-408`; `stores.payments.cancelU2A(paymentId)` from `lib/payments/adapters/prisma-payments.ts:752-788`; `piPlatform.getPayment(paymentId)` from `lib/payments/adapters/pi-http.ts:244-256`.
- Produces:
  - `export type StaleInitializedU2APayment = { paymentId: string; type: U2APaymentType; purposeId: string; createdAt: Date };`
  - `PiPaymentStorePort.findStaleInitializedU2A(input: { olderThan: Date; limit: number }): Promise<StaleInitializedU2APayment[]>`
  - `STALE_U2A_THRESHOLD_HOURS = 24`, `PURGE_404_GRACE_HOURS = 72`, `STALE_U2A_BATCH_SIZE = 25`, `CONSECUTIVE_UNAVAILABLE_LIMIT = 3`
  - `export type ReconcileStaleU2AResult = { scanned: number; completed: number; alreadyCompleted: number; cancelled: number; cancelledNotFound: number; deferred: number; failed: number };`
  - `reconcileStaleInitializedU2A(deps, options?: { now?: Date; thresholdHours?: number; purge404GraceHours?: number; limit?: number }): Promise<ReconcileStaleU2AResult>`

- [ ] **Step 1: Write failing unit tests for the store query and worker decision table**
  - In `lib/payments/__tests__/adapters-prisma-payments.test.ts`, add test `"findStaleInitializedU2A filters strictly to U2A types, status INITIALIZED, olderThan, ascending createdAt, and limit"`: asserts `prisma.payment.findMany` called with `{ where: { status: "INITIALIZED", type: { in: [...U2A_PAYMENT_TYPES] }, createdAt: { lte: olderThan } }, orderBy: { createdAt: "asc" }, take: 25, select: { paymentId: true, type: true, purposeId: true, createdAt: true } }`.
  - Create `lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts` pinning all 7 behaviors (including Review Focus #1 and #2):
    1. **Paid on-chain (`transaction !== null`):** calls `settlement.recoverIncomplete`, increments `completed` (or `alreadyCompleted`), never calls `cancelU2A`.
    2. **Abandoned (`transaction === null`) on `ADOPT_TREE` & `ADOPT_HEX`:** cancels on Pi via `recoverIncomplete`, transitions payment to `CANCELLED`, and cancels linked `PENDING` adoption row (`status === "CANCELLED"`), increments `cancelled`.
    3. **Abandoned `LOCAL_BOUNTY`:** cancels payment row only; linked bounty remains untouched (`paymentId === null`).
    4. **Mid-flight cancel `409`/`404` race:** re-fetches `piPlatform.getPayment(paymentId)` **once**; calls `stores.payments.cancelU2A` ONLY when `transaction === null && (status.cancelled || status.userCancelled)`; if `transaction !== null` or still uncancelled, leaves row `INITIALIZED` and increments `failed`.
    5. **Pi `getPayment` 404 (`PaymentPortError("pi_platform", "not_found")`):** cancels locally (`cancelledNotFound++`) when `createdAt <= now - 72h`; leaves `INITIALIZED` (`deferred++`) when younger than 72h.
    6. **Pi `5xx`/timeout/malformed (`unavailable`):** fails closed (row remains `INITIALIZED`, `failed++`); resets consecutive counter on non-unavailable result; **breaks early after 3 consecutive `unavailable` errors** returning partial summary.
    7. **A2U exclusion & batch cap:** ignores `EPOCH_PAYOUT`, `CLAIM_REWARD`, `ADOPTION_BONUS`, `POINTS_EXCHANGE`; processes at most `STALE_U2A_BATCH_SIZE` (`25`) oldest rows per run.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `pnpm test lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts lib/payments/__tests__/adapters-prisma-payments.test.ts`
  - Expected: FAIL (`findStaleInitializedU2A` / `reconcile-stale-u2a` missing).

- [ ] **Step 3: Implement `findStaleInitializedU2A` across port, Prisma adapter, and fake store**
  - Add `StaleInitializedU2APayment` and `findStaleInitializedU2A` to `lib/payments/types/ports.ts`.
  - Implement bounded `findMany` in `lib/payments/adapters/prisma-payments.ts` (follow `prisma-pot-reconcile.ts:282-298` style; preserve all existing methods verbatim, especially `cancelU2A` at `:752-788`).
  - Mirror in `lib/payments/testing/stores-u2a.ts` (filter `status === "INITIALIZED"`, `U2A_PAYMENT_TYPES.includes(row.type)`, `createdAt <= olderThan`, sort ascending, slice `limit`).

- [ ] **Step 4: Implement `lib/payments/workers/reconcile-stale-u2a.ts` and export/wire**
  - Export env-free constants (`STALE_U2A_THRESHOLD_HOURS = 24`, `PURGE_404_GRACE_HOURS = 72`, `STALE_U2A_BATCH_SIZE = 25`, `CONSECUTIVE_UNAVAILABLE_LIMIT = 3`), `ReconcileStaleU2AResult`, and `reconcileStaleInitializedU2A(deps, options)` implementing the exact 4-branch fail-closed decision table + 3-consecutive-unavailable early break + structured non-PII `console.warn`/`console.error` summary (never log UIDs, wallets, or tokens).
  - Export from `lib/payments/workers/index.ts` and wire `reconcileStaleInitializedU2A` onto `paymentWorkers` in `lib/payments/index.ts`.

- [ ] **Step 5: Verify tests pass and commit**
  - Run: `pnpm test lib/payments/__tests__/workers-reconcile-stale-u2a.test.ts lib/payments/__tests__/adapters-prisma-payments.test.ts lib/payments/__tests__/core-recover.test.ts lib/payments/__tests__/core-cancel.test.ts`
  - Expected: PASS.
  - Commit: `git add lib/payments/ && git commit -m "feat(payments): add stale INITIALIZED U2A reconciliation worker"`

---

### Task 2 (Batch A · WS5 Part 2): Inngest Stale-U2A Cron (`"10 */12 * * *"`) & Efficiency Pin

**Files:**
- Create: `inngest/functions/payments/reconcile-stale-u2a.ts`
- Modify: `app/api/inngest/route.ts`
- Modify: `inngest/functions/__tests__/efficiency.test.ts`

**Interfaces:**
- Consumes: `inngest` from `@/inngest/client`; `paymentWorkers.reconcileStaleInitializedU2A` from Task 1 (`@/lib/payments`).
- Produces: `export const reconcileStaleU2APayments` (Inngest function id `"payments/reconcile-stale-u2a"`, cron `"10 */12 * * *"`, `retries: 1`, single `step.run("reconcile-stale-u2a-payments", ...)`).

- [ ] **Step 1: Update `inngest/functions/__tests__/efficiency.test.ts` (TDD red)**
  - Add `"reconcileStaleU2APayments"` to the exact expected registry list (`37 → 38` functions).
  - Add cron pin asserting `inngest/functions/payments/reconcile-stale-u2a.ts` contains `cron: "10 */12 * * *"`.

- [ ] **Step 2: Run efficiency test to verify failure**
  - Run: `pnpm test inngest/functions/__tests__/efficiency.test.ts`
  - Expected: FAIL (missing `reconcileStaleU2APayments` in `route.ts` and missing file).

- [ ] **Step 3: Create `inngest/functions/payments/reconcile-stale-u2a.ts` and register in `app/api/inngest/route.ts`**
  - Follow `inngest/functions/pots/reconcile-uncredited-pots.ts:6-19` shape exactly: `{ id: "payments/reconcile-stale-u2a", retries: 1 }`, `{ cron: "10 */12 * * *" }`, single `step.run("reconcile-stale-u2a-payments", () => paymentWorkers.reconcileStaleInitializedU2A())`.
  - Import and append `reconcileStaleU2APayments` to `functions: [...]` in `app/api/inngest/route.ts` (keep all other 37 entries untouched).

- [ ] **Step 4: Run efficiency test + payment tests and commit**
  - Run: `pnpm test inngest/functions/__tests__/efficiency.test.ts`
  - Expected: PASS.
  - Commit: `git add inngest/functions/payments/reconcile-stale-u2a.ts app/api/inngest/route.ts inngest/functions/__tests__/efficiency.test.ts && git commit -m "feat(inngest): schedule stale INITIALIZED U2A reconciler every 12h"`

---

### Task 3 (Batch A · WS1): Truth Docs, `/roadmap`, `llms.txt`, Mara Knowledge & Impeccable Sidecar

**Files:**
- Modify: `.agents/product-marketing.md` (bump `v6 → v7` + changelog)
- Modify: `PRODUCT.md`
- Modify: `content/roadmap.mdx`
- Modify: `lib/seo/llms-txt.ts`
- Modify: `lib/ai/knowledge.ts`
- Modify: `lib/seo/__tests__/llms-txt.test.ts`
- Modify: `lib/seo/__tests__/groves-seo.test.ts`
- Modify: `lib/ai/__tests__/rules-mara.test.ts`
- Modify: `.impeccable/design.json` (regenerated via `impeccable document`; `DESIGN.md` untouched)

**Interfaces:**
- Consumes: Approved thesis + guardrail from Spec §1 & §5 (`WS1`); live facts from `config/rules.ts` and `docs/DB_STATS.md`.
- Produces: Canonical v7 positioning string, *"Pi KYC proves personhood, not honesty or proximity"* guardrail, and live-vs-roadmap boundary across docs, `llms.txt`, and Mara knowledge (consumed by Tasks 5–7 copy and Pi Next listing assets).

- [ ] **Step 1: Add/update failing assertions in `llms-txt.test.ts` and `rules-mara.test.ts`**
  - Assert `llms.txt` output includes `"KYC proves personhood, not honesty or proximity"` (or exact thesis phrase), clearly frames multi-mission expansion (waste, water, cleanup) & weekly care/hex leagues as planned/roadmap (not live), and keeps all existing config-interpolated rules + `groves-seo.test.ts` assertions intact.
  - Assert Mara compiled knowledge (`lib/ai/knowledge.ts`) carries the KYC guardrail and live-vs-roadmap boundary (zero `@/env.mjs` / `@/lib/prisma` imports!).

- [ ] **Step 2: Run targeted tests to verify failure**
  - Run: `pnpm test lib/seo/__tests__/llms-txt.test.ts lib/seo/__tests__/groves-seo.test.ts lib/ai/__tests__/rules-mara.test.ts`
  - Expected: FAIL on new thesis/guardrail assertions.

- [ ] **Step 3: Update truth docs, `/roadmap`, `llms-txt.ts`, and `knowledge.ts`**
  - `.agents/product-marketing.md`: bump `Document version: v7`, `Last updated: 2027-01-02`, prepend changelog entry; update Product Overview, Target Audience (add field teams/school clubs/estate & church groups/mobile locals + smallholders + diaspora sponsors), Differentiation, Brand Values (*"KYC proves personhood, not honesty or proximity"*), and explicitly classify weekly care tasks, hex leagues, followed-hex alerts, sponsor analytics, and waste/water/cleanup missions as planned roadmap (not live).
  - `PRODUCT.md`: replace hardcoded `29 countries` (`:18`) and `ACTIVE_COUNTRIES = 29` (`:41`) with live DB country count (`getSiteStats().activeCountries`); add Release 3 live truth (Adopt-a-Tree, Adopt-a-Hex, Persistent Sponsor Groves, Res-9 GeoJSON audit packs, Verified Impact Widgets, flag-off `Pi.Ads`) + new thesis & guardrail.
  - `content/roadmap.mdx`: keep Releases 1, 2, 3 clearly **Live on Pi Mainnet**; add **Next — Living Grid Weekly Loops (Planned, Post-Density)** (dry-season watering/damage checks, hex leagues, followed-hex alerts, sponsor analytics, non-extractive badges) and **Later — Multi-Mission Network (Post-Density Exploration)** (waste, water, cleanup missions once hex density is proven). Zero dates, zero dead buttons.
  - `lib/seo/llms-txt.ts` & `lib/ai/knowledge.ts`: add updated thesis, *"Pi KYC proves personhood, not honesty or proximity"* guardrail, and live-vs-roadmap separation while preserving all existing interpolated numbers and env isolation.

- [ ] **Step 4: Refresh `.impeccable/design.json` sidecar (preserving `DESIGN.md` verbatim)**
  - Run `.agents/skills/impeccable/scripts/impeccable.cmd document` (or follow `.agents/skills/impeccable/reference/document.md` so `DESIGN.md` itself is untouched and only `.impeccable/design.json` refreshes).
  - Verify `.agents/skills/impeccable/scripts/impeccable.cmd doctor --json` outputs `"findings": []`.

- [ ] **Step 5: Verify tests & env isolation and commit**
  - Run: `pnpm test lib/seo/__tests__/llms-txt.test.ts lib/seo/__tests__/groves-seo.test.ts lib/ai/__tests__/rules-mara.test.ts config/__tests__/env-isolation.test.ts`
  - Expected: PASS; `git diff DESIGN.md` is empty.
  - Commit: `git add .agents/product-marketing.md PRODUCT.md content/roadmap.mdx lib/seo/llms-txt.ts lib/ai/knowledge.ts lib/seo/__tests__/ lib/ai/__tests__/rules-mara.test.ts .impeccable/design.json && git commit -m "docs,ai,seo: adopt Living Grid thesis, KYC guardrail, and refresh design sidecar"`

---

### Task 4 (Batch A · WS4): SEO, AEO, JSON-LD Hardening, Embed `notFound()`, RSS Fix & `mitimara.vercel.app` 308

**Files:**
- Modify: `app/sitemap.ts`, `app/llms.txt/route.ts`, `app/embed/groves/[slug]/page.tsx`, `lib/seo/json-ld.ts`, `app/(marketing)/groves/page.tsx`, `app/shared-metadata.ts`, `app/(marketing)/page.tsx`, `app/(marketing)/donate/page.tsx`, `app/(marketing)/trees/page.tsx`, `app/(marketing)/revenue-pots/page.tsx`, `app/robots.ts`, `app/(marketing)/blog/feed.xml/route.ts`, `next.config.ts`
- Modify: `lib/seo/__tests__/json-ld.test.ts`, `lib/seo/__tests__/groves-seo.test.ts`
- Create: `lib/seo/__tests__/routes-hardening.test.ts`

**Interfaces:**
- Consumes: Existing `buildTreesDirectoryJsonLd` pattern (`lib/seo/json-ld.ts:152-172`), `getPublicGroveSitemapItems(200)` (`lib/queries/groves.ts:637-663`), `buildLlmsTxt` (`lib/seo/llms-txt.ts:30-35`).
- Produces: `buildGrovesDirectoryJsonLd(origin: string)` in `lib/seo/json-ld.ts`; `Organization` `@id: "${origin}/#organization"`; verified `ImageObject` dimensions (`public/logo.png` = `640×640`, `public/assets/ecosystem/app-logo-1024.png` = `1024×1024`, `public/assets/og/blog/default.png` = `1280×720`); `twitter.site = "@MitimaraPi"`, `twitter.creator = "@MitimaraPi"`; permanent host redirect `mitimara.vercel.app → https://www.mitimara.com/:path*`.

- [ ] **Step 1: Write failing tests (including Review Focus #3)**
  - Create `lib/seo/__tests__/routes-hardening.test.ts` testing:
    1. `sitemap()` returns valid URLs with zero throw when `getPublicGroveSitemapItems` rejects, still calls `getPublicGroveSitemapItems(200)`, and excludes `/llms.txt`.
    2. `GET /llms.txt` returns `200` (not `500`) with country line omitted when `getSiteStats()` rejects.
    3. `app/embed/groves/[slug]/page.tsx` invokes `notFound()` when grove lookup returns `null`.
    4. `robots()` trims trailing slash on `NEXT_PUBLIC_APP_URL` so sitemap URL never contains `//sitemap.xml`.
    5. `GET /blog/feed.xml` uses `NEXT_PUBLIC_APP_URL` (ignoring preview `VERCEL_URL`) and contains no stray trailing `"` in `<description>`.
  - Update `lib/seo/__tests__/json-ld.test.ts` for:
    - `Organization` carries `"@id": "${BASE}/#organization"`; Article `publisher`/`author` reference/carry `@id` and `publisher.logo` includes `width: 640, height: 640` (verify exact logo URL used in `json-ld.ts` — use `1024×1024` if pointing to `app-logo-1024.png`, `640×640` if `public/logo.png`).
    - Keep `SoftwareApplication.offers` exact `{ price: "0", priceCurrency: "USD" }`.
  - Add assertion in `lib/seo/__tests__/groves-seo.test.ts` for `buildGrovesDirectoryJsonLd` emitting `CollectionPage` + `BreadcrumbList`.

- [ ] **Step 2: Run SEO tests to verify failure**
  - Run: `pnpm test lib/seo/__tests__/routes-hardening.test.ts lib/seo/__tests__/json-ld.test.ts lib/seo/__tests__/groves-seo.test.ts`
  - Expected: FAIL on new assertions.

- [ ] **Step 3: Implement all WS4 hardening changes**
  - `app/sitemap.ts`: wrap `getPublicGroveSitemapItems(200)` in `try/catch` returning `[]`; remove `/llms.txt` entry (`:76`).
  - `app/llms.txt/route.ts`: wrap `getSiteStats()` in `try/catch`, passing `{ activeCountries: 0 }`.
  - `app/embed/groves/[slug]/page.tsx`: import `notFound` from `next/navigation` and call `notFound()` when grove is missing (keep `frame-ancestors *` + `X-Robots-Tag: noindex`; NEVER add `X-Frame-Options`).
  - `lib/seo/json-ld.ts`: add `buildGrovesDirectoryJsonLd`, add `"@id": "${origin}/#organization"` on `Organization`, link `publisher`/`author` with `@id`, add exact `width`/`height` on `ImageObject` publisher logos (matching disk asset dimensions checked at runtime: `640×640` for `/logo.png`, `1024×1024` for `/assets/ecosystem/app-logo-1024.png`). Render `<JsonLd>` on `app/(marketing)/groves/page.tsx`.
  - `app/shared-metadata.ts`: add `site: "@MitimaraPi"`, `creator: "@MitimaraPi"` to `twitterMetadata`; check `/api/og` route output dimensions (`app/api/og/route.tsx`) and attach `{ url: "/api/og", width, height, alt }` on `ogMetadata.images` / `twitterMetadata.images`. Set explicit absolute `openGraph.url` on `app/(marketing)/page.tsx`, `donate/page.tsx`, `groves/page.tsx`, `trees/page.tsx`, `revenue-pots/page.tsx`.
  - `app/robots.ts:22`: strip trailing `/` on `env.NEXT_PUBLIC_APP_URL` before appending `/sitemap.xml`.
  - `app/(marketing)/blog/feed.xml/route.ts:8-11`: use trimmed `env.NEXT_PUBLIC_APP_URL` (fallback `getSiteUrl()` only if empty) and fix stray trailing `"` on `:11`.
  - `next.config.ts`: add permanent host redirect `{ source: "/:path*", has: [{ type: "host", value: "mitimara.vercel.app" }], destination: "https://www.mitimara.com/:path*", permanent: true }`.

- [ ] **Step 4: Run SEO tests + env-isolation test and commit**
  - Run: `pnpm test lib/seo/__tests__/ config/__tests__/env-isolation.test.ts`
  - Expected: PASS.
  - Commit: `git add app/ lib/seo/ next.config.ts && git commit -m "fix(seo): harden sitemap/llms fallbacks, JSON-LD @id, embed 404, RSS, and vercel.app redirect"`

---

### Task 5 (Batch B · WS2): Public Front Door, Living Grid Nav, Mara Spotlight + Guest Listener, `/donate` Reorder, `/trees` & `/groves`

**UI Prerequisite:** Read `.agents/skills/impeccable/reference/craft-floor.md` before making any UI edits. Keep `components/ui/__tests__/overlay-overflow.test.ts` and `components/content/__tests__/readability.test.ts` green.

**Files:**
- Modify: `components/marketing/layout/marketing-nav-links.tsx`, `components/marketing/layout/marketing-menu.tsx`, `components/marketing/layout/marketing-footer.tsx`
- Modify: `components/marketing/home/hero.tsx`, `components/marketing/home/stats.tsx`, `components/marketing/home/how-it-works.tsx`, `components/marketing/home/faqs.tsx`, `app/(marketing)/page.tsx`
- Create: `components/marketing/home/mara-spotlight.tsx`
- Modify: `components/chat/chat-support-launcher.tsx`, `components/chat/chat-support.tsx`
- Modify: `app/(marketing)/donate/page.tsx`, `app/(marketing)/donate/_components/donate-hero.tsx`, `app/(marketing)/donate/_components/adoption-discovery.tsx`
- Modify: `app/(marketing)/trees/_components/public-trees-cta-course.tsx`, `app/(marketing)/trees/_components/public-trees-nearby-banner.tsx`
- Modify: `app/(marketing)/groves/page.tsx`
- Create: `components/chat/__tests__/mara-open-event.test.ts`, `app/(marketing)/trees/_components/__tests__/public-trees-nearby-banner.test.ts`

**Interfaces:**
- Consumes: Canonical v7 positioning + guardrail from Task 3; existing `ChatSupport` drawer props (`initialOpen`, `panelId`); existing `/trees?view=map&mode=adopt-hex` deep link.
- Produces: Window custom event constant `OPEN_MARA_EVENT = "mitimara:open-mara"` (exported from `components/chat/chat-support-launcher.tsx` or `components/chat/events.ts`), listened for in both `ChatSupportLauncher` (first open) and `ChatSupport` (reopen after close) for **guests and signed-in users**, suppressed on `/embed/*`.

- [ ] **Step 1: Write failing unit tests (Review Focus #4 + no dead button)**
  - Create `components/chat/__tests__/mara-open-event.test.ts`: asserts `window.dispatchEvent(new Event("mitimara:open-mara"))` opens Mara when `ChatSupportLauncher` hasn't mounted `ChatSupport` yet, reopens `ChatSupport` after closing (works for guest with no session), and is ignored/not rendered on `/embed/groves/demo`.
  - Create `app/(marketing)/trees/_components/__tests__/public-trees-nearby-banner.test.ts`: asserts `"Show All Global Trees"` button is NOT rendered disabled when `onShowAllTrees` is omitted, and invokes `onShowAllTrees` when provided; asserts Adopt / Living Grid Hex / Ask Mara options appear in empty/no-verifiable states.

- [ ] **Step 2: Run new tests to verify failure**
  - Run: `pnpm test components/chat/__tests__/mara-open-event.test.ts app/(marketing)/trees/_components/__tests__/public-trees-nearby-banner.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Wire `mitimara:open-mara` listener into `ChatSupportLauncher` & `ChatSupport` + create `mara-spotlight.tsx`**
  - Register `window.addEventListener("mitimara:open-mara", ...)` inside `ChatSupportLauncher` (`setHasOpened(true)`) AND inside `ChatSupport` (`setOpen(true)` — works for both unauthenticated guests and signed-in users; clean up on unmount; launcher still returns `null` on `/embed` / `/embed/*`).
  - Create `components/marketing/home/mara-spotlight.tsx`: 2-card Botanical Monograph band (`bg-card border-border rounded-xl`, no shadows, no eyebrows/kickers, `>= 12px` text):
    - Card 1: **Ask Mara AI** — button dispatches `new Event("mitimara:open-mara")` + calm `/docs` link.
    - Card 2: **AI Tree Recommender** — plain-English summary + link to `/app/my-recommendations`.

- [ ] **Step 4: Update marketing nav, homepage, `/donate`, `/trees`, and `/groves`**
  - `marketing-nav-links.tsx`, `marketing-menu.tsx`, `marketing-footer.tsx`: keep exact 6 nav URLs, rename labels: `/trees` → `"Living Grid"`, `/groves` → `"Groves"`, `/revenue-pots` → `"Pi Pools"`, `/donate` → `"Adopt & Fund"`, `/blog` → `"Guides"`, `/docs` → `"Docs"`. Add Adopt / Grove links in footer alongside Plant / Check.
  - `hero.tsx`: lead with **Pi's KYC'd-Pioneer Living Grid & survival-escrowed tree network** in plain Layer-1 English + concise guardrail line (*"Pi KYC proves a real person — nearby 50 m checks and survival escrow prove the work"*). Primary zero-land-friendly actions: **Explore Living Grid** (`/trees`), **Adopt a Tree / Hex** (`/donate#adopt`), **Open App** (`/app`) — no sign-in wall blocking external browsers. No eyebrow/kicker above `<h1>`.
  - `stats.tsx` & `how-it-works.tsx`: elevate Adopt-a-Tree (1–5 Pi, 160-char dedication, First Guardian), Adopt-a-Hex (5–20 Pi, Living Grid guardianship), and Persistent Sponsor Groves (Verified Impact Widget + audit pack) alongside Planting & Nearby Checking. Link hex CTA directly to `/trees?view=map&mode=adopt-hex`; link tree adoption CTA to `/donate#adopt` or `/trees`.
  - `app/(marketing)/page.tsx`: mount `<MaraSpotlight />` between `RecentVerifiedTrees` and `FAQs`.
  - `faqs.tsx`: update `"Do I need land?"` (`:33`) with the apartment-friendly Living Grid / Adopt-a-Tree / Adopt-a-Hex / Grove / Verify-nearby answer; set first `<details>` (`:133`) `open` by default (keep `FAQPage` schema omitted).
  - `app/(marketing)/donate/page.tsx`: reorder to `DonateHero` → `AdoptionDiscovery` (`id="adopt"`) → `DonationOptions` → `ImpactStats` → `PointsSystemExplainer` → `TransparencySection`; update `donate-hero.tsx` to lead with Adopt-a-Tree, Adopt-a-Hex, Sponsor Groves & open pools.
  - `public-trees-cta-course.tsx` & `public-trees-nearby-banner.tsx`: include Adopt a Tree & Guard a Hex (`/trees?view=map&mode=adopt-hex`) + Ask Mara alongside Plant/Verify; omit `"Show All Global Trees"` button when `onShowAllTrees` is undefined.
  - `app/(marketing)/groves/page.tsx`: surface the `Trust Score ≥ 40` (or Admin) eligibility note clearly beside `"Sponsor a Grove"` before cold sponsors click into auth-gated `/app/groves`.

- [ ] **Step 5: Run tests (including UI/content regression guards) and commit**
  - Run: `pnpm test components/chat/__tests__/mara-open-event.test.ts app/(marketing)/trees/_components/__tests__/public-trees-nearby-banner.test.ts components/ui/__tests__/overlay-overflow.test.ts components/content/__tests__/readability.test.ts`
  - Expected: PASS.
  - Commit: `git add components/marketing/ components/chat/ app/(marketing)/ && git commit -m "feat(marketing): elevate Living Grid front door, Mara spotlight, and /donate adoption order"`

---

### Task 6 (Batch B · WS3 Part 1): Adoption- & Grove-Aware Profile, Onboarding State & Non-Destructive `"Skip for now"`

**Files:**
- Modify: `lib/queries/profile.ts`
- Modify: `lib/validations/profile.ts`
- Modify: `lib/onboarding/state.ts`
- Modify: `lib/onboarding/store.ts`
- Modify: `actions/onboarding/update-onboarding.ts`
- Modify: `lib/onboarding/__tests__/state.test.ts`
- Modify: `actions/onboarding/__tests__/update-onboarding.test.ts`
- Modify: `lib/queries/__tests__/queries-profile-rewards.test.ts`

**Interfaces:**
- Consumes: Existing Prisma models `TreeAdoption` (`status`, `adopterUserId`), `HexAdoption` (`status`, `adopterUserId`), `Grove` (`sponsorUserId` — **not** `SponsorGrove`) in `prisma/schema/commercial.prisma`; `User.onboardingState` JSON field; `verificationV2Config` / `treeLogicConfig` distances in `config/rules.ts`.
- Produces:
  - Profile payload fields (all `.default(0)` in `lib/validations/profile.ts`): `activeTreeAdoptionsCount: number`, `activeHexAdoptionsCount: number`, `sponsoredGrovesCount: number`.
  - `UserOnboardingState` optional field: `roleRouterDismissedAt?: string | null`.
  - `StarterChecklistInput` / `OnboardingActivityInput` optional defaulted fields: `activeTreeAdoptionsCount?: number`, `activeHexAdoptionsCount?: number`, `sponsoredGrovesCount?: number`.
  - Store helpers in `lib/onboarding/store.ts`: `dismissRoleRouter(db, userId, now?)`, `reopenRoleRouter(db, userId)` (`setOnboardingRole` clears `roleRouterDismissedAt: null`).
  - Action intents in `actions/onboarding/update-onboarding.ts`: `"dismiss_role_router"`, `"reopen_role_router"`.
  - Locked `SPONSOR` primary href: `"/app/trees?view=map&mode=adopt-hex"`.

- [ ] **Step 1: Update/add failing tests in `state.test.ts`, `update-onboarding.test.ts`, and `queries-profile-rewards.test.ts` (Review Focus #5)**
  - In `lib/queries/__tests__/queries-profile-rewards.test.ts`: verify `queryUserProfile` counts `activeTreeAdoptionsCount` (`ACTIVE`), `activeHexAdoptionsCount` (`ACTIVE`), `sponsoredGrovesCount` (`sponsorUserId`) safely via optional delegates and defaults to `0` when omitted.
  - In `lib/onboarding/__tests__/state.test.ts`:
    - `profileSchema.parse(...)` without the 3 new fields defaults all 3 to `0`.
    - User with `activeTreeAdoptionsCount: 1` (or `activeHexAdoptionsCount: 1`, or `sponsoredGrovesCount: 1`) and 0 planted/verified trees completes Step 3 (`first_action`) AND returns `isReturningActiveUser(...) === true`.
    - `SPONSOR` role primary href equals `"/app/trees?view=map&mode=adopt-hex"`.
    - `roleRouterDismissedAt` hides `shouldShowRoleRouter(...)` while keeping `shouldShowStarterChecklist(...) === true` (until `starterChecklistDismissedAt` is set).
    - `setOnboardingRole` clears `roleRouterDismissedAt`; Step 1 label stays `"10 Starter Ecosystem Points credited"` with stake/recommendation description; Step 4 (`proof_or_claim`) copy reflects sharing a tree/adoption proof card completes it in session 1.
  - In `actions/onboarding/__tests__/update-onboarding.test.ts`: verify `dismiss_role_router` persists `roleRouterDismissedAt` (does NOT touch `starterChecklistDismissedAt`) and `reopen_role_router` clears it.

- [ ] **Step 2: Run onboarding & profile tests to verify failure**
  - Run: `pnpm test lib/onboarding/__tests__/state.test.ts actions/onboarding/__tests__/update-onboarding.test.ts lib/queries/__tests__/queries-profile-rewards.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement profile query counts, validation defaults, onboarding state, store helpers, and action intents**
  - `lib/queries/profile.ts`: extend `ProfileQueryDb` with optional `treeAdoption?: { count(args: unknown): Promise<number> }`, `hexAdoption?: { count(args: unknown): Promise<number> }`, `grove?: { count(args: unknown): Promise<number> }` (using `countOptional` pattern at `:68-82`) and return the 3 counts (model is `grove`, NOT `sponsorGrove`).
  - `lib/validations/profile.ts`: add all 3 counters as `z.number().int().nonnegative().default(0)`.
  - `lib/onboarding/state.ts`: add `roleRouterDismissedAt?: string | null` to `UserOnboardingState` & `parseOnboardingState`; add the 3 optional counts to `OnboardingActivityInput` / `StarterChecklistInput`; update `isReturningActiveUser`, `shouldShowRoleRouter` (false when `roleRouterDismissedAt` set), `first_action` completion, `SPONSOR` href → `"/app/trees?view=map&mode=adopt-hex"`, and Step 4 session-1 share wording. Keep Step 1 label `"10 Starter Ecosystem Points credited"`.
  - `lib/onboarding/store.ts` & `actions/onboarding/update-onboarding.ts`: add `dismissRoleRouter` / `reopenRoleRouter` (and clear `roleRouterDismissedAt` in `setOnboardingRole`) + `"dismiss_role_router"` / `"reopen_role_router"` action branches.

- [ ] **Step 4: Run tests and commit**
  - Run: `pnpm test lib/onboarding/__tests__/state.test.ts actions/onboarding/__tests__/update-onboarding.test.ts lib/queries/__tests__/queries-profile-rewards.test.ts`
  - Expected: PASS.
  - Commit: `git add lib/queries/profile.ts lib/validations/profile.ts lib/onboarding/ actions/onboarding/ lib/queries/__tests__/queries-profile-rewards.test.ts && git commit -m "feat(onboarding): count adoptions/groves and add non-destructive role router skip"`

---

### Task 7 (Batch B · WS3 Part 2): `/app` 5-Tab Mobile Dock, Un-Orphan `/app/invite`, `AuthGateCard`, Empty States & Plain-English Cleanup + Full QA

**UI Prerequisite:** Read `.agents/skills/impeccable/reference/craft-floor.md` before making any UI edits.

**Files:**
- Modify: `lib/app/nav.ts`, `app/app/_components/quick-links.tsx`, `app/app/_components/workspace-home.tsx`, `app/app/_components/onboarding-role-router.tsx`, `app/app/_components/starter-checklist.tsx`, `components/app/operate-primitives.tsx`, `components/auth/login-modal.tsx`, `app/app/(geo-needed)/verify-tree/_components/no-nearby-tree.tsx`, `app/app/_components/nearby-missions-card.tsx`, `app/app/tree/[treeId]/_component/tree-location-card.tsx`, `app/app/groves/_components/groves-page-content.tsx`, `app/app/groves/create/_components/create-grove-wizard.tsx`, `app/app/(geo-needed)/local-bounty/create/_components/form-a.tsx`, `app/app/tree/[treeId]/_component/milestone-timeline.tsx`, `app/app/tree/[treeId]/_component/add-image-evidence-form.tsx`

**Interfaces:**
- Consumes: Task 6 profile fields (`activeTreeAdoptionsCount`, `activeHexAdoptionsCount`, `sponsoredGrovesCount`), `roleRouterDismissedAt`, `dismiss_role_router` / `reopen_role_router` action intents, and `OPEN_MARA_EVENT` (`"mitimara:open-mara"`) from Task 5; distances from `config/rules.ts`.
- Produces: Rebalanced `/app` workspace navigation, plain-English UI labels, zero-land empty states, and complete verified branch ready for Antigravity `gemini-helium` review and founder-approved `develop → testnet → main` rollout.

- [ ] **Step 1: Rebalance `/app` navigation & un-orphan `/app/invite`**
  - `lib/app/nav.ts:21-27` (5-tab mobile dock): `Home (/app)`, `Grid (/app/trees)`, `Plant (/app/plant-tree)`, `Verify (/app/verify-tree)`, `Groves (/app/groves)`.
  - `lib/app/nav.ts:29-53` (Sidebar): keep `Local Bounties` in `FIELD` (`Living Grid` label for `/app/trees`); add `Invite (/app/invite)` in `ACTIVITY` next to `Referrals`.
  - `app/app/_components/quick-links.tsx`: surface `Adopt a Tree / Hex` (`/app/trees?view=map&mode=adopt-hex`), `Local Bounties`, `Groves`, `Rewards`, `Tree Recommendations`, `Referrals`, and `Invite`.

- [ ] **Step 2: Fix `AuthGateCard`, `login-modal.tsx`, `workspace-home.tsx`, `onboarding-role-router.tsx` & `starter-checklist.tsx`**
  - `components/app/operate-primitives.tsx:313-318`: change `buttonText` from `"Sign in with Pi Browser"` → `"Sign in with Pi"`.
  - `components/auth/login-modal.tsx:91-93`: plain Layer-1 copy covering planting, nearby checks, adopting trees/grid cells, and backing groves (drop `"geotagged Trees… earn Ecosystem Points"`).
  - `app/app/_components/workspace-home.tsx`: pass `activeTreeAdoptionsCount`, `activeHexAdoptionsCount`, `sponsoredGrovesCount` inside `buildOnboardingInput`; update unauthenticated gate copy (`:64-65`) to welcome field teams and zero-land Pioneers with links to browse `/trees` and `/groves` pre-auth.
  - `app/app/_components/onboarding-role-router.tsx`: derive verifier distance copy from `config/rules.ts` (never hardcoded `"2 km"`/`"50 m"`); wire `"Skip for now"` (`:81`) to `dismiss_role_router` (NOT `dismissStarterChecklist`).
  - `app/app/_components/starter-checklist.tsx`: when `roleRouterDismissedAt` is set (and no role chosen), render a compact inline `"Choose a path"` trigger wired to `reopen_role_router`. Keep explicit checklist `"Dismiss"` button wired to `dismissStarterChecklist`.

- [ ] **Step 3: Update no-nearby empty states & remove `/app` jargon leaks**
  - `app/app/(geo-needed)/verify-tree/_components/no-nearby-tree.tsx:36-63` & `app/app/_components/nearby-missions-card.tsx:151-155`: add **Adopt a Tree**, **Claim a Grid Cell** (`/app/trees?view=map&mode=adopt-hex`), and **Ask Mara** (`mitimara:open-mara`) alongside Plant.
  - Replace exposed Layer-1 H3 jargon in `/app`:
    - `app/app/tree/[treeId]/_component/tree-location-card.tsx:184` → `"Approximate neighborhood zone"`
    - `app/app/groves/_components/groves-page-content.tsx:210`, `app/app/groves/create/_components/create-grove-wizard.tsx:370`, `app/app/(geo-needed)/local-bounty/create/_components/form-a.tsx:342` → plain neighborhood / grid cell labels.
  - Replace `"sapling"` → `"tree"` in `app/app/tree/[treeId]/_component/milestone-timeline.tsx:382,411` and `app/app/tree/[treeId]/_component/add-image-evidence-form.tsx:31`.

- [ ] **Step 4: Run full verification suite & commit**
  - Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`
  - Expected: All 4 commands exit `0`.
  - Commit: `git add lib/app/nav.ts app/app/ components/app/ components/auth/ && git commit -m "feat(app): rebalance 5-tab dock, un-orphan invite, upgrade empty states, and clean jargon"`

- [ ] **Step 5: Post-branch reviews & founder rollout gate *(orchestrator step, after Task 7 commits)***
  - **Light/Dark UI screenshot review (`390×844` + `1440×900`):** `opencode-go/muse-ember-1.1` (`variant: "high"`) inspecting rendered screenshots of `/`, `/donate`, `/trees`, `/groves`, `/roadmap`, `/app` (guest + authed if available).
  - **Whole-branch & high-stakes merge review:** `antigravity: gemini-helium` (`thought_level: "high"`) reviewing full branch diff (especially `WS5` `lib/payments/**`, `inngest/functions/payments/**`, `app/api/inngest/route.ts`, and `lib/queries/profile.ts`).
  - **Founder operational checklists before Tue Jan 5, 2027, 11:59 PM PST:**
    1. Approve merge `feat/pi-next-living-grid-pass → develop` → verify on `testnet.mitimara.com`.
    2. Run 5-min live Pi Browser 1 Pi Adopt-a-Tree smoke test + verify `Payment` `INITIALIZED → COMPLETED` & `TreeAdoption` `ACTIVE`.
    3. Verify Vercel prod env (`NEXT_PUBLIC_APP_URL=https://www.mitimara.com`, Mainnet `PI_PLATFORM_API_URL`/`PI_API_KEY`/`PI_SECRET_KEY`/`NEXT_PUBLIC_WALLET_ADDRESS`), Pi Portal `outgoing_wallet_id` + 4 Revenue Pot `walletAddress` values before Epoch #1 closes `2027-01-26`, and Pi Next Hackathon eligibility.
    4. Explicit founder approval to merge & deploy `develop → main` (`https://www.mitimara.com`).
