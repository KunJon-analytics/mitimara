# AGENTS.md — MitiMara (`greenpi`)

Canonical project rules for both **Antigravity** and **OpenCode**. See [docs/AI_SETUP_AND_WORKFLOW.md](docs/AI_SETUP_AND_WORKFLOW.md) for playbooks and DB-stats audit guidance.

## Project Snapshot
- **Product:** MitiMara — Pi Network app rewarding tree planting and verification with Pi tokens.
- **Stack:** Next.js `16.5.2` (App Router), React `19.3.1`, TypeScript `6.0.3`, Prisma `7.10.1` + Neon Postgres (`@prisma/adapter-pg`), Tailwind CSS `4.3.5`, ESLint `10.17.0`, Inngest `4.28.0`, AI SDK `7.1.7`, Vitest `5.1.2`.
- **Runtime:** Node `v26.13.1`, `pnpm 10.1.0` (`packageManager: pnpm@10.1.0`), `opencode v2.6.6` (V2 `permissions:` arrays).

## Guardrails & Branching
- **Package manager:** Stay on `pnpm`; never switch package managers or delete `pnpm-lock.yaml`.
- **Branching default:** `develop` = testnet, `main` = mainnet/production. Always use a **normal git branch off `develop`** (`git checkout -b <type>/<name>`); never commit directly to `main`. **Skip `using-git-worktrees`** unless running parallel write-capable agents or explicitly requested (overrides skill default).
- **Secrets:** Never read, modify, or commit `.env*` files (only `.env.example` may be committed).
- **Shell (Windows):** Primary shell is PowerShell 5.1. Run Superpowers bash scripts (`scripts/sdd-workspace`, `task-brief`, `review-package`) with `C:\Program Files\Git\bin\bash.exe`, not WSL `C:\windows\system32\bash.exe`.
- **Ask first before:**
  - Changing dependency versions or adding packages in `package.json` / `pnpm-lock.yaml`
  - Installing a new skill, plugin, or MCP server
  - Connecting Neon MCP to the production database (even read-only)
  - Running Prisma migrations, schema changes, or data writes
  - Creating a branch off `main`, pushing to `main`, or deploying to Vercel/hosting
  - Adding AI features touching user data or Pi UIDs

## Privacy & T3 Dispatch Rules
- **Privacy blocklist:** Never route or assign proprietary MitiMara code to `opencode/*-free` or `opencode-go/beam-contributor`.
- **T3 dispatch:** Antigravity children with default settings may use `invoke_subagent`. Cross-provider OpenCode Go children, custom `thought_level`/`variant`, or opt-in `isolation: "worktree"` must use T3 `delegate_task`.
- **Cross-family final review:** Never let the model family that implemented a feature perform its final merge review.
- **Citation mandate:** Every Explorer/Researcher prompt must require exact `file:line` citations.

## Verified Role → Provider / Model Routing

| Role | Primary | Fallback / Alt | Key Rule |
| --- | --- | --- | --- |
| **Architect / Planner / Final Reviewer** | `antigravity`: `gemini-4-neon` (`thought_level: "high"` / `"xhigh"`) or `gemini-pro-orchestrator-neon` | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`); `opencode`: `opencode-go/kimi-k3.1-pro` (`variant: "high"`), `opencode-go/glm-5.4` | Start new Next.js features in Plan Mode; switch to `claude-opus-5-5` if Neon over-engineers. |
| **Standard Implementer** (multi-file, API/DB) | `antigravity`: `gemini-helium` (`thought_level: "high"`) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`variant: "max"`), then `kimi-k3.1-pro`, `glm-5.4`, `minimax-m4`, `qwen4-max` | Use `deepseek-v4.1-flash` first on OpenCode Go to preserve smaller pools on `qwen4-max` / `minimax-m4`. |
| **Fast / Mechanical Implementer** (1–2 files, schemas, tests) | `opencode`: `opencode-go/deepseek-v4.1-flash` or `opencode-go/hy4-flash` | `opencode`: `opencode-go/mimo-v2.6-flash`, `opencode-go/glm-5.3-flash`, `opencode-go/gpt-6-luna` | Both primaries sit in Go's highest-allowance tier. |
| **Task / Diff Reviewer** | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/glm-5.4` | Small diffs: `gpt-6-luna` / `glm-5.3-flash`; Whole-branch: `antigravity` `claude-opus-5-5` / `gemini-4-neon` | Cross-family final merge review mandatory. |
| **Explorer / Researcher** (read-only) | `antigravity`: `gemini-helium` (`thought_level: "medium"`) | `opencode`: `opencode-go/deepseek-v4.1-flash` or `opencode-go/kimi-k3.1-pro` | Exact `file:line` citations required. |
| **Frontend / UI & Styling** | `antigravity`: `gemini-4-neon` (layout/design) → `gemini-helium` (variants) | `opencode`: `opencode-go/deepseek-v4.1-flash`, `mimo-v2.6-pro`, `kimi-k3.1-pro` | Always pair with an `impeccable` UI pass. |
| **Subtle Debugger** (races, caching, TS generics) | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`) or `gemini-4-neon` (`thought_level: "xhigh"`) | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/deepseek-v4.1-flash` (`variant: "max"`) | Alternate Opus 5.5 and Neon `xhigh` when stuck. |

*Option bounds:* `claude-opus-5-5` caps `thought_level` at `"high"`. `deepseek-v4.1-flash`, `kimi-k3.1-pro`, `glm-5.4`, `glm-5.3-flash` accept `variant`: `low`/`high`/`max`. `hy4-flash`: `none`/`high`. `gpt-6-luna`, `minimax-m4`: up to `max`. `qwen4-max`: up to `xhigh`. `mimo-v2.6-flash`/`mimo-v2.6-pro`: no variant.

*OpenCode V2 agents:* Built-in `build`, `plan` (read-only plan hooks), and `explore` (read-only) are configured in `opencode.jsonc`; custom subagents `reviewer` (`opencode-go/glm-5.4#high`, read-only), `explorer` (`opencode-go/deepseek-v4.1-flash#high`, read-only), and `frontend` (`opencode-go/deepseek-v4.1-flash#max`) live in `.opencode/agents/`.

## Skill Routing & Tracker Conventions

| Task Type | Directing Skill | Supporting Skills |
| --- | --- | --- |
| New feature / idea | `brainstorming` → `writing-plans` | `grill-with-docs`\*, `domain-modeling`, `prototype`, `codebase-design`, `to-tickets`\* |
| Multi-session overhaul | `wayfinder`\* → `to-tickets`\* → `writing-plans` | `domain-modeling`, `research` |
| Architecture audit / refactor | `improve-codebase-architecture`\* | `codebase-design`, `domain-modeling` (lazy `GLOSSARY.md` & `docs/adr/`) |
| Design stress-test | `grill-with-docs`\* | `grilling`, `domain-modeling` |
| Medium/high-risk plan | `subagent-driven-development` | Normal branch off `develop`, `test-driven-development`, `verification-before-completion` → `finishing-a-development-branch` |
| Small plan (1–3 tasks) | `executing-plans` | `test-driven-development`, `verification-before-completion`, cross-family review → `finishing-a-development-branch` |
| Parallel scans/fixes | `dispatching-parallel-agents` | `verification-before-completion` |
| Bug fix / regression | `systematic-debugging` | `test-driven-development`, `verification-before-completion` |
| UI polish / redesign | `impeccable` | `shadcn`, `vercel-react-best-practices` (`next-dev-loop` optional) |
| Next.js perf / bundle / caching | `next-performance` | `next-bundle-optimizer`, `next-cache-components-adoption`, `vercel-react-best-practices` (`next-dev-loop` optional) |
| AI / LangChain / chat | `ai-sdk` | `test-driven-development`, `verification-before-completion` |
| External docs / API lookup | `research` | Background explorer, Markdown notes |
| Issue / PR triage | `triage`\* | `grilling`, `domain-modeling` |
| Code review | `requesting-code-review` | `receiving-code-review`, `verification-before-completion` |
| Session handoff | `handoff`\* | — |

- **`*` User-invoked only** (`disable-model-invocation: true`): `grill-with-docs`, `improve-codebase-architecture`, `to-tickets`, `triage`, `wayfinder`, `handoff`.
- **Retired:** `prisma-upgrade-v7` (repo is already on Prisma `7.10.1`). **Optional:** `next-dev-loop` (`agent-browser` not required globally).
- **Local ticket tracker** (`to-tickets`, `wayfinder`, `triage`): `.scratch/<feature-slug>/issues/<NN>-<slug>.md` (git-ignored, numbered in dependency order).

## Mandatory Closing Verification Gate
Before claiming any code task complete, follow `test-driven-development` → `verification-before-completion` with fresh output from:
```powershell
pnpm exec tsc --noEmit
pnpm lint
pnpm test
```
Also run `pnpm build` when routes, config, or rendering change. Finish branches via `finishing-a-development-branch` (ask before merging, pushing, or deploying).

## Testing Note
`vitest` is configured in `vitest.config.ts` with `@/*` aliased to repo root. Do **not** import `config/site.ts` (or modules that import it, such as `lib/tree/is-verification-complete.ts`) in pure unit tests yet — `config/site.ts` runs `@/env.mjs` validation at module load.
