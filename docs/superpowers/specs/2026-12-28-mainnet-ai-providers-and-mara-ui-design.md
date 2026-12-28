# Mainnet NanoGPT AI Providers & Shadcn AI Elements Mara Upgrade

**Date:** 2026-12-28
**Status:** Approved by founder
**Approach:** Approach A — Env-Driven Multi-Provider Factory + Official `@shadcn` AI Elements

## Intent & Why

MitiMara is live on Pi Mainnet (`main` branch) while `develop` runs Testnet/integration. Right now all three site-wide LLM modules in `lib/ai/` are hardcoded to OpenRouter, with Mara Chat and the Tree Species Recommender defaulting to free OpenRouter models (`nvidia/nemotron-3.5-super-vl:free` and `z-ai/glm-5.3:free`). Meanwhile, the Mara chat widget (`components/chat/chat-support.tsx`) still relies on legacy hand-rolled `components/ui/chat/*` files, manual `scrollTop` effects, `framer-motion` wrappers, and `react-code-blocks`.

This design moves Mainnet onto paid **NanoGPT PAYG credits** with efficient, live-verified models, keeps **OpenRouter** intact for Testnet (`develop`), preserves an easy extension seam for adding future providers, cuts Cloudinary Free Plan credit usage and vision token spend on milestone pre-screening, and upgrades Mara's frontend to official `@shadcn` chat/AI primitives styled to `DESIGN.md`.

## Approved Models & Provider Split

| Workload | Testnet (`openrouter`, default) | Mainnet (`nanogpt`, PAYG credits) | Notes |
| --- | --- | --- | --- |
| **Mara Chat** (`lib/ai/mara.ts`) | `nvidia/nemotron-3.5-super-vl:free` | `deepseek/deepseek-v4.1-flash-1214` | Reasoning explicitly disabled so hidden thinking tokens never consume Mara's 450/900 `maxOutputTokens` cap. |
| **Tree Recommender** (`lib/ai/workers.ts`) | `z-ai/glm-5.3:free` | `openai/gpt-6-luna` | Native strict JSON schema (`supportsStructuredOutputs: true`) for the 19-field Zod recommendation object. |
| **Vision Screener** (`lib/ai/vision-screener.ts`) | `google/gemini-2.5-flash` | `google/gemini-3.5-flash-lite` | Native strict JSON schema + canonical 1024px Cloudinary URL transform; fails open to `OPEN_LOCAL`. |

*Note:* RAG embeddings stay on Pinecone's hosted `multilingual-e5-large` (`lib/ai/adapters/external.ts`) and are unchanged.

## Cloudinary Free Plan Credit Analysis

`components/app/camera-capture-button.tsx` uploads unresized mobile camera photos directly to Cloudinary (up to 8 MB, typically 3–5 MB) so server-side EXIF GPS/timestamp verification stays intact. Cloudinary's Free Plan provides **25 pooled credits per rolling 30-day window** (`1 credit` = 1,000 transformations **or** 1 GB bandwidth **or** 1 GB storage).

For 1,000 unique milestone photos screened:
- **Raw original URL:** ~4 GB delivered bandwidth (~4.0 credits, plus ~4.0 more credits on 90d/365d re-fetches as `priorImageUrls`) + full-resolution vision token charges.
- **Single canonical transform (`c_limit,w_1024,h_1024,q_auto:good`):** 1,000 cached transforms (1.0 credit) + ~150 KB delivered bandwidth (~0.15 credits) + cached derived storage (~0.15 credits) = **~1.3 credits total (~67% Cloudinary credit savings)** plus **60–75% vision token savings**.

Safeguards for Cloudinary Free Plan (Strict Transformations confirmed **OFF** by founder):
- **No `f_auto`:** produces strictly 1 cached derivative per unique photo (never multiplied by User-Agent/Accept headers) and preserves original `.jpg`/`.png`/`.webp` extensions so `inferImageMediaType()` stays exact.
- **Pure, idempotent URL rewrite (`optimizeCloudinaryVisionUrl`):** rewrites only `https://res.cloudinary.com/<cloud>/image/upload/...` URLs that do not already contain a transform segment, has no query/hash/userinfo, and passes all other HTTPS URLs through unchanged. Zero server-side image downloads; anonymous URL privacy boundary preserved.
- **No blind 6-char code cropping:** planters hold/place the tree code at unpredictable positions and angles in field photos.

## Environment & Provider Architecture

- **New env vars (`env.mjs` & `.env.example`):**
  - `AI_PROVIDER`: `"openrouter" | "nanogpt"` (optional; defaults to `"openrouter"` for Testnet).
  - `NANOGPT_API_KEY`: optional in `env.mjs`, enforced lazily at runtime when `AI_PROVIDER="nanogpt"`.
  - `NANOGPT_BASE_URL`: optional URL override (defaults to `https://api.nano-gpt.com/api/v1`).
  - `AI_CHAT_MODEL`, `AI_RECOMMENDATION_MODEL`, `AI_VISION_MODEL`: optional provider-agnostic overrides.
  - `OPENROUTER_API_KEY`: changed from required to optional in `env.mjs` and enforced lazily at runtime when `AI_PROVIDER="openrouter"`.
  - Existing `OPENROUTER_CHAT_MODEL`, `OPENROUTER_RECOMMENDATION_MODEL`, `OPENROUTER_VISION_MODEL` remain valid when `AI_PROVIDER="openrouter"`.
- **Override precedence per role:** `AI_<ROLE>_MODEL` > (when `openrouter`: `OPENROUTER_<ROLE>_MODEL`) > `AI_PROVIDER_DEFAULT_MODELS[provider][role]`.
- **Lazy dynamic imports (`lib/ai/index.ts`):** `@/env.mjs`, `@openrouter/ai-sdk-provider`, and `@ai-sdk/openai-compatible` are dynamically imported only inside the composition root so all pure AI modules remain zero-env in Vitest.
- **Future provider extensibility:** `getLanguageModel(role)` isolates provider selection behind a single switch/map so adding direct Google, OpenAI, Anthropic, or Vercel AI Gateway later adds one branch without touching feature logic.

## Mara Frontend Upgrade (Official `@shadcn` AI Elements)

- Installs official `@shadcn` chat/AI primitives (`message-scroller`, `message`, `bubble`, `input-group`, `marker`) into `components/ui/`, normalized to `@/lib/utils`, existing `@radix-ui/react-slot`, and Tailwind v4 utilities.
- Rebuilds `components/chat/chat-support.tsx` as the site-wide floating bottom-right launcher & expandable panel (full-screen `100dvh` on mobile, `420px` panel on desktop, Escape-to-close with focus return, focus composer on open).
- Replaces manual `scrollTop` effects and `framer-motion` wrappers with `MessageScrollerProvider autoScroll`, `MessageScroller`, `MessageScrollerItem` (`scrollAnchor` on user turns), and `MessageScrollerButton`.
- Adds `New chat` reset control (`stop()` + `setMessages([])`), streaming `Stop` button, copy-reply footer button, compact guest-mode `Marker`, and `sugar-high`-based depot-styled `CodeDisplayBlock` wired through `ReactMarkdown`'s `components` prop (with Next.js `<Link>` for internal relative URLs).
- Styled strictly to `DESIGN.md`: Three-Dye palette (Bottle Green, Chrome Yellow, Bleached Calico) in light & dark mode, `0–2px` sharp corners, crisp borders, zero drop shadows or glassmorphism, no eyebrows/kickers above headings, `lucide-react` icons only.
- Deletes unused legacy `components/ui/chat/*`, `components/chat/chat-input-form.tsx`, and removes unused `react-code-blocks`.

## Approaches Considered

- **Approach A (Chosen):** Env-driven multi-provider factory (`AI_PROVIDER=openrouter|nanogpt`) + official `@shadcn` primitives. Cleanest env surface, matches `develop`/`main` branch split, avoids legacy `@ai-elements` churn since AI Elements consolidated into `@shadcn`.
- **Approach B (Rejected):** Per-workload `provider:model` env routing + `@ai-elements` registry. More flexible on day one for mixed providers across workloads, but noisier env config and tied to the migrating `@ai-elements` registry.

## Non-Goals & Guardrails

- No changes to `app/api/ai-chat/route.ts`, `lib/ai/chat-route.ts`, `lib/payments/*`, Pinecone embeddings, or Prisma schemas/migrations.
- Approved dependency changes only: add `@ai-sdk/openai-compatible` and `@shadcn/react`; remove unused `react-code-blocks`. No duplicate `cn` or `radix-ui` packages left in `package.json`.
- Never read, print, modify, or commit `.env*` files.

## Mainnet Vercel Cutover Checklist (Post-Merge)

1. In Vercel Production (`main`): set `AI_PROVIDER=nanogpt` and `NANOGPT_API_KEY=<payg-key>` (optional: `NANOGPT_BASE_URL` and `AI_*_MODEL` overrides).
2. In Vercel Preview / Testnet (`develop`): leave `AI_PROVIDER` unset (defaults to `openrouter`) with existing `OPENROUTER_API_KEY`.
