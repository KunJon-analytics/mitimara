# AGENTS.md — MitiMara (`greenpi`)

Pi Network app (Next.js App Router, Prisma/Neon, Tailwind, Inngest, AI SDK, Vitest). Package manager: `pnpm` only.

## Hard Rules
- **Branches:** `develop` = testnet, `main` = mainnet. Default to a normal git branch off `develop` (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write agents or explicitly requested.
- **Secrets:** Never read, modify, or commit `.env*` files (`.env.example` only).
- **Privacy:** Never route proprietary code to `opencode/*-free`, `opencode-go/*-free`, or `opencode-go/*-contributor*` (e.g., `beam-contributor`, `iceman-contributor-free`).
- **Ask first before:** changing/adding deps (`package.json`/`pnpm-lock.yaml`), installing skills/plugins/MCPs, connecting Neon MCP to prod (even read-only), running Prisma migrations/schema/data writes, branching off or pushing to `main`, deploying, or adding AI features touching user data / Pi UIDs.

## Workflow & Delegation
- **Delegation & model routing:** Before dispatching subagents or `delegate_task`, read [docs/AI_SETUP_AND_WORKFLOW.md](docs/AI_SETUP_AND_WORKFLOW.md) for the exact Role → Provider/Model/Option table and T3 dispatch rules.
- **Reviews & scans:** Cross-family final merge review is mandatory (never same family as implementer). Every Explorer/Researcher prompt must require exact `file:line` citations. Never use text-only `opencode-go/glm-5.3` for UI, visual design, image, or screenshot reviews; require a vision-capable cross-family reviewer (`antigravity`: `claude-sonnet-5-5` `medium`/`high` when Gemini implemented, `antigravity`: `gemini-helium` `medium` / `gemini-4-neon` `medium` when OpenCode Go/DeepSeek/Claude implemented, or `opencode-go/glm-5.3-flash` `high` when Antigravity vision quota is unavailable).
- **Quota policy:** Default ALL implementation, exploration, planning, Design-It-Twice, per-task reviews, and standard/medium branch reviews to OpenCode Go (`deepseek-v4.1-flash` `high` default / `max` complex — never `low` due to `<bos>` routing glitches; `hy4-flash` `high` for mechanical edits, exploration, and routine/scoped per-task reviews; `hy4` `high` for planning & Design-It-Twice; `glm-5.3` `high` for heavy **code-only** per-task / high-complexity fallback & 3rd Design-It-Twice slot; `subq-savant-1.5` `high` for standard/medium whole-branch pre-merge reviews — no training, 30-day retention, non-secret diffs only). Never use `glm-5.4` (too expensive on Go). Reserve **Antigravity** (`gemini-4-neon` `medium`/`high`, `gemini-helium` `medium`, `claude-sonnet-5-5` `medium`/`high`, or `claude-opus-5-5` `medium`/`high`) strictly for high-complexity architecture, vision-capable cross-family UI/visual/screenshot finish reviews, and high-stakes Pi money/UID/auth/security/Prisma-write merges (never Design-It-Twice; `glm-5.3` `high` code-only fallback only if Antigravity is unavailable — never for UI/screenshot reviews).
- **Skill boundaries:** Process/engineering → Superpowers & Matt Pocock; visual system/UI → `impeccable` + [DESIGN.md](DESIGN.md); positioning/CRO/copy/SEO → global `marketingskills` (read `.agents/product-marketing.md` first). Never trigger marketing skills (`schema`, `referrals`, `site-architecture`, etc.) on backend, Prisma, payment, or pure code-refactor tasks; see [docs/AI_SETUP_AND_WORKFLOW.md](docs/AI_SETUP_AND_WORKFLOW.md) for the full routing table.
- **Skill overrides:** Ignore `prisma-upgrade-v7` (already on Prisma 7); `next-dev-loop` is optional. Local ticket tracker for `to-tickets`/`wayfinder`/`triage`: `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.
- **Windows shell:** PowerShell 5.1; run bash helper scripts with `C:\Program Files\Git\bin\bash.exe` (not WSL `C:\windows\system32\bash.exe`).

## Verification & Testing
Before claiming any code task done, run fresh:
`pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` (+ `pnpm build` if routes/config/rendering changed).

*Testing note:* Pure domain rules (`config/rules.ts`), static site metadata (`config/site.ts`), and `inngest/client.ts` are env-free and safe to import in unit tests; only `config/site-url.ts` reads `@/env.mjs`.
