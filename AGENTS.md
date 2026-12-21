# AGENTS.md — MitiMara (`greenpi`)

Pi Network app (Next.js App Router, Prisma/Neon, Tailwind, Inngest, AI SDK, Vitest). Package manager: `pnpm` only.

## Hard Rules
- **Branches:** `develop` = testnet, `main` = mainnet. Default to a normal git branch off `develop` (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write agents or explicitly requested.
- **Secrets:** Never read, modify, or commit `.env*` files (`.env.example` only).
- **Privacy:** Never route proprietary code to `opencode/*-free` or `opencode-go/beam-contributor`.
- **Ask first before:** changing/adding deps (`package.json`/`pnpm-lock.yaml`), installing skills/plugins/MCPs, connecting Neon MCP to prod (even read-only), running Prisma migrations/schema/data writes, branching off or pushing to `main`, deploying, or adding AI features touching user data / Pi UIDs.

## Workflow & Delegation
- **Delegation & model routing:** Before dispatching subagents or `delegate_task`, read [docs/AI_SETUP_AND_WORKFLOW.md](docs/AI_SETUP_AND_WORKFLOW.md) for the exact Role → Provider/Model/Option table and T3 dispatch rules.
- **Reviews & scans:** Cross-family final merge review is mandatory (never same family as implementer). Every Explorer/Researcher prompt must require exact `file:line` citations.
- **Quota policy:** Default ALL implementation, exploration, Design-It-Twice, per-task reviews, scoped re-reviews, and whole-branch reviews to OpenCode Go (`deepseek-v4.1-flash` `low`/`high` primary implementer; `glm-5.3` `high` heavy reviewer & 3rd Design-It-Twice slot; `kimi-k3.1-pro` `high` alternate/co-reviewer; `glm-5.3-flash` `low`/`high` targeted re-reviews). Never use `glm-5.4` (too expensive on OpenCode Go). Escalate to Antigravity (`gemini-helium` `high` first, `claude-sonnet-5-5` `medium` if needed; reserve `claude-opus-5-5` strictly for the 1–2 gnarliest money/security blockers per week — never Design-It-Twice) only when `glm-5.3` / `kimi-k3.1-pro` flag a blocker, deadlock past round 3, or a huge diff needs Helium's 1M context.
- **Skill overrides:** Ignore `prisma-upgrade-v7` (already on Prisma 7); `next-dev-loop` is optional. Local ticket tracker for `to-tickets`/`wayfinder`/`triage`: `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.
- **Windows shell:** PowerShell 5.1; run bash helper scripts with `C:\Program Files\Git\bin\bash.exe` (not WSL `C:\windows\system32\bash.exe`).

## Verification & Testing
Before claiming any code task done, run fresh:
`pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm test` (+ `pnpm build` if routes/config/rendering changed).

*Testing note:* Pure domain rules (`config/rules.ts`), static site metadata (`config/site.ts`), and `inngest/client.ts` are env-free and safe to import in unit tests; only `config/site-url.ts` reads `@/env.mjs`.
