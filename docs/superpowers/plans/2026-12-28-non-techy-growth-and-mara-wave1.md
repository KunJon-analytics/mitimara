# Wave 1 Implementation Plan — Non-Techy Visitor Growth, `/docs` Layer, and Protected Public Mara AI

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Launch a plain-English, 3-pillar Pi Mainnet public site, a separate `/docs` technical reference layer, and a Vercel-protected public Mara AI backed by a repo-first knowledge compiler synced into the current Pinecone namespace.

**Architecture:** Approach B Wave 1 splits public content into Layer 1 (plain-English marketing + `/blog/*`) and Layer 2 (exact `/docs/*` specs + internal `content/mara/*`). Public Mara opens to guests with Vercel Firewall WAF rate limiting, Vercel BotID (`botid`, skipped for verified Pi Bearer callers), same-origin checks, and strict guest limits. `pnpm ai:reindex` compiles local repo docs and live `config/rules.ts` facts directly into Pinecone with heading-aware chunks and source metadata.

**Tech Stack:** Next.js 16.5.2 (App Router), React 19.3.1, Tailwind CSS v4, `next-mdx-remote`, AI SDK v7, Pinecone SDK, `botid`, Vitest, `pnpm`.

**Spec:** `docs/superpowers/specs/2026-12-28-non-techy-growth-and-mara-design.md`

## Global Constraints
- Equal weight to **Plant Trees**, **Verify Nearby**, and **Fund Real Growth** on the public front door; Release 1 & Release 2 are **live on Pi Mainnet**.
- Zero upfront engineering jargon (`dMRV`, `pHash`, `sunset at 410`, `honeypot`, `Three-Ledger Economy`, `0.005 / 0.02 / 0.01`, `10% whale cap`, `SURVIVAL_90D`) on Layer 1 pages, blogs, or Mara's default starter UI.
- Zero AI tells ("It's not X, it's Y", "No X, no Y, no Z", em-dashes in short copy, hype buzzwords); 100% factual claims grounded in `config/rules.ts` and `config/site.ts`.
- Preserve `DESIGN.md` tokens, light/dark modes, `Depot*` primitives, zero eyebrows/kickers above headings, zero Unicode emoji UI icons.
- Preserve all 9 `/blog/[slug]` URLs, keep `DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet"` as fallback, keep `lib/ai/types.ts` free of runtime imports, zero Prisma/payment changes, never touch `.env*`.
- Supervised OpenCode Go split: `opencode-go/deepseek-v4.1-flash` (`high`) for brand voice/UI/TS impl; `opencode-go/muse-ember-1.1` (`high`/`medium`) for technical docs/accuracy/cross-review; `opencode-go/glm-5.3` (`high`) for whole-branch code review. Never `*-free` or `*-contributor*`.

## Review Focus
- Invalid Pi Bearer token sent to `/api/ai-chat` must return `401` and never fall back to guest access.
- Unauthenticated cross-origin or bot requests to `/api/ai-chat` must return `403` without invoking Pinecone or OpenRouter.
- Verified Pi Bearer token requests to `/api/ai-chat` must skip `checkBotId()` so Pi Browser WebView users are never falsely blocked.
- Guest chat cap (`maxMessages: 10`, `maxMessageChars: 600`, `maxTotalChars: 3_000`, `maxOutputTokens: 450`) must never truncate authenticated `DEFAULT_MARA_POLICY`.
- Repo-first knowledge compiler must emit zero `/trees/` detail URLs, zero unresolved `{siteName}` placeholders, and keep embed-all-before-`deleteAll`.

---

### Task 1: Save Spec, Plan, and Product Marketing Context v4
- [x] Branch `feat/non-techy-growth-and-mara-wave1` off `develop`.
- [x] Write spec, plan, update `.agents/product-marketing.md` to v4, update `PRODUCT.md`.
- [ ] Commit docs.

### Task 2: Install & Inspect `botid`
- [ ] Run `pnpm add botid`.
- [ ] Inspect `node_modules/botid/package.json` and `.d.ts` exports to confirm `initBotId`, `checkBotId`, and Next.js 16 config requirements.

### Task 3: Public `/docs` Layer, `content/mara/` Seed, & SEO/llms.txt (`opencode-go/muse-ember-1.1`, `high`)
- [ ] Create 5 technical reference docs in `content/docs/*.mdx` matching `config/rules.ts` verbatim, plus `content/mara/visitor-and-app-quick-help.md`.
- [ ] Add `getDocPosts()` in `lib/content/utils.ts`, `/docs` hub (`app/(marketing)/docs/page.tsx`), `/docs/[slug]` (`app/(content)/docs/[slug]/page.tsx`).
- [ ] Update `lib/seo/json-ld.ts`, `lib/seo/llms-txt.ts`, `app/llms.txt/route.ts`, `app/sitemap.ts`, and tests.
- [ ] Cross-review with `opencode-go/deepseek-v4.1-flash` (`high`). Commit.

### Task 4: Plain-English Public Site & Blog Rewrite (`opencode-go/deepseek-v4.1-flash`, `high`)
- [ ] Rewrite marketing components (`/`, `/donate`, `/revenue-pots`, `/trees`, header/menu/footer, `config/site.ts`, `config/pages.ts`, `app/shared-metadata.ts`, `related-guides-cta.tsx`, `/blog/page.tsx`).
- [ ] Fix stale `donation-options.tsx`, `donate-hero.tsx`, `cta.tsx`; delete unused `community-testimonials.tsx`.
- [ ] Rewrite `content/about.mdx`, `content/roadmap.mdx`, and all 9 `content/blog/*.mdx` posts as Mainnet-live plain-English guides linking to `/docs/*`.
- [ ] Cross-review with `opencode-go/muse-ember-1.1` (`high`). Commit.

### Task 5: Public Protected Mara AI + Repo-First Knowledge Compiler (`opencode-go/deepseek-v4.1-flash`, `high`)
- [ ] Add `instrumentation-client.ts` with `initBotId` protecting `POST /api/ai-chat`.
- [ ] Add `lib/ai/knowledge.ts`, update `lib/ai/types.ts`, `rules.ts`, `mara.ts`, `adapters/external.ts`, `reindex.ts`, `index.ts`, `scripts/reindex-ai.ts`, `app/api/ai-chat/route.ts`, `components/chat/chat-support.tsx`.
- [ ] Add `lib/ai/__tests__/knowledge.test.ts`, `app/api/ai-chat/__tests__/route.test.ts`, update existing AI tests.
- [ ] Cross-review with `opencode-go/muse-ember-1.1` (`medium`). Commit.

### Task 6: Verification, Live Mara Reindex, Whole-Branch & Security Reviews
- [ ] Run `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`.
- [ ] Run `pnpm ai:reindex --dry-run`, verify counts/layers, then run `pnpm ai:reindex` into current configured Pinecone namespace.
- [ ] Run whole-branch review via `opencode-go/glm-5.3` (`high`).
- [ ] Hand back to Antigravity for high-stakes security review of `app/api/ai-chat/route.ts`, `instrumentation-client.ts`, and guest guardrails.
