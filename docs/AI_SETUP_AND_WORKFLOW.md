# AI Workflow Playbook — MitiMara (`greenpi`)

Operational guide for running the live hybrid **Antigravity (Google AI Pro) + OpenCode Go** workflow inside **T3 Code**.

> **Single source of truth:** Project guardrails, verified model IDs, skill routing, privacy blocklist, and verification commands live in [AGENTS.md](../AGENTS.md) (with [CLAUDE.md](../CLAUDE.md) as a thin pointer). Do not duplicate those tables here.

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
  - Custom `thought_level` or `variant` options (per [AGENTS.md](../AGENTS.md))
  - Opt-in parallel write isolation (`isolation: "worktree"`)
- **Cross-family final review**: Never let the same model family that implemented a branch perform its final merge review. Pass the review diff file, spec path, plan path, Review Focus items, and any ledger `Ruling:` lines.

### Standalone OpenCode V2 Setup
- `opencode.jsonc` sets the default model to `opencode-go/deepseek-v4.1-flash`, loads `AGENTS.md`, preserves MCP servers (`vercel`, `neon`, `inngest-dev`, `pi-developers`), and pins built-in `build`, `plan` (retaining read-only plan hooks), and `explore` (retaining read-only permissions) to OpenCode Go.
- Custom subagents under `.opencode/agents/` use V2 `permissions:` arrays:
  - `reviewer.md` (`opencode-go/glm-5.4#high`) — denies `edit`, `shell`, `subagent`
  - `explorer.md` (`opencode-go/deepseek-v4.1-flash#high`) — denies `edit`, `shell`, `subagent`; mandates exact `file:line` citations
  - `frontend.md` (`opencode-go/deepseek-v4.1-flash#max`) — Next.js 16, Tailwind 4, shadcn/ui, Framer Motion + `impeccable`
- Validate changes anytime with `opencode debug config` and `opencode debug agents`.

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
