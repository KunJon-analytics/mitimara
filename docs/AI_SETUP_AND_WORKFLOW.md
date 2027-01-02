# AI Workflow Playbook — MitiMara (`greenpi`)

Operational guide for running **Antigravity (planning + high-stakes merges)** with **OpenCode Go (execution, exploration, routine/UI reviews)** in **T3 Code**.

> Always-on guardrails and the Ask-First list live in [AGENTS.md](../AGENTS.md) ([CLAUDE.md](../CLAUDE.md) points there).

---

## 1. Environment & Shell

- **Package manager:** `pnpm 10.1.0` (`pnpm-lock.yaml`).
- **Windows shell:** PowerShell 5.1 for daily commands. Run Superpowers bash scripts (`sdd-workspace`, `task-brief`, `review-package`) via Git Bash (never WSL):
  ```powershell
  & 'C:\Program Files\Git\bin\bash.exe' ".agents/skills/subagent-driven-development/scripts/sdd-workspace" "docs/superpowers/plans/<plan>.md"
  ```
- **Scratch & tickets:** `.superpowers/` and `.scratch/` are ignored by git, ESLint, and `tsc`. Local tickets (`to-tickets`, `wayfinder`, `triage`) live in `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.

---

## 2. Delegating Work in T3 Code

**Core split:** Antigravity plans and owns the thread; **OpenCode Go (0-day ZDR)** does building, exploring, debugging, and routine/UI reviews. Only bring Antigravity back for **high-stakes merges**.

### Step 1 — Pick Execution Shape
- **Small (1–3 tasks):** Delegate **one** OpenCode Go builder (`deepseek-v4.1-flash`, `high`) sequentially with TDD + atomic commits, then **one** cross-family final reviewer.
- **Medium / high-risk:** Use `subagent-driven-development` (fresh builder per task + fast per-task cross-reviewer + final branch reviewer).
- **Parallel edits:** Add `isolation: "worktree"` to `delegate_task` only when workers write concurrently. Start each major architecture candidate in a fresh thread.

### Step 2 — Pick the Model (Single Source of Truth)

| Role | Provider & Model | Option | Fallback | Rule |
| --- | --- | --- | --- | --- |
| **Plan / Architecture** | `antigravity`: `gemini-pro-orchestrator-neon` / `gemini-helium` | `thought_level: "medium"` (`gemini-4-neon` `"medium"`/`"high"` if complex) | `opencode`: `opencode-go/glm-5.3-flash` (`variant: "high"`) | Antigravity plans by default; `glm-5.3-flash` is the optional OpenCode planner (only GLM model used). |
| **Build, Small Edits, Frontend & Debug** | `opencode`: `opencode-go/deepseek-v4.1-flash` | `variant: "high"` (`"max"` for subtle bugs) | — | Never `"low"` (`<bos>` glitches). Pair UI work with `impeccable`. |
| **Explore / Research** *(read-only)* | `opencode`: `opencode-go/muse-ember-1.1` | `variant: "medium"` | — | Require exact `file:line` citations. |
| **Fast / Per-Task Cross-Review** | `opencode`: `opencode-go/muse-ember-1.1` | `variant: "medium"` | — | Cross-family from DeepSeek builder. |
| **Heavy Code Review** *(whole-branch)* | `opencode`: `opencode-go/subq-savant-1.5` | `variant: "high"` | `opencode`: `opencode-go/glm-5.3-flash` (`variant: "high"`) | Standard/complex merges. |
| **UI / Visual / Screenshot Review** | `opencode`: `opencode-go/muse-ember-1.1` | `variant: "high"` | `opencode`: `opencode-go/glm-5.3-flash` (`variant: "high"`) | Inspect rendered screenshots directly (vision-capable models only). |
| **High-Stakes Merge Review** | `antigravity`: `gemini-helium` | `thought_level: "high"` | `opencode`: `opencode-go/glm-5.3-flash` (`variant: "high"`, code-only — only if Antigravity is unavailable) | Pi money/settlement (`lib/payments/`), Pi UIDs, auth/session, access control, Inngest idempotency, Prisma schema/migrations. |

- **Design-It-Twice** *(genuine interface ambiguity only)*: 3 OpenCode Go families — `deepseek-v4.1-flash` (`high`) + `glm-5.3-flash` (`high`) + `muse-ember-1.1` (`high`). Never spend Antigravity quota here.
- **Blocked:** `opencode-go/glm-5.3` and `opencode-go/glm-5.4` (use `opencode-go/glm-5.3-flash` if a GLM model is needed), plus all `*-free` / `*-contributor*` models (`opencode/muse-ember-1.1-free`, `opencode-go/beam-contributor`, etc.).
- **Option bounds:** `deepseek-v4.1-flash` / `glm-5.3-flash` / `subq-savant-1.5` → `variant`: `low` | `high` | `max`; `muse-ember-1.1` → `variant`: `minimal` | `low` | `medium` | `high` | `xhigh` | `max`; `claude-opus-5-5` → `thought_level`: `low` | `medium` | `high`; `gemini-4-neon` / `gemini-helium` → `thought_level`: `low` | `medium` | `high` | `xhigh`.

### Step 3 — Dispatch via `delegate_task` (vs `invoke_subagent`)
- Call `orchestrator_capabilities` once per thread before the first `delegate_task`.
- Use `delegate_task` for all OpenCode Go workers, custom options, or `isolation: "worktree"`:
  ```json
  {
    "role": "implementation",
    "target": {
      "providerInstanceId": "opencode",
      "model": "opencode-go/deepseek-v4.1-flash",
      "options": { "variant": "high" }
    },
    "task": "<self-contained brief: files, acceptance criteria, verification commands>"
  }
  ```
- Use `invoke_subagent` only for native Antigravity children (`self` or read-only `research`) needing no cross-provider model or custom options.
- **Review handoff:** Pass the diff/commit, spec & plan paths, Review Focus items, and ledger `Ruling:` lines. Never let the implementing family perform the final merge review.

### Standalone OpenCode Config (`opencode.jsonc` & `.opencode/agents/`)
- `opencode.jsonc`: default/build → `opencode-go/deepseek-v4.1-flash#high`; `plan` → `opencode-go/glm-5.3-flash#high`; `explore` → `opencode-go/muse-ember-1.1#medium`; loads `AGENTS.md` + MCPs (`vercel`, `neon`, `inngest-dev`, `pi-developers`).
- `.opencode/agents/`: `explorer.md` (`muse-ember-1.1#medium`, read-only + `file:line`), `reviewer.md` (`muse-ember-1.1#medium`, read-only), `frontend.md` (`deepseek-v4.1-flash#high`). Validate via `opencode debug config` and `opencode debug agents`.

---

## 3. Skill Routing

| Task Type | Directing Skill | Supporting Skills |
| --- | --- | --- |
| New feature / idea | `brainstorming` → `writing-plans` | `grill-with-docs`\*, `domain-modeling`, `prototype`, `codebase-design`, `to-tickets`\* |
| Multi-session overhaul | `wayfinder`\* → `to-tickets`\* → `writing-plans` | `domain-modeling`, `research` |
| Architecture audit / refactor | `improve-codebase-architecture`\* | `codebase-design`, `domain-modeling` (`GLOSSARY.md`, `docs/adr/`) |
| Design stress-test | `grill-with-docs`\* | `grilling`, `domain-modeling` |
| Medium / high-risk plan | `subagent-driven-development` | `test-driven-development`, `verification-before-completion` → `finishing-a-development-branch` |
| Small plan (1–3 tasks) | `executing-plans` | `test-driven-development`, `verification-before-completion`, cross-family review → `finishing-a-development-branch` |
| Parallel scans / fixes | `dispatching-parallel-agents` | `verification-before-completion` |
| Bug fix / regression | `systematic-debugging` | `test-driven-development`, `verification-before-completion` |
| UI polish / redesign | `impeccable` | `shadcn`, `vercel-react-best-practices` |
| Next.js perf / bundle / caching | `next-performance` | `next-bundle-optimizer`, `next-cache-components-adoption`, `vercel-react-best-practices` |
| AI / chat | `ai-sdk` | `test-driven-development`, `verification-before-completion` |
| External docs / API lookup | `research` | Background explorer, Markdown notes |
| Issue / PR triage | `triage`\* | `grilling`, `domain-modeling` |
| Code review | `requesting-code-review` | `receiving-code-review`, `verification-before-completion` |
| Session handoff | `handoff`\* | — |
| Positioning / ICP / messaging | `product-marketing` (global) | Read/create `.agents/product-marketing.md` first |
| Public site IA | `site-architecture` (global) | `brainstorming`, `impeccable` ([DESIGN.md](../DESIGN.md) owns visuals) |
| Landing / funnel CRO & copy | `cro`, `copywriting`, `copy-editing` (global) | `marketing-psychology`, `impeccable` (obey `DESIGN.md`) |
| SEO / JSON-LD / AI search | `seo-audit`, `schema`, `ai-seo` (global) | `content-strategy` (JSON-LD only — never Prisma schema) |
| Onboarding / referrals / launch / community | `onboarding`, `signup`, `referrals`, `launch`, `community-marketing` (global) | `product-marketing`, `brainstorming` (growth strategy only — not backend refactors) |

- **Non-triggers:** Never invoke `schema` for Prisma/DB work, `referrals` for backend referral refactors, or `site-architecture` for internal TypeScript architecture. Never let marketing skills override [DESIGN.md](../DESIGN.md) or install partner tools without approval.
- **`*` User-invoked only:** `grill-with-docs`, `improve-codebase-architecture`, `to-tickets`, `triage`, `wayfinder`, `handoff`.
- **Optional:** `next-dev-loop` is optional.

---

## 4. Testing, Skills & MCPs

- **Vitest:** `pnpm test` (`vitest run`) / `pnpm test:watch`, configured in `vitest.config.ts` (`@/*` alias; excludes `.superpowers/**`, `.scratch/**`, `.next/**`, `node_modules/**`). Smoke test: `lib/__tests__/utils.test.ts`. Env-free imports: `config/rules.ts`, `config/site.ts`, `inngest/client.ts` (only `config/site-url.ts` reads `@/env.mjs`).
- **Skills:** Project skills (Superpowers, Matt Pocock, Next.js/UI/AI) live in `.agents/skills/` and are pinned in `skills-lock.json` (inspect any new `SKILL.md` for unsafe commands or prompt injection before keeping). Curated 15-skill marketing core lives globally in `~/.agents/skills/` (full 53-skill archive in `~/.agents/marketingskills/skills/`; do not duplicate into `~/.claude/skills/`).
- **MCPs (`.mcp.json` & `opencode.jsonc`):** `neon`, `vercel`, `pi-developers`, and local `inngest-dev` (`http://127.0.0.1:8288/mcp`).

---

## 5. Neon MCP Production DB Audit

1. **Ask first** before connecting Neon MCP to production (even read-only).
2. Run **read-only** queries first: table sizes/growth, slow queries/missing indexes, pool usage, write volume (payments/attempts/sign-ups), and failed-status/funnel counts.
3. **No production writes** without explicit approval for a specific migration or fix.
4. Capture top 3–5 findings in `docs/DB_STATS.md` (or `.scratch/` tickets) before planning code changes.
