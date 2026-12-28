# Wave 2 Implementation Plan — Plain-English `/app` Workspace, Mara App Help Pack, Targeted Blog Guides & Wave 1 Minor Cleanups

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the plain-English, non-techy experience inside `/app/*`, expand Mara's internal app walkthrough & troubleshooting knowledge pack, publish 3 targeted blog guides (farmers, nearby checkers, sponsors), and close all minor Wave 1 review cleanups.

**Architecture:** Copy-only simplification across `/app/*` workspace screens and in-app guide drawers preserving all logic, routes, mutations, and `status-mappers.test.ts` contracts; two new internal `content/mara/` guides indexed exclusively into Mara; three new plain-English `/blog/*.mdx` posts with `/blog` `ITEMS_PER_PAGE = 24`; live Pinecone reindex into the current configured namespace (`23` documents).

**Tech Stack:** Next.js 16.5.2 (App Router), React 19.3.1, Tailwind CSS v4, `next-mdx-remote`, AI SDK v7, Pinecone SDK, Vitest, `pnpm`.

**Spec:** `docs/superpowers/specs/2026-12-28-non-techy-growth-and-mara-design.md`

## Global Constraints
- Plain everyday English inside `/app/*`, drawers, blogs, and Mara help docs — move technical depth to `/docs/*` links.
- Preserve exact `status-mappers.test.ts` labels/tones, `nav.test.ts`, `DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet"`, and zero runtime imports in `lib/ai/types.ts`.
- Zero AI tells, zero Unicode emoji UI icons (`lucide-react` only), zero `package.json`/Prisma/`lib/payments/*`/`.env*` edits.
- Supervised OpenCode Go split: `opencode-go/deepseek-v4.1-flash` (`high`) for `/app` UI copy, Wave 1 cleanups, and 3 blog guides; `opencode-go/muse-ember-1.1` (`high`) for `content/mara/*` and cross-reviews; `opencode-go/glm-5.3` (`high`) for final whole-branch code review.

## Steps
- [ ] Step 1: Branch `feat/non-techy-growth-and-mara-wave2` off `develop`, save and commit this plan.
- [ ] Step 2: Finish Wave 1 minor cleanups (`subscription-tiers.tsx` removal, `points-system-explainer.tsx` label, `donation-options.tsx` derived pot split, `assembleRetrievedContext` header-safe truncation) + simplify `/app/*` copy & in-app guide drawers (`planting-summary.mdx`, `verification-summary.mdx`) + `lib/app/status-mappers.ts` milestone descriptions. Cross-review with `muse-ember-1.1` (`high`). Commit.
- [ ] Step 3: Add `content/mara/app-screens-walkthrough.md` and `content/mara/troubleshooting-and-recovery.md` (aligned with `visitor-and-app-quick-help.md` and `config/rules.ts`). Cross-review with `deepseek-v4.1-flash` (`high`). Commit.
- [ ] Step 4: Add 3 targeted plain-English blog posts (`planting-trees-on-your-farm-or-yard.mdx`, `earn-pi-checking-nearby-trees.mdx`, `sponsor-a-local-tree-drive-with-pi.mdx`), raise `ITEMS_PER_PAGE` to `24` in `app/(marketing)/blog/page.tsx`, update `lib/ai/__tests__/knowledge.test.ts` counts (`plain: 14`, `technical: 6`, `app: 3`, total `23`). Cross-review with `muse-ember-1.1` (`high`). Commit.
- [ ] Step 5: Run `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm ai:reindex --dry-run` (`23` docs), live `pnpm ai:reindex`, and whole-branch review via `glm-5.3` (`high`).
