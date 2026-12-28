# Mainnet NanoGPT AI Providers & Shadcn AI Elements Mara Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure NanoGPT PAYG credits as the Mainnet provider for Mara Chat, Tree Recommender, and Vision Screener (keeping OpenRouter for Testnet), optimize Cloudinary vision URLs for Free Plan credit safety, and rebuild Mara's frontend with official `@shadcn` AI Elements primitives.

**Architecture:** An env-driven lazy multi-provider factory in `lib/ai/index.ts` resolves provider defaults and overrides via a pure `resolveAiConfig()` helper in `lib/ai/rules.ts`. `optimizeCloudinaryVisionUrl()` applies a single idempotent `c_limit,w_1024,h_1024,q_auto:good` transform without `f_auto`. Mara's floating chat UI in `components/chat/chat-support.tsx` composes official `@shadcn` `message-scroller`, `message`, `bubble`, `input-group`, and `marker` primitives styled to `DESIGN.md`, with `sugar-high` code blocks replacing `react-code-blocks`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Vercel AI SDK `ai@7.1.7`, `@ai-sdk/openai-compatible`, `@openrouter/ai-sdk-provider`, `@shadcn/react`, Tailwind CSS v4, `sugar-high`, Vitest, `pnpm`.

**Spec:** `docs/superpowers/specs/2026-12-28-mainnet-ai-providers-and-mara-ui-design.md`

## Global Constraints

- **Branch:** `feat/mainnet-ai-nanogpt-mara-ui` off `develop`; never commit directly to `main`.
- **Secrets:** Never read, print, modify, or commit `.env*` files (`.env.example` only).
- **Privacy:** Never route proprietary code to `*-free` or `*-contributor*` models.
- **Dependencies:** Add `@ai-sdk/openai-compatible` and `@shadcn/react` (via `shadcn add`); remove unused `react-code-blocks`. Do not leave accidental `cn` or duplicate `radix-ui` packages in `package.json`.
- **Zero-Env Seam Isolation:** No file under `lib/ai/` (except `lib/ai/index.ts`) may import `@/env.mjs`, `@openrouter/ai-sdk-provider`, or `@ai-sdk/openai-compatible`. In `lib/ai/index.ts`, provider packages and `@/env.mjs` stay lazy dynamic `import(...)`.
- **Auth/Payments Untouched:** Do not modify `app/api/ai-chat/route.ts`, `lib/ai/chat-route.ts`, `lib/payments/*`, or Prisma schemas/migrations.
- **Design System (`DESIGN.md`):** Strict Three-Dye palette (Bottle Green `#0e3a2e`/`#09271f`/`#144a3b`, Chrome Yellow `#ffd200`, Bleached Calico `#f2efe6`/`#e7e2d4`) in light and dark modes; `0–2px` sharp corners; crisp borders; zero drop shadows or glassmorphism; no eyebrows/kickers above headings; `lucide-react` icons only.
- **Windows Shell:** PowerShell 5.1; quote `'@shadcn'`.

## Review Focus

- Missing active-provider API key (`AI_PROVIDER=nanogpt` without `NANOGPT_API_KEY`, or `AI_PROVIDER=openrouter` without `OPENROUTER_API_KEY`) fails lazily with a clear message instead of breaking build or unrelated routes.
- `OPENROUTER_*_MODEL` env overrides never leak into `nanogpt` mode, and blank/whitespace env strings fall back cleanly to defaults.
- `optimizeCloudinaryVisionUrl()` never double-transforms already-transformed URLs, preserves `.jpg`/`.png`/`.webp` extensions (no `f_auto`), rejects non-standard paths/queries/hashes/userinfo, and leaves non-Cloudinary HTTPS URLs untouched.
- NanoGPT chat requests explicitly suppress reasoning (`reasoning_effort: "none"`) so hidden thinking tokens cannot consume Mara's 450/900 `maxOutputTokens` cap, while recommendation and vision requests send `response_format.type === "json_schema"` without downloading image bytes server-side.
- Mara's UI handles mobile safe-area inset + `100dvh`, Escape-to-close focus return, stop-streaming abort, copy-to-clipboard failure fallback, and internal `<Link>` navigation closing the mobile overlay without trapping focus or overflowing horizontally.

---

### Task 1: Dependencies, Official `@shadcn` Primitives & SDK Inspection

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`, `components/ui/button.tsx`
- Create: `components/ui/message-scroller.tsx`, `components/ui/message.tsx`, `components/ui/bubble.tsx`, `components/ui/input-group.tsx`, `components/ui/marker.tsx`

- [ ] **Step 1: Install `@ai-sdk/openai-compatible` and remove `react-code-blocks`**
- [ ] **Step 2: Add `@shadcn` `message-scroller`, `message`, `bubble`, `input-group`, `marker` (no `--overwrite`)**
- [ ] **Step 3: Normalize imports (`@/lib/utils`, `@radix-ui/react-slot`), remove duplicate `cn`/`radix-ui` deps if added, add `icon-sm` to `buttonVariants`, support textarea focus in `InputGroupAddon`, verify Tailwind v4 classes in `message-scroller.tsx`**
- [ ] **Step 4: Inspect `node_modules/@ai-sdk/openai-compatible` v3 API (`createOpenAICompatible`, `transformRequestBody`, `supportsStructuredOutputs`, `image_url` conversion)**
- [ ] **Step 5: Run `pnpm exec tsc --noEmit` and commit scaffolding**

---

### Task 2: Multi-Provider AI Backend & Cloudinary 1024px Vision Optimization

**Files:**
- Modify: `env.mjs`, `.env.example`, `lib/ai/types.ts`, `lib/ai/rules.ts`, `lib/ai/vision-screener.ts`, `lib/ai/index.ts`
- Modify: `lib/ai/__tests__/rules-mara.test.ts`, `lib/ai/__tests__/vision-screener.test.ts`, `lib/ai/__tests__/wiring.test.ts`, `lib/ai/__tests__/adapters-isolation.test.ts`, `config/__tests__/env-isolation.test.ts`
- Create: `lib/ai/__tests__/nanogpt-provider.test.ts`

**Interfaces:**
- Produces: `AiProviderId`, `AiTaskRole`, `ResolvedAiConfig` in `lib/ai/types.ts`
- Produces: `DEFAULT_AI_PROVIDER`, `DEFAULT_NANOGPT_BASE_URL`, `CLOUDINARY_VISION_TRANSFORM`, `AI_PROVIDER_DEFAULT_MODELS`, `resolveAiConfig(input)`, `optimizeCloudinaryVisionUrl(rawUrl)` in `lib/ai/rules.ts`
- Consumes: `@ai-sdk/openai-compatible` v3 API verified in Task 1

- [ ] **Step 1: Write failing tests in `rules-mara.test.ts`, `vision-screener.test.ts`, `nanogpt-provider.test.ts`, `wiring.test.ts`, `adapters-isolation.test.ts`, `env-isolation.test.ts`**
- [ ] **Step 2: Run targeted Vitest suite to verify tests fail**
- [ ] **Step 3: Implement env schema updates, pure types/config/URL-transform rules, vision screener URL transform, and lazy `lib/ai/index.ts` provider factory**
- [ ] **Step 4: Run `pnpm exec tsc --noEmit`, `pnpm test`, and `pnpm lint` to verify pass**
- [ ] **Step 5: Commit Task 2**

---

### Task 3: Mara AI Frontend Upgrade with Official `@shadcn` AI Elements

**Files:**
- Modify: `components/chat/chat-support.tsx`, `components/chat/memoized-markdown.tsx`, `components/chat/code-display-block.tsx`
- Delete: `components/ui/chat/chat-bubble.tsx`, `components/ui/chat/chat-input.tsx`, `components/ui/chat/chat-message-list.tsx`, `components/ui/chat/expandable-chat.tsx`, `components/ui/chat/message-loading.tsx`, `components/ui/chat/hooks/useAutoScroll.tsx`, `components/chat/chat-input-form.tsx`

**Interfaces:**
- Consumes: `@/components/ui/message-scroller`, `@/components/ui/message`, `@/components/ui/bubble`, `@/components/ui/input-group`, `@/components/ui/marker`, `sugar-high`
- Preserves: default export `ChatSupport()` in `components/chat/chat-support.tsx`, `DefaultChatTransport({ api: "/api/ai-chat" })`, Bearer header auth behavior, `onError` toast copy

- [ ] **Step 1: Rebuild `CodeDisplayBlock` with `sugar-high` and depot `#09271f` palette + accessible copy button**
- [ ] **Step 2: Update `MemoizedMarkdown` to render fenced code blocks via `ReactMarkdown` `components` prop and internal relative URLs via Next.js `<Link>` with `onNavigate` hook**
- [ ] **Step 3: Rebuild `ChatSupport` with official `@shadcn` primitives, Three-Dye `DESIGN.md` styling, Escape-to-close focus return, `New chat` reset, `Stop` streaming button, copy-reply footer button, and guest-mode `Marker`**
- [ ] **Step 4: Delete unused legacy `components/ui/chat/*` and `components/chat/chat-input-form.tsx`, verify zero leftover imports via `git grep`**
- [ ] **Step 5: Run `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test`; commit Task 3**

---

### Task 4: Full Verification, Visual Check & Cross-Family Reviews

- [ ] **Step 1: Run `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build`**
- [ ] **Step 2: Capture light/dark desktop (`1440×900`) and mobile (`390×844`) screenshots of Mara launcher and open panel (stop dev server afterward)**
- [ ] **Step 3: Dispatch cross-family UI/visual review (`opencode-go/muse-ember-1.1`, `high`) and whole-branch code review (`opencode-go/glm-5.3`, `high`)**
- [ ] **Step 4: Address any concrete review findings and re-run full verification**
- [ ] **Step 5: Present concise summary + Vercel Mainnet env checklist**
