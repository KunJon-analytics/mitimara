# AGENTS.md — MitiMara (`greenpi`)

Pi Network app (Next.js App Router, Prisma/Neon, Tailwind, Inngest, AI SDK, Vitest). Package manager: `pnpm` only.

## Hard Rules
- **Branches:** `develop` = testnet, `main` = mainnet. Branch off `develop` (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write agents or asked.
- **Secrets:** Never read, modify, or commit `.env*` files (`.env.example` only).
- **Privacy:** Never route proprietary code to `opencode/*-free`, `opencode-go/*-free`, or `opencode-go/*-contributor*` (e.g., `beam-contributor`, `muse-ember-1.1-free`, `iceman-contributor-free`).
- **Ask first before:** changing deps (`package.json`/`pnpm-lock.yaml`), installing skills/plugins/MCPs, connecting Neon MCP to prod (even read-only), running Prisma migrations/schema/data writes, branching off or pushing to `main`, deploying, or adding AI features touching user data / Pi UIDs.

## Workflow & Delegation
- **Model split:** Use **Antigravity** for planning/orchestration and high-stakes merges (Pi money/settlement, Pi UIDs, auth/security, Prisma migrations). Delegate coding, debugging, exploration, and routine/UI reviews to **OpenCode Go** via T3 `delegate_task`.
- **Routing source of truth:** Read [docs/AI_SETUP_AND_WORKFLOW.md](docs/AI_SETUP_AND_WORKFLOW.md) before calling `delegate_task` or invoking subagents for exact models, `variant` options, and dispatch rules.
- **Review & scan rules:** Final merge review must be cross-family from the implementer. UI/screenshot reviews require a vision-capable model (never text-only `glm-5.3`). Explorers must cite exact `file:line`.
- **Skills:** Engineering → Superpowers & Matt Pocock; UI → `impeccable` + [DESIGN.md](DESIGN.md); positioning/CRO/copy/SEO → global `marketingskills` (read `.agents/product-marketing.md` first). Never trigger marketing skills (`schema`, `referrals`, `site-architecture`) on backend, Prisma, payment, or refactor tasks. Ignore `prisma-upgrade-v7`; `next-dev-loop` is optional. Local tickets: `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.
- **Windows shell:** PowerShell 5.1; run bash scripts via `C:\Program Files\Git\bin\bash.exe` (never WSL `C:\windows\system32\bash.exe`).

## Verification
Before claiming any code task done, run fresh:
`pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` (+ `pnpm build` if routes/config/rendering changed).

*Testing note:* `config/rules.ts`, `config/site.ts`, and `inngest/client.ts` are env-free; only `config/site-url.ts` reads `@/env.mjs`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
