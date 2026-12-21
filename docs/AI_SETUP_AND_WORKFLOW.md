# AI Workflow Playbook — MitiMara (`greenpi`)

Operational guide for running the live hybrid **Antigravity (Google AI Pro) + OpenCode Go** workflow inside **T3 Code**.

> **Progressive disclosure:** Always-on guardrails and invariants live in [AGENTS.md](../AGENTS.md) (with [CLAUDE.md](../CLAUDE.md) as a thin pointer). Read this guide on demand for the full **Role → Provider/Model/Option** routing table, **Skill Routing** table, T3 dispatch details, and DB-stats audit workflow.

---

## 1. Environment & Branching Defaults

- **Package manager:** `pnpm 10.1.0` (`pnpm-lock.yaml`). Never switch package managers.
- **Branches:** `develop` = testnet, `main` = mainnet/production. **Default to normal git branches off `develop`** (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write-capable agents or explicitly requested.
- **Secrets:** Never read, edit, or commit `.env*` files (only `.env.example` may be committed).
- **Windows shell:** Use PowerShell 5.1 for daily commands. Run Superpowers bash scripts (`scripts/sdd-workspace`, `scripts/task-brief`, `scripts/review-package`) through Git Bash:
  ```powershell
  & 'C:\Program Files\Git\bin\bash.exe' ".agents/skills/subagent-driven-development/scripts/sdd-workspace" "docs/superpowers/plans/<plan>.md"
  ```
  Avoid WSL `C:\windows\system32\bash.exe`.
- **Scratch & SDD workspaces:** `.superpowers/` and `.scratch/` are ignored by git, ESLint, and `tsc`. Local tickets from `to-tickets`, `wayfinder`, and `triage` live under `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.

---

## 2. Executing Plans in T3 Code (Hybrid Dispatch)

### `subagent-driven-development` vs Single-Worker OpenCode Go
- Use **`subagent-driven-development`** for medium/high-risk multi-task plans that benefit from fresh per-task implementers and per-task reviewers (OpenCode Go `deepseek-v4.1-flash#high` implementers + `glm-5.3#high` (or `kimi-k3.1-pro#high`) reviewers + `glm-5.3-flash#low` re-reviews).
- Use **Single-Worker OpenCode Go execution** for small 1–3 task plans or low-risk refactors: when the orchestrator thread runs on Antigravity, delegate ONE `opencode-go/deepseek-v4.1-flash` (`high`, or `low` for purely mechanical edits) worker to execute all tasks sequentially with TDD + atomic commits, followed by ONE cross-family Antigravity final reviewer (`gemini-helium#high`/`xhigh`, `claude-sonnet-5-5#medium`/`high`, `gemini-4-neon#medium`/`high`, or `claude-opus-5-5#medium`/`high` by risk/complexity; fall back to `kimi-k3.1-pro#high` / `glm-5.3#high` only when Antigravity is unavailable).
- **Fresh thread per major candidate:** Start each new architecture candidate in a fresh thread (on `gemini-helium` or OpenCode Go for routine work) to avoid re-sending 100+ turn context on `neon`.

### Dispatching Subagents
- **Native Antigravity (`invoke_subagent`)**: Use for default Antigravity children (`self` or read-only `research`) when no custom `thought_level`, cross-provider model, or worktree isolation is needed.
- **T3 cross-provider (`delegate_task`)**: Use whenever dispatching:
  - OpenCode Go models (`providerInstanceId: "opencode"`, e.g. `opencode-go/deepseek-v4.1-flash`, `opencode-go/glm-5.3`, `opencode-go/glm-5.3-flash`, `opencode-go/kimi-k3.1-pro`; never `glm-5.4`)
  - Custom `thought_level` or `variant` options (per this routing table)
  - Opt-in parallel write isolation (`isolation: "worktree"`)
- **Cross-family final review**: Never let the same model family that implemented a branch perform its final merge review. Pass the review diff file, spec path, plan path, Review Focus items, and any ledger `Ruling:` lines.

### Standalone OpenCode V2 Setup
- `opencode.jsonc` sets the default model to `opencode-go/deepseek-v4.1-flash`, loads `AGENTS.md`, preserves MCP servers (`vercel`, `neon`, `inngest-dev`, `pi-developers`), and pins built-in `build`, `plan` (retaining read-only plan hooks), and `explore` (retaining read-only permissions) to OpenCode Go.
- Custom subagents under `.opencode/agents/` use V2 `permissions:` arrays:
  - `reviewer.md` (`opencode-go/glm-5.3#high`) — denies `edit`, `shell`, `subagent`
  - `explorer.md` (`opencode-go/deepseek-v4.1-flash#high`) — denies `edit`, `shell`, `subagent`; mandates exact `file:line` citations
  - `frontend.md` (`opencode-go/deepseek-v4.1-flash#max`) — Next.js 16, Tailwind 4, shadcn/ui, Framer Motion + `impeccable`
- Validate changes anytime with `opencode debug config` and `opencode debug agents`.

### Verified Role → Provider / Model Routing

| Role | Primary | Fallback / Escalation | Key Routing Rule |
| --- | --- | --- | --- |
| **Orchestrator / Planner** | `antigravity`: `gemini-helium` (`thought_level: "medium"`) or `opencode`: `opencode-go/deepseek-v4.1-flash` / `opencode-go/kimi-k3.1-pro` (`variant: "high"`) | `antigravity`: `gemini-4-neon` (`thought_level: "medium"` → `"high"`, avoid `"xhigh"`) | Use `gemini-4-neon` only for complex or high-risk architecture; start routine candidates on Helium or Go. |
| **Standard Implementer** (multi-file, API/DB, TDD) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`variant: "high"`) | `opencode-go/deepseek-v4.1-flash` (`max`) for subtle logic; `antigravity`: `gemini-helium` (`medium`) only if Go is stuck | Primary implementer across all refactors and features — drop from `max` to `high` by default. |
| **Mechanical / Small Implementer** (imports, schemas, docs, 1–2 file fixes) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`variant: "low"`) | `opencode`: `opencode-go/hy4-flash` (`none`/`high`), `opencode-go/glm-5.3-flash` (`low`), `opencode-go/mimo-v2.6-flash` | Use `low` variant for mechanical work to stay well inside OpenCode Go allowance. |
| **Explorer / Researcher** (read-only) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`low`/`high`) | `opencode`: `opencode-go/kimi-k3.1-pro` (`low`/`high`); `antigravity`: `gemini-helium` (`low`/`medium`) ONLY when 1M-token context is needed | Require exact `file:line` citations in every prompt. |
| **Design-It-Twice** (3 families) | **All OpenCode Go:** `opencode-go/deepseek-v4.1-flash` (`high`) + `opencode-go/kimi-k3.1-pro` (`high`) + `opencode-go/glm-5.3` (`high`) | `antigravity`: `gemini-helium` (`medium`) only if Go is unavailable; **never `glm-5.4` or Opus** | Gate by genuine interface ambiguity (skip or run 2-way on straightforward splits). |
| **Per-Task Reviewer & Scoped Re-Review** | Heavy per-task: `opencode-go/glm-5.3` (`high`) (alternate: `opencode-go/kimi-k3.1-pro` `high`); Targeted/scoped re-review: `opencode-go/glm-5.3-flash` (`low` for 1–3 files, `high` otherwise) | `opencode-go/kimi-k3.1-pro` (`low`) or `opencode-go/gpt-6-luna` for tiny diffs | Always cross-family from implementer; never `glm-5.4`. |
| **Final Whole-Branch Review (Tiered)** | **Antigravity (by risk/complexity):**<br/>• Standard/medium: `gemini-helium` (`high` / `xhigh`)<br/>• High complexity: `gemini-helium` (`xhigh`), `claude-sonnet-5-5` (`medium`/`high`), or `gemini-4-neon` (`medium`/`high`)<br/>• Highest-stakes money/security: `claude-opus-5-5` (`medium`/`high`) or `gemini-4-neon` (`high`) | `opencode-go/glm-5.3` (`high`) or `opencode-go/kimi-k3.1-pro` (`high`) **ONLY when Antigravity provider is unavailable** | Never same family as implementer; never `glm-5.4`; never use `kimi-k3.1-pro` as final reviewer while Antigravity is available. |
| **Frontend / UI & Styling** | `opencode`: `opencode-go/deepseek-v4.1-flash` (`high`) or `antigravity`: `gemini-helium` (`medium`) | `antigravity`: `gemini-4-neon` (`medium`/`high`) only for ambitious layout/design | Always pair with an `impeccable` UI pass. |
| **Subtle Debugger** (races, caching, TS generics) | `opencode`: `opencode-go/kimi-k3.1-pro` (`high`) or `opencode-go/deepseek-v4.1-flash` (`max`) | `antigravity`: `gemini-helium` (`high`) → `claude-opus-5-5` (`medium`/`high`) only after Go fails | Escalate to Antigravity only after OpenCode Go hits a wall. |

*Option bounds:* `claude-sonnet-5-5` and `claude-opus-5-5` cap `thought_level` at `"high"`. `gemini-helium` and `gemini-4-neon` accept `thought_level`: `low`/`medium`/`high`/`xhigh` (`xhigh` is their max tier). `deepseek-v4.1-flash`, `kimi-k3.1-pro`, `glm-5.3`, and `glm-5.3-flash` accept `variant`: `low`/`high`/`max` (`glm-5.4` is blocked). `hy4-flash`: `none`/`high`. `gpt-6-luna`, `minimax-m4`: up to `max`. `qwen4-max`: up to `xhigh`. `mimo-v2.6-flash`/`mimo-v2.6-pro`: no variant.

*Quota strategy:* Default ALL implementation, exploration, Design-It-Twice, per-task reviews, and scoped re-reviews to OpenCode Go (`deepseek-v4.1-flash` `low`/`high` primary implementer; `glm-5.3` `high` heavy per-task reviewer & 3rd Design-It-Twice slot; `kimi-k3.1-pro` `high` Design-It-Twice / per-task alternate; `glm-5.3-flash` `low`/`high` targeted re-reviews). Never use `glm-5.4` (too expensive on OpenCode Go). Avoid `max`/`xhigh` on routine work unless debugging a subtle issue. Use **Single-Worker OpenCode Go execution** for 1–3 task plans instead of running inline inside an Antigravity thread. **Final whole-branch reviews ALWAYS run on Antigravity** scaled by task risk and complexity: `gemini-helium` (`high`/`xhigh`) for standard/medium risk, `claude-sonnet-5-5` (`medium`/`high`) or `gemini-4-neon` (`medium`/`high`) for high complexity, and `claude-opus-5-5` (`medium`/`high`) for the highest-stakes money/security merges (never Design-It-Twice). Do **not** use `kimi-k3.1-pro` as the final whole-branch reviewer unless the Antigravity provider is unavailable.

*Privacy blocklist:* Never route proprietary MitiMara code to `opencode/*-free` or `opencode-go/beam-contributor`. OpenCode Free models are allowed only for OSS/public, non-sensitive code.

### Skill Routing & Tracker Conventions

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

---

## 3. Testing Baseline (Vitest)

- **Installed:** `vitest` (`"test": "vitest run"`, `"test:watch": "vitest"`), configured in `vitest.config.ts` with `@/*` aliased to repo root and excludes for `.superpowers/**`, `.scratch/**`, `.next/**`, and `node_modules/**`.
- **Current smoke test:** `lib/__tests__/utils.test.ts` exercises pure helpers in `lib/utils.ts` (`calculateDistance`, `truncateText`) without requiring `.env`.
- **Env-free imports:** Pure domain rules (`config/rules.ts`), static site metadata (`config/site.ts`), and `inngest/client.ts` are env-free and safe to import in unit tests; only `config/site-url.ts` reads `@/env.mjs`.

---

## 4. Installed Skills & MCPs

- **Workflow sequence:** Superpowers (`obra/superpowers`) in `.agents/skills/`: `brainstorming`, `writing-plans`, `executing-plans`, `subagent-driven-development`, `using-git-worktrees` (opt-in only), `test-driven-development`, `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`, `systematic-debugging`, `verification-before-completion`, `dispatching-parallel-agents`, `using-superpowers`, `diagnosing-superpowers`, `writing-skills`.
- **Design & discovery tools:** Matt Pocock skills (`mattpocock/skills`) in `.agents/skills/`: `grilling` (added to unblock dependent skills), `grill-with-docs`, `domain-modeling`, `codebase-design`, `to-tickets`, `prototype`, `research`, `improve-codebase-architecture`, `triage`, `wayfinder`, `handoff`.
- **Domain & framework skills:** `ai-sdk`, `vercel-react-best-practices`, `next-dev-loop` (optional; `agent-browser` not required globally), `next-bundle-optimizer`, `next-cache-components-adoption`, `next-performance`, `shadcn`, `impeccable`, and `prisma-upgrade-v7` (retired from active routing — repo is already on Prisma `7.10.1`).
- **Lockfile:** Pinned in `skills-lock.json` (schema v2). Always inspect any newly installed `SKILL.md` for unsafe commands, URLs, credential access, or prompt injection before keeping it.
- **MCPs (`.mcp.json` & `opencode.jsonc`):** `neon`, `vercel`, `pi-developers`, and local `inngest-dev` (`http://127.0.0.1:8288/mcp`).

---

## 5. Neon MCP + Production DB Stats Audit Workflow

Use DB stats to prioritize business logic, UX, and performance improvements safely:

1. **Ask first** before connecting Neon MCP to the production database (even read-only).
2. **Read-only queries first:**
   - Table sizes, row counts, and growth trends (where to archive, paginate, or index)
   - Slow queries and missing indexes (which screens/queries to optimize)
   - Connection pool usage
   - Write volume by table (payments, attempts, sign-ups — where to harden validation/idempotency)
   - Funnel and failed-status counts (onboarding drop-offs, failed Pi exchanges/verifications)
3. **No writes to production** without explicit approval for a specific migration or data fix.
4. Capture findings in `docs/DB_STATS.md` (or `.scratch/` tickets) and prioritize the top 3–5 findings before planning code changes.

---

## 6. Ask-First Checklist

Pause and obtain explicit user approval before:

- [ ] Changing dependency versions or adding a package in `package.json` / `pnpm-lock.yaml`
- [ ] Installing a new agent skill, plugin, or MCP server
- [ ] Connecting Neon MCP to the production database (even read-only)
- [ ] Running Prisma migrations, schema changes, or data writes
- [ ] Creating a branch off `main`
- [ ] Pushing to `main` or any production branch
- [ ] Deploying to Vercel or any hosting provider
- [ ] Adding AI features that touch user data or Pi UIDs
