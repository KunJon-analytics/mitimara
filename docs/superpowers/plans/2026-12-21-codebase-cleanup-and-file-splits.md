# Codebase Cleanup & File Splits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete 6 dead files/shims, extract `BrandLogo` and env-free `lib/shared/` helpers, centralize zero-env import isolation tests, drop explicitly redundant tests, and split every `.ts`/`.tsx` file over 500 lines into focused submodules with 100% export parity and preserved behavioral test coverage.

**Architecture:** Use directory barrels (`<dir>/<name>/{...submodules,index.ts}` replacing `<dir>/<name>.ts`) so every existing public import path continues to resolve cleanly across `tsc`, Vitest, ESLint, and Next.js Turbopack without sibling file/dir ambiguity.

**Tech Stack:** TypeScript, Next.js 16 (Turbopack), Prisma 7, Vitest, ESLint.

**Spec:** [docs/superpowers/specs/2026-12-21-codebase-cleanup-and-file-splits-design.md](../specs/2026-12-21-codebase-cleanup-and-file-splits-design.md)

## Global Constraints

- Branch: `chore/codebase-cleanup-and-file-splits` off `develop` (with `refactor/read-queries` fast-forward merged into `develop`). Never touch `main`.
- Zero changes to `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.env*`, or `vitest.config.ts`.
- Every `.ts` and `.tsx` file in the repo (excluding `docs/` and `.agents/`) must be **≤ 500 lines** at completion.
- Whenever splitting `foo.ts` into `foo/`, delete `foo.ts` and create `foo/index.ts` exporting 100% of prior public exports.
- In `config/__tests__/env-isolation.test.ts`, exclude ONLY `__tests__/` and the 6 exact top-level composition roots (`lib/{auth,payments,trees,media,ai,queries}/index.ts`) — never exclude `**/index.ts` globally.
- Only drop the explicitly listed redundant test blocks (5 duplicated isolation blocks, 2 duplicated `withSerializableRetry` blocks, 2 harness self-tests, 1 obsolete `getTGPaymentType` shim test). Preserve 100% of all other behavioral test cases.
- In `components/common/brand-logo.tsx`, preserve all 46 `<path>` `d` coordinates exactly (only collapse wrapped line breaks inside each `d="..."` to single spaces).
- Windows PowerShell 5.1 syntax (`;` not `&&`, `-LiteralPath` for bracketed paths).

## Review Focus

1. Export parity: every directory barrel (`lib/trees/{types,rules,adapters,testing}/index.ts`, `lib/payments/{types,rules,core,workers,adapters,testing}/index.ts`, `lib/ai/{adapters,testing}/index.ts`, `lib/media/rules/index.ts`) re-exports every symbol previously exported by the single file.
2. Nested barrel scanning: `config/__tests__/env-isolation.test.ts` catches runtime `@/lib/prisma`/`@/env.mjs`/`next/*` imports inside nested directory barrels (e.g. `lib/trees/rules/index.ts`) while skipping only the 6 exact top-level composition roots.
3. Static `readFileSync` test updates: all static tests referencing split/deleted files (`admin-and-action-regression.test.ts`, `route-and-worker-wiring.test.ts`, `lib/payments/__tests__/workers*.test.ts`, `lib/ai/__tests__/wiring.test.ts`) point to the new submodule paths and recursively scan directories where needed.
4. `BrandLogo` SVG fidelity: exact same `<svg>`/`<g>` attributes and 46 `<path>` elements with identical normalized `d` strings as before.
5. `lib/shared/prisma-errors.ts` & `lib/shared/guards.ts`: exact retry count semantics (`retries = 3` allows up to 4 attempts / 3 retries; `retries = 0` runs once), non-`P2034` immediate rethrow, and `isPlainRecord` rejecting `null` and arrays.

---

### Task 1: Dead Files, `brand-logo.tsx`, `lib/shared/`, & Consolidated Isolation Tests

**Files:**
- Delete: `lib/mock-data.ts`, `lib/tree/tree-story.txt`, `components/common/coming-soon.tsx`, `components/marketing/in-between-cta.tsx`, `lib/pi/platform-api-client.ts`, `lib/pots/utils.ts`
- Create: `components/common/brand-logo.tsx`, `lib/shared/prisma-errors.ts`, `lib/shared/guards.ts`, `lib/shared/__tests__/shared.test.ts`
- Modify: `components/common/icons.tsx`, `lib/auth/adapters.ts`, `lib/payments/{adapters,rules,workers,testing}.ts`, `lib/trees/{adapters,rules,testing}.ts`, `lib/ai/{rules,adapters}.ts`, `lib/media/rules.ts`, `lib/queries/rules.ts`, `config/__tests__/env-isolation.test.ts`, `lib/auth/__tests__/admin-and-action-regression.test.ts`, `lib/auth/__tests__/transports-and-adapters.test.ts`, `lib/payments/__tests__/route-and-worker-wiring.test.ts`, `lib/payments/__tests__/rules.test.ts`, `lib/payments/__tests__/http-and-adapters.test.ts`, `lib/trees/__tests__/adapters.test.ts`, `lib/media/__tests__/adapters.test.ts`, `lib/ai/__tests__/adapters.test.ts`

- [ ] **Step 1:** Delete the 6 dead files/shims; update `admin-and-action-regression.test.ts` and `route-and-worker-wiring.test.ts` to assert `lib/pi/platform-api-client.ts` does not exist; drop the obsolete `getTGPaymentType` import & test from `lib/payments/__tests__/rules.test.ts`.
- [ ] **Step 2:** Extract `Icons.logo` into `components/common/brand-logo.tsx` (single line per `<path>`, ~60 lines) and wire `logo: BrandLogo` in `components/common/icons.tsx`.
- [ ] **Step 3:** Create `lib/shared/prisma-errors.ts` (`MAX_SERIALIZABLE_RETRIES`, `isPrismaErrorCode`, `isP2034Error`, `isP2002Error`, `isP2025Error`, `withSerializableRetry`, `createPrismaCodeError`), `lib/shared/guards.ts` (`isPlainRecord`, `trimTrailingSlashes`, `getErrorMessage`), and `lib/shared/__tests__/shared.test.ts`.
- [ ] **Step 4:** Rewire `lib/{auth,payments,trees,ai,media,queries}/` to use `lib/shared/` (keeping `withSerializableRetry` re-exported from `lib/payments/adapters` and `lib/trees/adapters`).
- [ ] **Step 5:** Upgrade `config/__tests__/env-isolation.test.ts` to recursively scan all `.ts` files under `lib/{shared,auth,payments,trees,media,ai,queries}/` excluding ONLY `__tests__/` and the 6 exact top-level composition roots (`lib/{auth,payments,trees,media,ai,queries}/index.ts`), plus stricter SDK checks for `lib/ai/**/*.ts` and `lib/media/**/*.ts`. Remove the 5 duplicated per-domain isolation blocks (keeping any lazy-load behavior checks on `index.ts` in wiring tests) and the 2 duplicated `withSerializableRetry` blocks.
- [ ] **Step 6:** Run `pnpm exec tsc --noEmit; pnpm test` and commit (`chore(cleanup): remove dead files, extract brand-logo and lib/shared, consolidate isolation tests`).

---

### Task 2: Decompose `lib/trees/` (All Files ≤ 500 Lines)

**Files:**
- Replace with directory barrels:
  - `lib/trees/types.ts` (602) → `lib/trees/types/{domain,ports,index}.ts`
  - `lib/trees/rules.ts` (820) → `lib/trees/rules/{lifecycle,settlement,notices,index}.ts`
  - `lib/trees/adapters.ts` (1,640) → `lib/trees/adapters/{shared,lifecycle-store,policing-store,workers-store,inngest,index}.ts`
  - `lib/trees/testing.ts` (1,964) → `lib/trees/testing/{state,lifecycle-store,policing-store,workers-store,harness,index}.ts`
- Split oversized tests + shared `lib/trees/__tests__/fixtures.ts` (all ≤ 500 lines; delete redundant `describe("test harness primitives")` from `core.test.ts`; preserve 100% of all other test cases):
  - `core.test.ts` (2,741) → focused `core-*.test.ts` files (each ≤ 500 lines)
  - `adapters.test.ts` (1,658) → focused `adapters-*.test.ts` files (each ≤ 500 lines)
  - `workers.test.ts` (1,504) → focused `workers-*.test.ts` files (each ≤ 500 lines)
  - `rules.test.ts` (1,280) → focused `rules-*.test.ts` files (each ≤ 500 lines)

- [ ] **Step 1:** Split `types.ts`, `rules.ts`, `adapters.ts`, `testing.ts` into directory barrels; delete replaced `.ts` files; keep every file ≤ 500 lines and 100% export parity.
- [ ] **Step 2:** Create `lib/trees/__tests__/fixtures.ts` and split all 4 oversized test files into ≤ 500-line files; drop only `describe("test harness primitives")`.
- [ ] **Step 3:** Confirm 0 files under `lib/trees/` exceed 500 lines, run `pnpm exec tsc --noEmit; pnpm test`, and commit (`refactor(trees): split oversized modules and tests into focused submodules`).

---

### Task 3: Decompose `lib/payments/` (All Files ≤ 500 Lines)

**Files:**
- Replace with directory barrels:
  - `lib/payments/types.ts` (505) → `lib/payments/types/{domain,ports,index}.ts`
  - `lib/payments/rules.ts` (720) → `lib/payments/rules/{u2a,payouts,notices,index}.ts`
  - `lib/payments/core.ts` (556) → `lib/payments/core/{u2a,payouts,index}.ts`
  - `lib/payments/workers.ts` (547) → `lib/payments/workers/{payout,post-completion,index}.ts`
  - `lib/payments/adapters.ts` (1,470) → `lib/payments/adapters/{pi-http,pi-payout,prisma-payments,prisma-payouts,inngest,index}.ts`
  - `lib/payments/testing.ts` (1,403) → `lib/payments/testing/{fakes,stores-u2a,stores-payouts,harness,index}.ts`
- Split oversized tests + shared `lib/payments/__tests__/fixtures.ts` (all ≤ 500 lines; delete redundant `describe("in-memory test harness helpers")` from `settlement-core.test.ts`; update `workers module hygiene` check to scan all `.ts` files in `lib/payments/workers/`; preserve 100% of all other test cases):
  - `http-and-adapters.test.ts` (2,224) → focused `http.test.ts` & `adapters-*.test.ts` files
  - `settlement-core.test.ts` (1,721) → focused `core-*.test.ts` files
  - `workers.test.ts` (1,392) → focused `workers-*.test.ts` files
  - `rules.test.ts` (1,232) → focused `rules-*.test.ts` files

- [ ] **Step 1:** Split `types.ts`, `rules.ts`, `core.ts`, `workers.ts`, `adapters.ts`, `testing.ts` into directory barrels; delete replaced `.ts` files; keep every file ≤ 500 lines and 100% export parity.
- [ ] **Step 2:** Create `lib/payments/__tests__/fixtures.ts` and split all 4 oversized test files into ≤ 500-line files; drop only `describe("in-memory test harness helpers")`; update `workers module hygiene` check to scan `lib/payments/workers/`.
- [ ] **Step 3:** Confirm 0 files under `lib/payments/` exceed 500 lines, run `pnpm exec tsc --noEmit; pnpm test`, and commit (`refactor(payments): split oversized modules and tests into focused submodules`).

---

### Task 4: Decompose Remaining >500-Line Files (`lib/ai/`, `lib/media/`, `lib/auth/`, `lib/queries/`)

**Files:**
- Replace with directory barrels:
  - `lib/ai/adapters.ts` (513) → `lib/ai/adapters/{external,persistence,index}.ts` (update `lib/auth/__tests__/admin-and-action-regression.test.ts` line 142 to check `lib/ai/adapters/persistence.ts`, and `lib/ai/__tests__/wiring.test.ts` to recursively scan `lib/ai/` excluding `lib/ai/index.ts` and `__tests__/`)
  - `lib/ai/testing.ts` (806) → `lib/ai/testing/{models-and-store,fakes,harness,index}.ts`
  - `lib/media/rules.ts` (538) → `lib/media/rules/{signing,validation,index}.ts`
- Split remaining oversized test files (all ≤ 500 lines; preserve 100% of behavioral assertions):
  - `lib/auth/__tests__/transports-and-adapters.test.ts` (1,268) → `http-transport.test.ts`, `session-handlers.test.ts`, `action-and-adapters.test.ts`
  - `lib/auth/__tests__/caller-auth.test.ts` (557) → `caller-auth-identity.test.ts`, `caller-auth-session.test.ts`
  - `lib/media/__tests__/rules.test.ts` (1,070) → `rules-signing.test.ts`, `rules-cloudinary.test.ts`, `rules-validation.test.ts`
  - `lib/media/__tests__/core-and-workers.test.ts` (757) → `core.test.ts`, `workers.test.ts`
  - `lib/ai/__tests__/adapters.test.ts` (955) → `adapters-external.test.ts`, `adapters-persistence.test.ts`
  - `lib/ai/__tests__/recommender-and-workers.test.ts` (618) → `recommender.test.ts`, `workers.test.ts`
  - `lib/ai/__tests__/rules.test.ts` (507) → `rules-mara.test.ts`, `rules-recommender-reindex.test.ts`
  - `lib/queries/__tests__/queries.test.ts` (547) → `queries-trees-bounties.test.ts`, `queries-profile-rewards.test.ts`

- [ ] **Step 1:** Split `lib/ai/adapters.ts`, `lib/ai/testing.ts`, and `lib/media/rules.ts` into directory barrels; update static test paths in `admin-and-action-regression.test.ts` and `lib/ai/__tests__/wiring.test.ts`.
- [ ] **Step 2:** Split all 8 remaining oversized test files into ≤ 500-line files preserving 100% of behavioral assertions.
- [ ] **Step 3:** Run repo-wide line-count audit confirming 0 `.ts`/`.tsx` files (excluding `docs/`, `.agents/`) exceed 500 lines; run `pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`; commit (`refactor(cleanup): split remaining oversized modules and test suites`).
