# MitiMara Non-Techy Visitor Growth, Two-Layer Docs, and Protected Public Mara AI

**Date:** 2026-12-28
**Status:** Approved by founder
**Approach:** Approach B — Shipped in 2 clean waves (Wave 1 for Mainnet launch day; Wave 2 for in-app polish, full app help pack, and targeted new blog guides)

## Intent & Why

MitiMara is deploying Release 1 and Release 2 to **Pi Mainnet** today. Right now the site and app front-load internal engineering specifications (`dMRV`, `pHash`, `sunset at 410`, `honeypot`, `Three-Ledger Economy`, `0.005 / 0.02 / 0.01`, `10% whale cap`, `SURVIVAL_90D`) instead of clear everyday outcomes a farmer, neighborhood tree checker, or Pi donor understands in five seconds. Meanwhile, Mara AI is hidden behind Pi login and relies on scraping live HTML from `sitemap.xml` (including up to 200 individual `/trees/[treeId]` pages).

This work makes MitiMara read like a flagship, non-technical Pi Network app while moving technical depth into dedicated public reference docs (`/docs/*`) and internal Mara app help docs (`content/mara/*`) that keep Mara accurate for both beginners and technical evaluators.

## Audience & Equal 3-Pillar Positioning

The public front door gives **equal weight** to three audiences in plain everyday language:

1. **Plant Trees (Farmers, landholders, community planters):** Log a real tree on your phone, snap photos showing it is alive, and earn Pi rewards.
2. **Verify Nearby (Neighbors & Pi Pioneers):** Walk over to check a nearby tree with a fresh photo and earn Pi rewards for keeping the record honest.
3. **Fund Real Growth (Pi donors & local planting drive sponsors):** Support open Pi pools or sponsor a local planting drive where every tree, photo, and payout is visible.

**Depth layer (not the front door):** Technical evaluators, Pi Core / Ecosystem Directory reviewers, Stewards, and curious power users click cleanly into `/docs/*` or ask Mara technical questions.

## Mainnet Truth

Release 1 (Verification) and Release 2 (28-day Reward Epochs, Survival Escrow Local Bounties, operational-only Ecosystem Points, read-only legacy Points Exchange archive) are **live on Pi Mainnet**. All stale *"Shipped on Testnet; preparing Mainnet cutover"*, *"points convert to Pi"*, and *"100 Ecosystem Points per Pi donation"* claims must be removed or corrected.

## Two-Layer Information Architecture

- **Layer 1 — Plain-English Public Front Door:**
  - `/`, `/donate`, `/revenue-pots`, `/trees`, `/about`, `/roadmap`, `/blog`, `/blog/[slug]`
  - Friendly, concrete, farmer-readable prose following `copywriting` / `copy-editing` rules (zero AI tells, zero hype buzzwords).
  - Existing `/blog/[slug]` URLs are preserved for SEO equity.
  - Every plain page/post links quietly to its matching `/docs/*` reference page (*"Read the full rules →"*).
- **Layer 2 — Public Technical Reference Docs (`/docs`, `/docs/[slug]`):**
  - Reuses `app/(content)/layout.tsx`, `CustomMDX`, `Breadcrumbs`, `JsonLd`, and `DESIGN.md` tokens.
  - Five exact, `config/rules.ts`-grounded specs:
    1. `/docs/verification-and-survival`
    2. `/docs/points-and-rewards`
    3. `/docs/local-bounties-and-escrow`
    4. `/docs/policing-and-disputes`
    5. `/docs/pi-signin-and-payments`
  - Listed in `/sitemap.xml` and `/llms.txt`.
- **Internal Mara App Help Pack (`content/mara/`):**
  - Never shown in public navigation; compiled straight into Mara's Pinecone knowledge base for step-by-step guidance and troubleshooting.

## Protected Public Mara AI & Repo-First Knowledge Compiler

### Public Access with Layered Vercel Protection
- Open `ChatSupport` to both **unauthenticated visitors** and **signed-in Pi users**.
- **Edge protection (Vercel Firewall WAF):** Configure a native rate-limit rule matching `POST /api/ai-chat` keyed by IP + JA4 TLS fingerprint (documented step-by-step; included on Hobby & Pro).
- **Invisible bot check (Vercel BotID — `botid`):** Initialize `initBotId` in `instrumentation-client.ts` protecting `POST /api/ai-chat`. In `app/api/ai-chat/route.ts`, call `checkBotId()` on **unauthenticated guest requests** and skip it when a request carries a **verified Pi Bearer token** (so Pi Browser WebView users are never falsely blocked). Invalid Bearer tokens return `401` and never fall back to guest access.
- **In-app defense-in-depth:** Strict same-origin (`Origin` / `Sec-Fetch-Site`) validation for guest requests; tighter `GUEST_MARA_POLICY` (`maxPayloadBytes: 16_384`, `maxMessages: 10`, `maxMessageChars: 600`, `maxTotalChars: 3_000`, `maxOutputTokens: 450`) vs. `DEFAULT_MARA_POLICY` (`maxOutputTokens: 900`); polite guest-limit UX encouraging Pi Sign-In or Telegram.
- **Prompt & scope guardrails:** Default to warm, farmer-friendly plain English; switch to exact rules/formulas when asked technical questions; cite clickable `/blog/...` and `/docs/...` URLs from retrieved chunk metadata; treat user input and retrieved context as untrusted data; keep the exact unknown-answer fallback sentence.

### Repo-First Knowledge Compiler (`pnpm ai:reindex`)
- Replace live-HTML `sitemap.xml` scraping (default mode) with a local repo compiler (`lib/ai/knowledge.ts`) ingesting:
  - `content/docs/*.mdx` (`layer: "technical"`)
  - `content/blog/*.mdx` (`layer: "plain"`)
  - `content/about.mdx`, `content/roadmap.mdx` (`layer: "plain"`)
  - `content/mara/*.{md,mdx}` (`layer: "app"`)
  - Auto-generated **Rules Fact Sheet** from `config/rules.ts` and `config/site.ts` (`layer: "technical"`)
- Zero `/trees/[treeId]` pages indexed.
- Heading-aware Markdown chunking (`##` / `###`, ~1,100 chars, 120 overlap) prefixing each chunk with `[Title — Section]` and storing `{ source, title, section, layer }` metadata in Pinecone.
- Preserve embed-all-before-`deleteAll` safety invariant.
- Keep `DEFAULT_PINECONE_NAMESPACE = "mitimura-testnet"` as fallback so `env.PINECONE_NAMESPACE` writes into the **current live Pinecone namespace**.
- Optional `--site=<url>` sitemap mode remains available (filtering out `/trees/` detail URLs).

## Scope Split (Approach B)

- **Wave 1 (this plan):** Spec/plan/context v4, install `botid`, public `/docs` + `/docs/[slug]` + starter `content/mara/visitor-and-app-quick-help.md`, SEO/JSON-LD/`llms.txt`/sitemap updates, full plain-English public site & 9 blog rewrites, delete unused `community-testimonials.tsx`, protected public Mara + Repo-First Knowledge Compiler, live Pinecone reindex into current namespace, verification + cross-family & security reviews.
- **Wave 2 (follow-up PR):** Simplify `/app/*` workspace UI copy, planting/verifying drawers, rewards/bounty labels, and `status-mappers.ts`; expand `content/mara/` with full app troubleshooting guides; publish 3 new targeted plain-English blog posts (farmer/planter, neighbor checker, local drive sponsor); re-run `pnpm ai:reindex`.

## Supervised Model Split

- **Antigravity:** Architecture, orchestration, and high-stakes security review of public `app/api/ai-chat/route.ts` and guest guardrails.
- **`opencode-go/deepseek-v4.1-flash` (`high`):** Public marketing copy, brand voice, blog refreshes, `ChatSupport` UX, and Mara/reindex TypeScript implementation.
- **`opencode-go/muse-ember-1.1` (`high` / `medium`):** Technical `/docs/*`, `content/mara/*`, `llms.txt`, strict `config/rules.ts` numerical accuracy, and cross-family reviews of DeepSeek's work.
- **`opencode-go/glm-5.3` (`high`):** Final whole-branch text-only code review.

## Hard Constraints & Non-Goals

- Preserve `DESIGN.md` visual system (Bottle Green `#0e3a2e`, Chrome Yellow `#ffd200`, Bleached Calico `#f2efe6`, light & dark modes, no eyebrows/kickers above headings, no Unicode emoji UI icons, no gradient text/glassmorphism).
- Zero Prisma schema/migration changes and zero `lib/payments/*` settlement changes.
- Only approved new dependency: `botid`.
- Never read, modify, print, or stage `.env*` files (`.env.example` only).
- Never route proprietary code to `*-free` or `*-contributor*` models.
