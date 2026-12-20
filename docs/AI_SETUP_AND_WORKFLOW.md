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

### `subagent-driven-development` vs `executing-plans`
- Use **`subagent-driven-development`** for medium/high-risk or multi-task plans that benefit from fresh per-task implementers and per-task reviewers.
- Use **`executing-plans`** (inline) for small 1–3 task plans or low-risk config/doc work, followed by one fresh cross-family final review.

### Dispatching Subagents
- **Native Antigravity (`invoke_subagent`)**: Use for default Antigravity children (`self` or read-only `research`) when no custom `thought_level`, cross-provider model, or worktree isolation is needed.
- **T3 cross-provider (`delegate_task`)**: Use whenever dispatching:
  - OpenCode Go models (`providerInstanceId: "opencode"`, e.g. `opencode-go/deepseek-v4.1-flash`, `opencode-go/kimi-k3.1-pro`, `opencode-go/glm-5.4`)
  - Custom `thought_level` or `variant` options (per this routing table)
  - Opt-in parallel write isolation (`isolation: "worktree"`)
- **Cross-family final review**: Never let the same model family that implemented a branch perform its final merge review. Pass the review diff file, spec path, plan path, Review Focus items, and any ledger `Ruling:` lines.

### Standalone OpenCode V2 Setup
- `opencode.jsonc` sets the default model to `opencode-go/deepseek-v4.1-flash`, loads `AGENTS.md`, preserves MCP servers (`vercel`, `neon`, `inngest-dev`, `pi-developers`), and pins built-in `build`, `plan` (retaining read-only plan hooks), and `explore` (retaining read-only permissions) to OpenCode Go.
- Custom subagents under `.opencode/agents/` use V2 `permissions:` arrays:
  - `reviewer.md` (`opencode-go/glm-5.4#high`) — denies `edit`, `shell`, `subagent`
  - `explorer.md` (`opencode-go/deepseek-v4.1-flash#high`) — denies `edit`, `shell`, `subagent`; mandates exact `file:line` citations
  - `frontend.md` (`opencode-go/deepseek-v4.1-flash#max`) — Next.js 16, Tailwind 4, shadcn/ui, Framer Motion + `impeccable`
- Validate changes anytime with `opencode debug config` and `opencode debug agents`.

### Verified Role → Provider / Model Routing

| Role | Primary | Fallback / Alt | Key Routing Rule |
| --- | --- | --- | --- |
| **Architect / Planner / Final Reviewer** | `antigravity`: `gemini-4-neon` (`thought_level: "high"` / `"xhigh"`) or `gemini-pro-orchestrator-neon` (Orchestrator: Neon + Helium) | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`, separate quota); `opencode`: `opencode-go/kimi-k3.1-pro` (`variant: "high"`), `opencode-go/glm-5.4` | Always start new Next.js features in Plan Mode; switch to `claude-opus-5-5` if Neon over-engineers. |
| **Standard Implementer** (multi-file, API/DB) | `antigravity`: `gemini-helium` (`thought_level: "high"`) | `opencode`: `opencode-go/deepseek-v4.1-flash` (DeepSeek V4.1 Flash 1214, `variant: "max"`), then `kimi-k3.1-pro`, `glm-5.4`, `minimax-m4`, `qwen4-max` | Use `deepseek-v4.1-flash` first on OpenCode Go to preserve the smaller `$15` pools on `qwen4-max` / `minimax-m4`. |
| **Fast / Mechanical Implementer** (1–2 files, schemas, tests) | `opencode`: `opencode-go/deepseek-v4.1-flash` (DeepSeek V4.1 Flash 1214) or `opencode-go/hy4-flash` | `opencode`: `opencode-go/mimo-v2.6-flash`, `opencode-go/glm-5.3-flash`, `opencode-go/gpt-6-luna` (OpenCode Free only for non-sensitive/public code) | Prefer OpenCode Go here; both primaries sit in Go's highest-allowance tier (`~43K–60K req/5h` on the `$100/mo` tier). |
| **Task / Diff Reviewer** | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/glm-5.4` | Small diffs: `opencode-go/gpt-6-luna` / `opencode-go/glm-5.3-flash`; whole-branch: `antigravity` `claude-opus-5-5` / `gemini-4-neon` | Never let the same model family that wrote a feature perform its final merge review. |
| **Explorer / Researcher** (read-only) | `antigravity`: `gemini-helium` (`thought_level: "medium"`, 1M ctx) | `opencode`: `opencode-go/deepseek-v4.1-flash` or `opencode-go/kimi-k3.1-pro` (OpenCode Free only for OSS/public code) | Require exact `file:line` citations in every prompt. |
| **Frontend / UI & Styling** | `antigravity`: `gemini-4-neon` (layout/design) → `gemini-helium` (variants) | `opencode`: `opencode-go/deepseek-v4.1-flash` (multimodal), `opencode-go/kimi-k3.1-pro`, or `opencode-go/mimo-v2.6-pro` | Use Neon/Helium for screenshot-to-JSX and Tailwind polish; always pair with an `impeccable` UI pass. |
| **Subtle Debugger** (races, caching, TS generics) | `antigravity`: `claude-opus-5-5` (`thought_level: "high"`, separate pool) or `gemini-4-neon` (`thought_level: "xhigh"`) | `opencode`: `opencode-go/kimi-k3.1-pro` or `opencode-go/deepseek-v4.1-flash` (`variant: "max"`) | Alternate between Opus 5.5 and Neon `xhigh` when stuck — different model families catch each other's blind spots. |

*Option bounds:* `claude-opus-5-5` caps `thought_level` at `"high"`. `deepseek-v4.1-flash`, `kimi-k3.1-pro`, `glm-5.4`, `glm-5.3-flash` accept `variant`: `low`/`high`/`max`. `hy4-flash`: `none`/`high`. `gpt-6-luna`, `minimax-m4`: up to `max`. `qwen4-max`: up to `xhigh`. `mimo-v2.6-flash`/`mimo-v2.6-pro`: no variant.

*Quota strategy:* Default fast/mechanical implementation and per-task/diff review to OpenCode Go (`deepseek-v4.1-flash` first) so Google AI Pro quota subsidizes planning, architecture, UI layout/design, subtle debugging, and the mandatory cross-family whole-branch review on Antigravity. When Antigravity quota is tight, push Standard Implementer and Explorer work down to OpenCode Go instead.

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
- **Known refactor pitfall:** `config/site.ts` imports `@/env.mjs` at module load, which triggers `@t3-oss/env-nextjs` validation and throws when full env vars are absent. Do not import `config/site.ts` (or modules importing it like `lib/tree/is-verification-complete.ts`) in unit tests until domain constants are decoupled from `env.mjs`.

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
