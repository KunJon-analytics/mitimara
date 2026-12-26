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
- Use **`subagent-driven-development`** for medium/high-risk multi-task plans that benefit from fresh per-task implementers and per-task reviewers (OpenCode Go `deepseek-v4.1-flash#high` implementers + `hy4-flash#high` routine/scoped reviewers or `glm-5.3#high` heavy per-task reviewers).
- Use **Single-Worker OpenCode Go execution** for small 1–3 task plans or low-risk refactors: when the orchestrator thread runs on Antigravity, delegate ONE `opencode-go/deepseek-v4.1-flash` (`high`; use `opencode-go/hy4-flash#high` for purely mechanical edits — never `deepseek-v4.1-flash#low`) worker to execute all tasks sequentially with TDD + atomic commits, followed by ONE cross-family final reviewer (`opencode-go/subq-savant-1.5#high` for standard/medium risk; `opencode-go/glm-5.3#high` (**code-only**) or Antigravity `gemini-4-neon#medium`/`high` / `claude-sonnet-5-5#medium`/`high` for high complexity; vision-capable cross-family reviewer on Antigravity for UI/visual/screenshot reviews; Antigravity `claude-opus-5-5#medium`/`high` or `gemini-4-neon#high` for high-stakes Pi money/UID/auth/security/Prisma-write merges, with `glm-5.3#high` code-only fallback only if Antigravity is unavailable).
- **Fresh thread per major candidate:** Start each new architecture candidate in a fresh thread (on `gemini-helium` or OpenCode Go for routine work) to avoid re-sending 100+ turn context on `neon`.

### Dispatching Subagents
- **Native Antigravity (`invoke_subagent`)**: Use for default Antigravity children (`self` or read-only `research`) when no custom `thought_level`, cross-provider model, or worktree isolation is needed.
- **T3 cross-provider (`delegate_task`)**: Use whenever dispatching:
  - OpenCode Go models (`providerInstanceId: "opencode"`, e.g. `opencode-go/deepseek-v4.1-flash`, `opencode-go/hy4-flash`, `opencode-go/hy4`, `opencode-go/glm-5.3`, `opencode-go/subq-savant-1.5`; never `glm-5.4`)
  - Custom `thought_level` or `variant` options (per this routing table)
  - Opt-in parallel write isolation (`isolation: "worktree"`)
- **Cross-family final review**: Never let the same model family that implemented a branch perform its final merge review. Pass the review diff file, spec path, plan path, Review Focus items, and any ledger `Ruling:` lines. For UI, visual design, image, or screenshot reviews, **never use `opencode-go/glm-5.3` or any text-only model** — always assign a vision-capable cross-family reviewer so screenshots are inspected directly.

### Standalone OpenCode V2 Setup
- `opencode.jsonc` sets the default model to `opencode-go/deepseek-v4.1-flash`, loads `AGENTS.md`, preserves MCP servers (`vercel`, `neon`, `inngest-dev`, `pi-developers`), and pins built-in `build`, `plan` (retaining read-only plan hooks), and `explore` (retaining read-only permissions) to OpenCode Go.
- Custom subagents under `.opencode/agents/` use V2 `permissions:` arrays:
  - `reviewer.md` (`opencode-go/hy4-flash#high`) — denies `edit`, `shell`, `subagent`
  - `explorer.md` (`opencode-go/hy4-flash#high`) — denies `edit`, `shell`, `subagent`; mandates exact `file:line` citations
  - `frontend.md` (`opencode-go/deepseek-v4.1-flash#high`) — Next.js 16, Tailwind 4, shadcn/ui, Framer Motion + `impeccable`
- Validate changes anytime with `opencode debug config` and `opencode debug agents`.

### Verified Role → Provider / Model Routing

| Role | Primary | Fallback / Escalation | Key Routing Rule |
| --- | --- | --- | --- |
| **Orchestrator / Planner** | `antigravity`: `gemini-helium` (`thought_level: "medium"`) or `opencode`: `opencode-go/hy4` (`variant: "high"`) / `opencode-go/deepseek-v4.1-flash` (`variant: "high"`) | `antigravity`: `gemini-4-neon` (`thought_level: "medium"` → `"high"`, avoid `"xhigh"`) | Use `gemini-4-neon` only for complex or high-risk architecture; start routine candidates on Helium or Go. |
| **Standard Implementer** (multi-file, API/DB, TDD) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`variant: "high"`) | `opencode-go/deepseek-v4.1-flash` (`max`) for subtle logic; `antigravity`: `gemini-helium` (`medium`) only if Go is stuck | Default `#high`, escalate to `#max` only when needed; avoid `#low` (`1214` `<bos>` routing glitches). |
| **Mechanical / Small Implementer** (imports, schemas, docs, 1–2 file fixes) | `opencode`: `opencode-go/hy4-flash` (`variant: "high"`, or `"none"` for trivial prose/formatting) | `opencode`: `opencode-go/deepseek-v4.1-flash` (`high`), `opencode-go/glm-5.3-flash` (`low`), `opencode-go/mimo-v2.6-flash` | Offloads small/mechanical edits off DeepSeek (`hy4-flash` is ~2–4× cheaper on Go quota and avoids DeepSeek `#low` glitches & weekday peak multiplier). |
| **Explorer / Researcher** (read-only) | `opencode`: `opencode-go/hy4-flash` (`high`) or `opencode-go/deepseek-v4.1-flash` (`high`) | `opencode`: `opencode-go/subq-savant-1.5` (`high`) when >1M whole-repo context is needed (4.19M ctx); `antigravity`: `gemini-helium` (`low`/`medium`) if Go is unavailable | Require exact `file:line` citations in every prompt; avoid `deepseek-v4.1-flash#low`. |
| **Design-It-Twice** (3 families) | **All OpenCode Go (0-day ZDR):** `opencode-go/deepseek-v4.1-flash` (`high`) + `opencode-go/hy4` (`high`) + `opencode-go/glm-5.3` (`high`) | `antigravity`: `gemini-helium` (`medium`) only if Go is unavailable; **never `glm-5.4` or Opus** | Gate by genuine interface ambiguity (skip or run 2-way on straightforward splits). |
| **Per-Task Reviewer & Scoped Re-Review** | Routine/scoped: `opencode-go/hy4-flash` (`high`, or `none` for tiny doc/typo diffs); Heavy per-task: `opencode-go/glm-5.3` (`high`, code-only) (alternate: `opencode-go/hy4` `high`) | `opencode-go/glm-5.3-flash` (`low`/`high`) or `opencode-go/gpt-6-luna` for tiny diffs | Always cross-family from implementer; never `glm-5.4`; never `glm-5.3` for UI/screenshot reviews. (`glm-5.3`'s $200/mo Go cap burns less Go quota per turn than `hy4`'s $60/mo cap.) |
| **Final Whole-Branch Review (Tiered)** | • Standard/medium risk: `opencode`: `opencode-go/subq-savant-1.5` (`high`, 4.19M ctx; non-secret diffs only)<br/>• High complexity (code-only): `opencode-go/glm-5.3` (`high`) or `antigravity`: `gemini-4-neon` (`medium`/`high`) / `claude-sonnet-5-5` (`medium`/`high`)<br/>• High-stakes Pi money / UID / auth / security / Prisma writes (`lib/payments/`, Pi SDK/settlement, auth/session/Pi UIDs, Inngest idempotency, Prisma schema/migrations, access control): `antigravity`: `claude-opus-5-5` (`medium`/`high`) or `gemini-4-neon` (`high`) | `opencode-go/glm-5.3` (`high`, **code-only**) **ONLY when Antigravity is unavailable** on high-stakes merges (or if `subq-savant-1.5` beta degrades on standard merges) | Never same family as implementer; never `glm-5.4`; never route secrets/credentials or high-stakes money/security audits to `subq-savant-1.5` (30-day retention, beta); never `glm-5.3` when images/UI screenshots are under review. |
| **UI / Visual / Screenshot Review** | Cross-family vision-capable model: `antigravity`: `claude-sonnet-5-5` (`medium`/`high`) when Gemini implemented, or `antigravity`: `gemini-helium` (`medium`) / `gemini-4-neon` (`medium`) when OpenCode Go / DeepSeek / Claude implemented | `opencode`: `opencode-go/glm-5.3-flash` (`high`, natively multimodal) when Antigravity vision quota (Claude/Gemini) is unavailable; `antigravity`: `claude-opus-5-5` (`medium`) or `gemini-4-neon` (`high`) | **Never text-only `opencode-go/glm-5.3` or any text-only model.** Use `glm-5.3-flash` (not flagship `glm-5.3`) for GLM vision reviews. Reviewer must directly open and inspect rendered screenshots/reference images. |
| **Frontend / UI & Styling** | `opencode`: `opencode-go/deepseek-v4.1-flash` (`high`) or `antigravity`: `gemini-helium` (`medium`) | `antigravity`: `gemini-4-neon` (`medium`/`high`) only for ambitious layout/design | Always pair with an `impeccable` UI pass. |
| **Subtle Debugger** (races, caching, TS generics) | `opencode`: `opencode-go/glm-5.3` (`high`) or `opencode-go/deepseek-v4.1-flash` (`max`) (escalation: `opencode-go/kimi-k3.1-pro` `high`) | `antigravity`: `gemini-helium` (`high`) → `claude-opus-5-5` (`medium`/`high`) only after Go fails | Escalate to Antigravity only after OpenCode Go hits a wall. |

*Option bounds:* `claude-sonnet-5-5` and `claude-opus-5-5` cap `thought_level` at `"high"`. `gemini-helium` and `gemini-4-neon` accept `thought_level`: `low`/`medium`/`high`/`xhigh`. `deepseek-v4.1-flash`, `glm-5.3`, `glm-5.3-flash`, `kimi-k3.1-pro`, and `subq-savant-1.5` accept `variant`: `low`/`high`/`max` (no `medium`; avoid `low` on `deepseek-v4.1-flash`; `glm-5.4` is blocked). `hy4-flash` (display: *Hy4.1 flash*) and `hy4` accept ONLY `none`/`high` (no `low`/`medium`). `gpt-6-luna`, `minimax-m4`: up to `max`. `qwen4-max`: up to `xhigh`. `mimo-v2.6-flash`/`mimo-v2.6-pro`: no variant.

*Quota strategy:* Default ALL implementation, exploration, planning, Design-It-Twice, per-task reviews, and standard/medium whole-branch reviews to OpenCode Go (`deepseek-v4.1-flash` `high` default / `max` complex worker — avoid `low` due to `<bos>` routing glitches and watch its 2× weekday peak multiplier `Mon–Fri 01:00–04:00` & `06:00–10:00 UTC`; `hy4-flash` `high` mechanical/explorer/routine-review; `hy4` `high` planner & Design-It-Twice; `glm-5.3` `high` heavy **code-only** per-task / fallback review & 3rd Design-It-Twice slot — its $200/mo Go cap burns less Go quota per turn than `hy4`'s $60/mo cap; `subq-savant-1.5` `high` standard/medium whole-branch review). Never use `glm-5.4` (too expensive on Go). Avoid `max`/`xhigh` on routine work unless debugging a subtle issue. Use **Single-Worker OpenCode Go execution** for 1–3 task plans instead of running inline inside an Antigravity thread. Reserve **Antigravity** (`gemini-4-neon` `medium`/`high`, `gemini-helium` `medium`, `claude-sonnet-5-5` `medium`/`high`, or `claude-opus-5-5` `medium`/`high`) strictly for high-complexity architecture, vision-capable cross-family UI/visual/screenshot finish reviews, and high-stakes Pi money/UID/auth/security/Prisma-write merges (never Design-It-Twice; `glm-5.3` `high` code-only fallback only if Antigravity is unavailable — never for UI/screenshot reviews).

*Privacy blocklist:* Never route proprietary MitiMara code to `opencode/*-free`, `opencode-go/*-free`, or `opencode-go/*-contributor*` (e.g., `opencode-go/beam-contributor`, `opencode-go/iceman-contributor-free`). OpenCode Free models are allowed only for OSS/public, non-sensitive code. `hy4-flash`, `hy4`, `glm-5.3`, and `deepseek-v4.1-flash` are 0-day ZDR (DeepSeek ZDR renews monthly and requires `Global` region); `subq-savant-1.5` does not train on data (`training: false`) but retains requests for 30 days (`zdr: false`), so restrict it to non-secret source diffs.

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
| Product positioning / ICP / messaging | `product-marketing` (global) | `.agents/product-marketing.md` (create/read first before other marketing skills) |
| Public site IA / page architecture | `site-architecture` (global) | `brainstorming`, `impeccable` (`DESIGN.md` owns visual execution) |
| Landing/funnel CRO & copy | `cro`, `copywriting`, `copy-editing` (global) | `marketing-psychology`, `impeccable` (must obey `DESIGN.md` don'ts) |
| SEO / JSON-LD / AI search | `seo-audit`, `schema`, `ai-seo` (global) | `content-strategy` (JSON-LD only — never Prisma schema) |
| Onboarding / referrals / launch / community | `onboarding`, `signup`, `referrals`, `launch`, `community-marketing` (global) | `product-marketing`, `brainstorming` (growth strategy only — not backend refactors) |

- **Skill-confusion guardrails:** Engineering/process tasks stay on Superpowers & Matt Pocock skills; visual design/layout/UI implementation stays on `impeccable` + [DESIGN.md](../DESIGN.md); global `marketingskills` own positioning, public IA, copy, CRO, SEO/JSON-LD, and growth strategy (reading `.agents/product-marketing.md` first). **Explicit non-triggers:** never invoke `schema` (JSON-LD) for Prisma/DB schema work, `referrals` for backend referral code refactors, or `site-architecture` for internal TypeScript module architecture. Never let marketing skills override `DESIGN.md` constraints or install partner tools/credentials without user approval.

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
- **Global marketing skills (`coreyhaines31/marketingskills`):** Curated 15-skill web/product/growth core activated in `~/.agents/skills/` (auto-discovered by OpenCode and wired into Antigravity via `~/.gemini/config/skills.json`; do not duplicate into `~/.claude/skills/`). Full 53-skill archive lives on demand at `~/.agents/marketingskills/skills/` — enable extras per project via `.agents/skills.json` `include_only` when needed. Global anti-confusion boundaries live in `~/.gemini/config/rules/marketing-skills-boundaries.md` and `~/.claude/CLAUDE.md`.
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
