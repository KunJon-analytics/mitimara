# Codebase Cleanup & File Splits — Design Spec

**Date:** 2026-12-21
**Status:** Approved
**Branch:** `chore/codebase-cleanup-and-file-splits` (off `develop`)
**Glossary:** [GLOSSARY.md](../../../GLOSSARY.md)

## Problem

After Candidates 1–7, the repository is cleanly modularized and green, but accumulated three maintainability issues:

1. **Dead files & zero-caller shims (6):** [lib/mock-data.ts](../../../lib/mock-data.ts), [lib/tree/tree-story.txt](../../../lib/tree/tree-story.txt), [components/common/coming-soon.tsx](../../../components/common/coming-soon.tsx), [components/marketing/in-between-cta.tsx](../../../components/marketing/in-between-cta.tsx), [lib/pi/platform-api-client.ts](../../../lib/pi/platform-api-client.ts) (kept alive only by 2 static source checks), and [lib/pots/utils.ts](../../../lib/pots/utils.ts) (`getTGPaymentType`, kept alive only by 1 shim test).
2. **Cross-domain helper & test duplication:** `withSerializableRetry`, Prisma error-code guards (`P2034`/`P2002`/`P2025`), `createP2034Error`, `isPlainRecord`/`isRecord`, `trimTrailingSlashes`, and `errorMessage` are copy-pasted across `lib/{auth,payments,trees,media,ai,queries}/`. Runtime zero-env isolation checks are duplicated across 5 domain test files plus `config/__tests__/env-isolation.test.ts`; `withSerializableRetry` is tested twice; and 2 test files self-test internal in-memory test harness helpers.
3. **Oversized files (>500 lines — 29 files):** Production modules up to 1,640 lines (`lib/trees/adapters.ts`), test harnesses up to 1,964 lines (`lib/trees/testing.ts`), [components/common/icons.tsx](../../../components/common/icons.tsx) (934 lines due to a 700-line traced inline logo SVG), and test files up to 2,741 lines (`lib/trees/__tests__/core.test.ts`).

## Settled Decisions

- **Hard file-size invariant:** Every `.ts` and `.tsx` file in the repository (excluding `docs/` and `.agents/`) must be **≤ 500 lines** at completion.
- **Directory-barrel decomposition:** Replace every oversized `<dir>/<name>.ts` with `<dir>/<name>/{...submodules,index.ts}`, deleting the sibling `<name>.ts` file so zero file-vs-directory resolution ambiguity exists across `tsc`, Vitest, ESLint, and Next.js Turbopack while every existing import path (`@/lib/trees/rules`, `@/lib/payments/adapters`, etc.) preserves 100% export parity.
- **Dead files & shims deleted (6):**
  - `lib/mock-data.ts`
  - `lib/tree/tree-story.txt`
  - `components/common/coming-soon.tsx`
  - `components/marketing/in-between-cta.tsx`
  - `lib/pi/platform-api-client.ts` (update the 2 static checks to assert `existsSync(...) === false`)
  - `lib/pots/utils.ts` (remove the 1 obsolete `delegates getTGPaymentType` shim test; `getPaymentDisplayLabel` remains directly tested)
- **Brand logo extraction:** Move `Icons.logo` SVG out of `components/common/icons.tsx` into `components/common/brand-logo.tsx` exporting `BrandLogo(props: LucideProps)`. Preserve `<svg>`/`<g>` attributes and all 46 `<path>` `d` strings byte-for-byte with wrapped newlines inside each `d="..."` collapsed to single spaces (~60 lines total; `icons.tsx` ~235 lines).
- **Shared env-free primitives (`lib/shared/`):**
  - `lib/shared/prisma-errors.ts` — `MAX_SERIALIZABLE_RETRIES = 3`, `isPrismaErrorCode`, `isP2034Error`, `isP2002Error`, `isP2025Error`, `withSerializableRetry`, `createPrismaCodeError`.
  - `lib/shared/guards.ts` — `isPlainRecord`, `trimTrailingSlashes`, `getErrorMessage`.
  - Rewire `lib/{auth,payments,trees,ai,media,queries}/` to reuse `lib/shared/` while keeping existing public re-exports (`withSerializableRetry` from `lib/payments/adapters` and `lib/trees/adapters`) intact.
- **Consolidated zero-env isolation & redundant test cleanup:**
  - Upgrade [config/__tests__/env-isolation.test.ts](../../../config/__tests__/env-isolation.test.ts) to recursively scan ALL `.ts` files under `lib/{shared,auth,payments,trees,media,ai,queries}/`, excluding ONLY `__tests__/` and the 6 exact top-level composition roots (`lib/{auth,payments,trees,media,ai,queries}/index.ts`). Nested directory barrels (e.g., `lib/trees/rules/index.ts`) remain scanned. Keep stricter SDK blocklists for `lib/ai/**/*.ts` and `lib/media/**/*.ts`.
  - Remove only explicitly redundant test blocks: the 5 duplicated per-domain import-isolation blocks (keeping any composition-root lazy-load behavior checks in wiring tests), the 2 duplicated `withSerializableRetry` blocks (covered once in `lib/shared/__tests__/shared.test.ts`), the 2 harness self-test blocks (`test harness primitives` in `lib/trees/__tests__/core.test.ts`, `in-memory test harness helpers` in `lib/payments/__tests__/settlement-core.test.ts`), and the 1 obsolete `getTGPaymentType` shim test.
  - Preserve 100% of all other behavioral test cases across the split test files.

## Non-Goals

- No Prisma schema migrations (`prisma/schema.prisma` untouched).
- No dependency changes (`package.json` / `pnpm-lock.yaml` untouched).
- No `.env*` edits and no edits to `vitest.config.ts`.
- No behavioral changes to production logic, HTTP contracts, Server Action signatures, or Inngest event schemas.
