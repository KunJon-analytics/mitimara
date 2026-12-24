# Hybrid AI Workflow Design — MitiMara (`greenpi`)

**Date:** 2026-12-20  
**Status:** Approved

## 1. Intent & Why

Establish a lean, repeatable hybrid workflow across **Antigravity (Google AI Pro)** and **OpenCode Go** inside **T3 Code** before refactoring MitiMara. Every future task gets deterministic skill routing, cost-aware model selection, cross-family code review, least-privilege OpenCode subagents, and a real Vitest TDD safety net.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- One concise root rules file (`AGENTS.md`, ≤140 lines) plus a thin `CLAUDE.md` pointer, read by both Antigravity and OpenCode so T3 cross-provider delegation and standalone OpenCode sessions never drift.
- Verified live model IDs and effort/variant options across all 7 roles, preserving OpenCode Go's smaller pools and Antigravity's separate Claude/Gemini quotas.
- Least-privilege OpenCode Go agents (`reviewer`, `explorer`, and built-in `explore` strictly read-only; `plan` keeps OpenCode's built-in read-only plan hooks).
- Unblock all 4 Matt Pocock skills that call `grilling` (`grill-with-docs`, `improve-codebase-architecture`, `triage`, `wayfinder`).
- Configure `.scratch/` as the local markdown ticket tracker and prevent `.superpowers/` and `.scratch/` from polluting git, ESLint, or `tsc`.
- Add a minimal **Vitest** baseline so TDD works on MitiMara's domain logic before any refactor begins.

### Non-Goals
- Refactoring application code.
- Editing `.env*` files.
- Touching Prisma schema or database data.
- Connecting Neon MCP to the production database.
- Adding Playwright/E2E tests.
- Installing `agent-browser` globally (`next-dev-loop` stays optional).
- Configuring external issue trackers (GitHub Issues, Linear).

### Anti-Goals
- Bloating `AGENTS.md` past ~140 lines or duplicating skill bodies into agent prompts.
- Routing proprietary MitiMara code to `opencode/*-free` or `opencode-go/beam-contributor`.
- Allowing the same model family that implemented a feature to perform its final merge review.

## 3. Environment & Constraints

- **Stack:** Next.js `16.5.2`, React `19.3.1`, TypeScript `6.0.3`, Prisma `7.10.1`, ESLint `10.17.0`, Node `v26.13.1`, `pnpm 10.1.0`, `opencode v2.6.6` (V2 frontmatter).
- **Package manager:** Stay on `pnpm` (`pnpm-lock.yaml`, `packageManager: pnpm@10.1.0`).
- **OS & shell:** Windows PowerShell 5.1; Git Bash is available at `C:\Program Files\Git\bin\bash.exe` for Superpowers bash helper scripts (`scripts/sdd-workspace`, `scripts/task-brief`, `scripts/review-package`). Avoid WSL `C:\windows\system32\bash.exe`.
- **Branching policy:** `develop` = testnet, `main` = mainnet/production. **Default to normal git branches off `develop`** (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write-capable agents or explicitly requested (overrides the skill default via `AGENTS.md` precedence). Drop `.worktrees/` from required setup.
- **Secrets rule:** Never read, modify, or commit `.env*` files (only `.env.example` may be committed).
- **Ask-first checklist:** Pause and ask the user before:
  - Changing dependency versions or adding a package in `package.json` / `pnpm-lock.yaml`
  - Installing a new agent skill, plugin, or MCP server
  - Connecting Neon MCP to the production database (even read-only)
  - Running Prisma migrations, schema changes, or data writes
  - Creating a branch off `main`
  - Pushing to `main` or any production branch
  - Deploying to Vercel or any hosting provider
  - Adding AI features that touch user data or Pi UIDs

## 4. Approaches Considered

- **A. Unified `AGENTS.md` + Lean OpenCode Go Role Config (Picked):** `AGENTS.md` (with a thin `CLAUDE.md` pointer) holds the canonical routing tables and guardrails for both Antigravity and OpenCode. OpenCode's built-in `build`, `plan`, and `explore` overrides live in `opencode.jsonc`, and 3 small `.opencode/agents/*.md` files enforce OpenCode Go models and V2 `permissions` on custom roles (`reviewer`, `explorer`, `frontend`). All skills stay in `.agents/skills/` and load on demand.
- **B. Task-specific agents (Rejected):** One agent per task type duplicates skill instructions and drifts whenever installed skills update.
- **C. Docs only (Rejected):** Leaves OpenCode defaulting to free models and gives reviewers/explorers write access.

## 5. Architecture & File Deliverables

| File | Action | Purpose |
| --- | --- | --- |
| `AGENTS.md` | Create (≤140 lines) | Canonical rules: guardrails, normal-branch override, verified Role→Model table, Task→Skill table, `.scratch/` tracker convention, verification gates. |
| `CLAUDE.md` | Create (~10 lines) | Thin pointer to `AGENTS.md` for Claude-compatible tools and skills. |
| `opencode.jsonc` | Modify | Default model → `opencode-go/deepseek-v4.1-flash`; `instructions` → `["AGENTS.md", "~/.claude/CLAUDE.md"]`; keep built-in `build`, `plan`, and `explore` overrides on OpenCode Go models (preserving OpenCode v2.6.6's built-in `plan` mode `instructions.selected`/`unselected` hooks and `explore` read-only rules); remove inline `frontend`; preserve `mcp.servers`. |
| `.opencode/agents/reviewer.md` | Create | Custom V2 `subagent` (`opencode-go/glm-5.4#high`), read-only `permissions` denying `edit`, `shell`, and `subagent`. |
| `.opencode/agents/explorer.md` | Create | Custom V2 `subagent` (`opencode-go/deepseek-v4.1-flash#high`), read-only `permissions` denying `edit`, `shell`, and `subagent`; prompt mandates exact `file:line` citations. |
| `.opencode/agents/frontend.md` | Create | Custom V2 `subagent` (`opencode-go/deepseek-v4.1-flash#max`), focused on Next.js, Tailwind 4, shadcn/ui, and `impeccable` review. |
| `docs/AI_SETUP_AND_WORKFLOW.md` | Modify | Living operational playbook: T3 `delegate_task` vs native `invoke_subagent` rules, SDD loop with Windows Git Bash note, normal-branch default, ask-first checklist, and Neon MCP DB-stats audit flow. |
| `.gitignore` | Modify | Add `.superpowers/` and `.scratch/` (no `.worktrees/`). |
| `eslint.config.mjs` | Modify | Add `.superpowers/**` and `.scratch/**` to `globalIgnores`. |
| `tsconfig.json` | Modify | Add `.superpowers` and `.scratch` to `exclude`. |
| `.agents/skills/grilling/` + `skills-lock.json` | Install *(ask-first)* | `npx skills add https://github.com/mattpocock/skills --skill grilling` (inspected for safety before keeping) to unblock `grill-with-docs`, `improve-codebase-architecture`, `triage`, and `wayfinder`. |
| `package.json`, `pnpm-lock.yaml`, `vitest.config.ts`, `lib/__tests__/utils.test.ts` | Add *(ask-first)* | Add `vitest` devDependency, `"test": "vitest run"` and `"test:watch": "vitest"` scripts, native `@/*` alias config, and pure-helper smoke test on `@/lib/utils`. |

**OpenCode v2.6.6 compatibility note:** Verified via `opencode debug agents` that OpenCode attaches built-in `plan` mode hooks (`instructions.selected`/`unselected`) and `explore` read-only permissions to the built-in agent IDs. Keeping `build`, `plan`, and `explore` overrides inside `opencode.jsonc` preserves those hooks while custom roles (`reviewer`, `explorer`, `frontend`) live in `.opencode/agents/*.md` with V2 `permissions:` arrays.

## 6. Verified Role → Provider / Model Routing Table

*Privacy rule:* Never route proprietary MitiMara code to `opencode/*-free` or `opencode-go/beam-contributor`.  
*T3 dispatch rule:* Antigravity children with default settings may use `invoke_subagent`; cross-provider OpenCode Go children, custom `thought_level`/`variant`, or opt-in `isolation: "worktree"` use T3 `delegate_task`.

| Role | Primary | Fallback / Alt | Key Rule |
| --- | --- | --- | --- |
| **Architect / Planner / Final Reviewer** | `antigravity`: `gemini-4-neon` (`thought_level: "high"` / `"xhigh"`) or `gemini-pro-orchestrator-neon` | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`, separate quota); `opencode`: `opencode-go/kimi-k3.1-pro` (`variant: "high"`), `opencode-go/glm-5.4` | Always start new Next.js features in Plan Mode; switch to `claude-opus-5-5` if Neon over-engineers. |
| **Standard Implementer** (multi-file, API/DB) | `antigravity`: `gemini-helium` (`thought_level: "high"`) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`variant: "max"`), then `opencode-go/kimi-k3.1-pro`, `opencode-go/glm-5.4`, `opencode-go/minimax-m4`, `opencode-go/qwen4-max` | Use `deepseek-v4.1-flash` first on OpenCode Go to preserve smaller pools on `qwen4-max` / `minimax-m4`. |
| **Fast / Mechanical Implementer** (1–2 files, schemas, tests) | `opencode`: `opencode-go/deepseek-v4.1-flash` or `opencode-go/hy4-flash` | `opencode`: `opencode-go/mimo-v2.6-flash`, `opencode-go/glm-5.3-flash`, `opencode-go/gpt-6-luna` | Both primaries sit in Go's highest-allowance tier. |
| **Task / Diff Reviewer** | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/glm-5.4` | Small diffs: `opencode-go/gpt-6-luna` / `opencode-go/glm-5.3-flash`; Whole-branch: `antigravity` `claude-opus-5-5` / `gemini-4-neon` | **Cross-family rule:** never let the model family that wrote a feature perform its final merge review. |
| **Explorer / Researcher** (read-only) | `antigravity`: `gemini-helium` (`thought_level: "medium"`) | `opencode`: `opencode-go/deepseek-v4.1-flash` or `opencode-go/kimi-k3.1-pro` | Require exact `file:line` citations in every prompt to counter hallucination. |
| **Frontend / UI & Styling** | `antigravity`: `gemini-4-neon` (layout/design) → `gemini-helium` (variants) | `opencode`: `opencode-go/deepseek-v4.1-flash`, `opencode-go/mimo-v2.6-pro`, or `opencode-go/kimi-k3.1-pro` | Always pair with an `impeccable` UI pass. |
| **Subtle Debugger** (races, caching, TS generics) | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`) or `gemini-4-neon` (`thought_level: "xhigh"`) | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/deepseek-v4.1-flash` (`variant: "max"`) | Alternate Opus 5.5 and Neon `xhigh` when stuck — different model families catch each other's blind spots. |

*Verified option ranges (via `orchestrator_capabilities`):* `claude-opus-5-5` caps `thought_level` at `"high"` (no `"xhigh"`). `deepseek-v4.1-flash`, `kimi-k3.1-pro`, `glm-5.4`, and `glm-5.3-flash` support `variant`: `low`, `high`, `max`. `hy4-flash` supports `none`, `high`. `gpt-6-luna` and `minimax-m4` support up to `max`. `qwen4-max` supports up to `xhigh`. `mimo-v2.6-flash` and `mimo-v2.6-pro` take no variant.

## 7. Skill Routing & Conventions

| Task Type | Directing Skill | Supporting Skills |
| --- | --- | --- |
| New feature / idea | `brainstorming` → `writing-plans` | `grill-with-docs`\*, `domain-modeling`, `prototype`, `codebase-design`, `to-tickets`\* |
| Multi-session overhaul | `wayfinder`\* → `to-tickets`\* → `writing-plans` | `domain-modeling`, `research` |
| Architecture audit / refactor | `improve-codebase-architecture`\* | `codebase-design`, `domain-modeling` (creates `GLOSSARY.md` & `docs/adr/` lazily) |
| Design stress-test | `grill-with-docs`\* | `grilling`, `domain-modeling` |
| Execute medium/high-risk plan | `subagent-driven-development` | Normal branch off `develop` (`using-git-worktrees` opt-in only), `test-driven-development`, `verification-before-completion` → `finishing-a-development-branch` |
| Execute small plan (1–3 tasks) | `executing-plans` | `test-driven-development`, `verification-before-completion`, fresh cross-family review → `finishing-a-development-branch` |
| Independent parallel scans/fixes | `dispatching-parallel-agents` | `verification-before-completion` |
| Bug fix / regression | `systematic-debugging` | `test-driven-development`, `verification-before-completion` |
| UI polish / redesign | `impeccable` | `shadcn`, `vercel-react-best-practices` (`next-dev-loop` optional) |
| Next.js perf / bundle / caching | `next-performance` | `next-bundle-optimizer`, `next-cache-components-adoption`, `vercel-react-best-practices` (`next-dev-loop` optional) |
| AI / LangChain / chat | `ai-sdk` | `test-driven-development`, `verification-before-completion` |
| External docs / API lookup | `research` | Background explorer agent, Markdown notes |
| Issue / PR triage | `triage`\* | `grilling`, `domain-modeling` |
| Code review | `requesting-code-review` | `receiving-code-review`, `verification-before-completion` |
| Session handoff | `handoff`\* | — |

- **`*` = user-invoked only** (`disable-model-invocation: true`): `grill-with-docs`, `improve-codebase-architecture`, `to-tickets`, `triage`, `wayfinder`, `handoff`.
- **Retired from active routing:** `prisma-upgrade-v7` (repo is already on Prisma `7.10.1`).
- **Optional:** `next-dev-loop` (kept installed; `agent-browser` is not required globally).
- **Local tracker convention** (for `to-tickets`, `wayfinder`, `triage`): `.scratch/<feature-slug>/issues/<NN>-<slug>.md` (git-ignored, numbered in dependency order).
- **Mandatory closing gate on every code task:** `test-driven-development` → `verification-before-completion` (`pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, plus `pnpm build` when routes/config/rendering change) → `requesting-code-review` / `receiving-code-review` → `finishing-a-development-branch`.

## 8. Verification Criteria

1. `opencode debug agents` and `opencode debug config` load the updated `opencode.jsonc` and `.opencode/agents/{reviewer,explorer,frontend}.md` cleanly, with all configured agent models under `providerID: "opencode-go"` and read-only `permissions` present on `reviewer`, `explorer`, and `explore`.
2. `.agents/skills/grilling/SKILL.md` exists, is recorded in `skills-lock.json`, and passes content/security inspection.
3. `pnpm test` runs Vitest and passes the `@/lib/utils` smoke test without requiring `.env`.
4. `pnpm exec tsc --noEmit` and `pnpm lint` pass with zero errors and ignore `.superpowers/` and `.scratch/`.
5. Repo audit finds zero active `*-free` or `beam-contributor` model assignments in `AGENTS.md`, `CLAUDE.md`, `opencode.jsonc`, and `.opencode/agents/`.
