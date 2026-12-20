# Hybrid AI Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure the approved hybrid Antigravity + OpenCode Go AI workflow, least-privilege OpenCode V2 agents, `grilling` skill, local `.scratch/` ignore rules, and Vitest TDD baseline on a branch off `develop`.

**Architecture:** `AGENTS.md` (with a thin `CLAUDE.md` pointer) acts as the single source of routing rules and guardrails for both Antigravity and OpenCode. OpenCode's built-in `build`, `plan`, and `explore` overrides remain in `opencode.jsonc` to preserve v2.6.6's built-in hooks, while 3 custom V2 subagents (`reviewer`, `explorer`, `frontend`) live in `.opencode/agents/`. A minimal Vitest config aliases `@/*` to repo root and smoke-tests pure helpers in `lib/utils.ts` without loading `env.mjs`.

**Tech Stack:** Next.js `16.5.2`, React `19.3.1`, TypeScript `6.0.3`, Prisma `7.10.1`, ESLint `10.17.0`, Node `v26.13.1`, `pnpm 10.1.0`, `opencode v2.6.6`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-hybrid-ai-workflow-design.md`

## Global Constraints

- Stay on `pnpm` (`pnpm-lock.yaml`, `packageManager: pnpm@10.1.0`). Do not switch package managers.
- Stack floors: Next.js `16.5.2`, React `19.3.1`, TypeScript `6.0.3`, Prisma `7.10.1`, ESLint `10.17.0`, Node `v26.13.1`, `opencode v2.6.6` (V2 `permissions:` arrays).
- `develop` = testnet, `main` = mainnet/production. **Default to normal git branches off `develop`** (`git checkout -b <type>/<name>`); never commit directly to `main`. Skip `using-git-worktrees` unless running parallel write-capable agents or explicitly requested. No `.worktrees/` directory or ignore entry.
- Privacy blocklist: never assign or route proprietary MitiMara code to `opencode/*-free` or `opencode-go/beam-contributor`.
- Never read, modify, or commit `.env*` files (only `.env.example` may be committed).
- Ask-first gates (must have explicit user approval before running): dependency changes (`vitest`), installing skills (`grilling`), MCP server changes, Neon MCP prod connection (even read-only), Prisma migrations/writes, branches off `main`, pushes to `main`, deploys, AI features touching user data/Pi UIDs.
- Windows PowerShell 5.1 is the shell; use `C:\Program Files\Git\bin\bash.exe` for Superpowers bash helper scripts (avoid WSL `C:\windows\system32\bash.exe`).
- Keep `AGENTS.md` concise (≤140 lines); do not duplicate skill bodies into agent prompts.
- Cross-family final review: never let the model family that implemented this branch perform its final merge review.

## Review Focus

1. OpenCode v2.6.6 config/frontmatter drift or rejected model/permission fields (especially `provider/model#variant` syntax or V2 `permissions` keys) → pinned by Task 3 `opencode debug agents` and `opencode debug config` checks.
2. Vitest `@/*` alias resolution failure or accidental `env.mjs` validation crash during test import → pinned by Task 5 pure-helper smoke test on `@/lib/utils` (`calculateDistance`, `truncateText`) run without loading `.env`.
3. Scratch or SDD ledger files under `.scratch/` or `.superpowers/` breaking ESLint or `tsc --noEmit` → pinned by Task 2 ignore updates and `tsc`/`lint` verification.
4. Missing or unsafe `grilling` skill leaving `grill-with-docs`, `improve-codebase-architecture`, `triage`, and `wayfinder` broken → pinned by Task 4 manual security inspection of `.agents/skills/grilling/SKILL.md` and `skills-lock.json` verification.
5. Accidental commits directly on `develop`/`main` or leftover `*-free`/`beam-contributor` model assignments → pinned by Task 1 branch check and Task 6 `Select-String` audit plus cross-family final review.

---

### Task 1: Create `chore/ai-workflow-setup` branch off `develop` and commit spec & plan

**Files:**
- Commit: `docs/superpowers/specs/2026-12-20-hybrid-ai-workflow-design.md`
- Commit: `docs/superpowers/plans/2026-12-20-hybrid-ai-workflow.md`

**Interfaces:**
- Consumes: Clean working tree on `develop` with the two untracked `docs/superpowers/` files.
- Produces: Active branch `chore/ai-workflow-setup` containing the baseline spec and plan commit.

- [ ] **Step 1: Verify clean starting state on `develop` and create feature branch**

Run in PowerShell:
```powershell
git branch --show-current
git checkout -b chore/ai-workflow-setup
git branch --show-current
```
Expected: started on `develop`, created and switched to `chore/ai-workflow-setup`.

- [ ] **Step 2: Stage and commit only the spec and plan documents**

Run in PowerShell:
```powershell
git add -- "docs/superpowers/specs/2026-12-20-hybrid-ai-workflow-design.md" "docs/superpowers/plans/2026-12-20-hybrid-ai-workflow.md"
git commit -m "docs: add hybrid AI workflow design spec and plan"
```
Expected: commit succeeds on `chore/ai-workflow-setup`; `git status --short` is empty.

---

### Task 2: Update ignore rules (`.gitignore`, `eslint.config.mjs`, `tsconfig.json`)

**Files:**
- Modify: `.gitignore`
- Modify: `eslint.config.mjs`
- Modify: `tsconfig.json`

**Interfaces:**
- Consumes: Branch `chore/ai-workflow-setup`.
- Produces: `.superpowers/` and `.scratch/` ignored by git, ESLint, and TypeScript (no `.worktrees/`).

- [ ] **Step 1: Add `.superpowers/` and `.scratch/` to `.gitignore`**

Append a `# local AI workflow scratch` section containing `.superpowers/` and `.scratch/` (do not add `.worktrees/`).

- [ ] **Step 2: Add `.superpowers/**` and `.scratch/**` to `eslint.config.mjs`**

Extend the `globalIgnores([...])` array alongside `.agents/**` and `generated/**` with `".superpowers/**"` and `".scratch/**"`.

- [ ] **Step 3: Add `.superpowers` and `.scratch` to `tsconfig.json`**

Update `"exclude"` from `["node_modules"]` to `["node_modules", ".superpowers", ".scratch"]`.

- [ ] **Step 4: Verify TypeScript and ESLint ignore rules pass**

Run in PowerShell:
```powershell
pnpm exec tsc --noEmit
pnpm lint
```
Expected: both exit with code `0` and zero errors.

- [ ] **Step 5: Commit ignore updates**

Run in PowerShell:
```powershell
git add -- ".gitignore" "eslint.config.mjs" "tsconfig.json"
git commit -m "chore: ignore .superpowers and .scratch in git, eslint, and tsc"
```
Expected: clean commit on `chore/ai-workflow-setup`.

---

### Task 3: Configure OpenCode Go (`opencode.jsonc` & `.opencode/agents/{reviewer,explorer,frontend}.md`)

**Files:**
- Modify: `opencode.jsonc`
- Create: `.opencode/agents/reviewer.md`
- Create: `.opencode/agents/explorer.md`
- Create: `.opencode/agents/frontend.md`

**Interfaces:**
- Consumes: Verified OpenCode Go model IDs (`opencode-go/deepseek-v4.1-flash`, `opencode-go/kimi-k3.1-pro`, `opencode-go/glm-5.4`) and OpenCode `v2.6.6` V2 `permissions:` schema.
- Produces: Valid OpenCode config with zero `*-free` / `beam-contributor` defaults, built-in `plan`/`explore` hooks preserved, and 3 least-privilege custom subagents.

- [ ] **Step 1: Update `opencode.jsonc`**

Make these exact changes while preserving `$schema` and all 4 `mcp.servers` (`vercel`, `neon`, `inngest-dev`, `pi-developers`):
- `"model"`: `"opencode-go/deepseek-v4.1-flash"`
- `"instructions"`: `["AGENTS.md", "~/.claude/CLAUDE.md"]`
- `"agents"`:
  - `"build"`: `{ "model": "opencode-go/deepseek-v4.1-flash#max" }`
  - `"plan"`: `{ "model": "opencode-go/kimi-k3.1-pro#high" }` (keeps OpenCode's built-in `plan` `instructions.selected`/`unselected` hooks and read-only rules)
  - `"explore"`: `{ "model": "opencode-go/deepseek-v4.1-flash#high" }` (keeps OpenCode's built-in read-only rules)
  - Remove the inline `"frontend"` block (moved to `.opencode/agents/frontend.md`).

- [ ] **Step 2: Create `.opencode/agents/reviewer.md`, `.opencode/agents/explorer.md`, and `.opencode/agents/frontend.md`**

Use V2 YAML frontmatter with explicit `name`, `description`, `mode: subagent`, `model`, and `permissions` array (do not duplicate full skill bodies into the prompt):
- `reviewer.md`: `model: opencode-go/glm-5.4#high`; `permissions` denying `edit` (`*`), `shell` (`*`), and `subagent` (`*`). System prompt: review diff for spec compliance, correctness, regressions, and security; report findings in severity order with `file:line` citations; never edit files.
- `explorer.md`: `model: opencode-go/deepseek-v4.1-flash#high`; `permissions` denying `edit` (`*`), `shell` (`*`), and `subagent` (`*`). System prompt: read-only codebase search and analysis; return exact `file:line` citations for every claim; never fabricate symbols or edit files.
- `frontend.md`: `model: opencode-go/deepseek-v4.1-flash#max`; no write-deny (inherits project defaults, including `.env` ask rules). System prompt: implement and polish Next.js 16, Tailwind CSS 4, shadcn/ui, and Framer Motion components; load `impeccable`, `shadcn`, and `vercel-react-best-practices` skills as relevant.

- [ ] **Step 3: Validate OpenCode v2.6.6 config and agent resolution**

Run in PowerShell:
```powershell
opencode debug config
opencode debug agents
```
Expected: exit code `0`, no schema or frontmatter errors; inspect output to confirm:
- `build`, `plan`, `explore`, `reviewer`, `explorer`, and `frontend` all resolve under `providerID: "opencode-go"` (note whether `#max`/`#high` parses into variant/settings; if OpenCode v2.6.6 rejects `#variant` syntax, strip `#variant` or switch to the v2.6.6 object form before re-verifying).
- `reviewer` and `explorer` have `effect: "deny"` for `edit`, `shell`, and `subagent`.
- `plan` still retains OpenCode's built-in `instructions.selected` / `instructions.unselected` hooks.
- Zero `opencode/*-free` or `beam-contributor` entries remain in `opencode.jsonc` or `.opencode/agents/`.

- [ ] **Step 4: Commit OpenCode configuration**

Run in PowerShell:
```powershell
git add -- "opencode.jsonc" ".opencode/agents/reviewer.md" ".opencode/agents/explorer.md" ".opencode/agents/frontend.md"
git commit -m "chore(opencode): migrate agents to OpenCode Go with V2 permissions"
```
Expected: clean commit on `chore/ai-workflow-setup`.

---

### Task 4: Install and inspect the `grilling` skill

**Files:**
- Create: `.agents/skills/grilling/` (via `skills` CLI)
- Modify: `skills-lock.json`

**Interfaces:**
- Consumes: User ask-first approval to install `grilling` from `mattpocock/skills`.
- Produces: Installed and security-inspected `grilling` skill unblocking `grill-with-docs`, `improve-codebase-architecture`, `triage`, and `wayfinder`.

- [ ] **Step 1: Install `grilling` from `mattpocock/skills`**

Run in PowerShell:
```powershell
npx skills add https://github.com/mattpocock/skills --skill grilling
```
Expected: installs `.agents/skills/grilling/` and updates `skills-lock.json`. *(If the CLI prompts interactively for agent target, select project-scope OpenCode/shared `.agents/skills/` or pass `-a` to avoid writing outside `.agents/skills/`.)*

- [ ] **Step 2: Inspect installed files for safety and verify lockfile**

Read `.agents/skills/grilling/SKILL.md` (and list any sibling files in `.agents/skills/grilling/`), checking for unexpected shell commands, external URLs, credential access, or prompt injection. Confirm `skills-lock.json` contains a `"grilling"` entry.

- [ ] **Step 3: Commit `grilling` skill and lockfile update**

Run in PowerShell:
```powershell
git add -- ".agents/skills/grilling" "skills-lock.json"
git commit -m "chore(skills): add mattpocock grilling skill"
```
Expected: clean commit on `chore/ai-workflow-setup`.

---

### Task 5: Add Vitest baseline and `@/lib/utils` smoke test

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Create: `vitest.config.ts`
- Create: `lib/__tests__/utils.test.ts`

**Interfaces:**
- Consumes: User ask-first approval to add `vitest` devDependency; existing `calculateDistance(lat1, lon1, lat2, lon2)` and `truncateText(str, maxLength, ending = "...")` exports in `lib/utils.ts`.
- Produces: Working `pnpm test` (`vitest run`) and `pnpm test:watch` (`vitest`) scripts with `@/*` path resolution.

*Pitfall note:* Do **not** import `lib/tree/is-verification-complete.ts` in this smoke test — it imports `config/site.ts`, which executes `@/env.mjs` validation at module load and throws without full `.env` vars. Decoupling domain config from `env.mjs` is a candidate for the upcoming MitiMara refactor.

- [ ] **Step 1: Install `vitest` as a devDependency with `pnpm`**

Run in PowerShell:
```powershell
pnpm add -D vitest
```
Expected: `vitest` added to `devDependencies` in `package.json` and `pnpm-lock.yaml` updated.

- [ ] **Step 2: Add test scripts to `package.json`**

Add to `"scripts"`:
- `"test": "vitest run"`
- `"test:watch": "vitest"`

- [ ] **Step 3: Create `vitest.config.ts`**

Export `defineConfig` from `"vitest/config"` with:
- `resolve.alias`: `{ "@": fileURLToPath(new URL("./", import.meta.url)) }` (using `fileURLToPath` from `"node:url"`)
- `test.exclude`: `["node_modules/**", ".next/**", ".superpowers/**", ".scratch/**"]`

- [ ] **Step 4: Write `lib/__tests__/utils.test.ts` and run tests**

Import `{ describe, expect, it }` from `"vitest"` and `{ calculateDistance, truncateText }` from `"@/lib/utils"`. Assert:
- `calculateDistance(6.5244, 3.3792, 6.5244, 3.3792)` equals `0` (`toBe(0)`).
- `calculateDistance(0, 0, 0, 1)` is within `0.5` km of `111.19` (`Math.abs(d - 111.19) < 0.5`).
- `truncateText("MitiMara", 10)` returns `"MitiMara"` (unchanged when within limit).
- `truncateText("MitiMara tree", 10)` returns `"MitiMar..."` (exact length `10`, default ending `"..."`).
- `truncateText("MitiMara tree", 9, "!")` returns `"MitiMara!"` (exact length `9`, custom ending).

- [ ] **Step 5: Run Vitest, TypeScript, and ESLint**

Run in PowerShell:
```powershell
pnpm test
pnpm exec tsc --noEmit
pnpm lint
```
Expected: `pnpm test` passes 1 test file / 5 assertions with exit code `0` without loading `.env`; `tsc --noEmit` and `lint` exit with code `0`.

- [ ] **Step 6: Commit Vitest baseline**

Run in PowerShell:
```powershell
git add -- "package.json" "pnpm-lock.yaml" "vitest.config.ts" "lib/__tests__/utils.test.ts"
git commit -m "test: add vitest baseline and lib/utils smoke test"
```
Expected: clean commit on `chore/ai-workflow-setup`.

---

### Task 6: Author `AGENTS.md`, `CLAUDE.md`, update `docs/AI_SETUP_AND_WORKFLOW.md`, verify, and run cross-family final review

**Files:**
- Create: `AGENTS.md` (≤140 lines)
- Create: `CLAUDE.md` (~10 lines)
- Modify: `docs/AI_SETUP_AND_WORKFLOW.md`

**Interfaces:**
- Consumes: Design spec `docs/superpowers/specs/2026-12-20-hybrid-ai-workflow-design.md` and completed Tasks 1–5.
- Produces: Live canonical project instructions for both Antigravity and OpenCode, updated operational playbook, full verification pass, and cross-family final review verdict.

- [ ] **Step 1: Create `AGENTS.md` (≤140 lines)**

Include concise, scannable sections copied accurately from the spec (no skill-body duplication):
1. Project snapshot (`MitiMara` / `greenpi`, Next.js 16.5.2, React 19.3.1, Prisma 7.10.1, Tailwind 4, Inngest, AI SDK 7, `pnpm 10.1.0`).
2. Guardrails & branching (`develop` = testnet, `main` = mainnet; **default to normal git branches off `develop`, skip `using-git-worktrees` unless running parallel write-capable agents or explicitly requested**; never touch `.env*`; ask-first checklist; Windows Git Bash at `C:\Program Files\Git\bin\bash.exe` for Superpowers scripts).
3. Privacy blocklist (`opencode/*-free`, `opencode-go/beam-contributor` banned on proprietary code) and T3 dispatch rule (`invoke_subagent` for default Antigravity children vs `delegate_task` for OpenCode Go, custom `thought_level`/`variant`, or opt-in worktrees).
4. Verified 7-role Provider/Model/Option routing table (exact live IDs and options from spec Section 6) + cross-family final review rule + `file:line` citation mandate for Explorer/Researcher.
5. Task → Directing Skill → Supporting Skills table (spec Section 7), marking the 6 user-invoked skills, retiring `prisma-upgrade-v7`, noting `next-dev-loop` optional, and documenting `.scratch/<feature-slug>/issues/<NN>-<slug>.md`.
6. Mandatory closing verification gate (`pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, plus `pnpm build` when routes/config/rendering change).

- [ ] **Step 2: Create `CLAUDE.md` (~10 lines)**

Point Claude-compatible tools and skills directly to `AGENTS.md` and note that `AGENTS.md` is canonical (no duplicated tables).

- [ ] **Step 3: Update `docs/AI_SETUP_AND_WORKFLOW.md`**

Bring the operational playbook in sync with the live hybrid workflow:
- Reference `AGENTS.md` as canonical rules (avoid duplicating the full routing table where a pointer suffices).
- Document T3 `delegate_task` vs native `invoke_subagent` inside `subagent-driven-development`, normal-branch default, and Windows Git Bash path (`C:\Program Files\Git\bin\bash.exe`).
- Record installed `grilling` and Vitest baseline (noting the `config/site.ts` → `env.mjs` pitfall for future refactoring).
- Preserve the Neon MCP read-only DB-stats audit workflow and the ask-first checklist.

- [ ] **Step 4: Run full verification and privacy/line-count audits**

Run in PowerShell:
```powershell
(Get-Content AGENTS.md).Count
pnpm exec tsc --noEmit
pnpm lint
pnpm test
opencode debug agents | Out-Null; "debug agents exit: $LASTEXITCODE"
Select-String -Path "AGENTS.md","CLAUDE.md","opencode.jsonc",".opencode\agents\*.md" -Pattern "beam-contributor|-free"
```
Expected:
- `AGENTS.md` line count ≤ 140.
- `tsc --noEmit`, `lint`, `test`, and `opencode debug agents` all exit `0`.
- `Select-String` matches **only** privacy-blocklist prohibitions inside `AGENTS.md` (zero matches in `CLAUDE.md`, `opencode.jsonc`, or `.opencode/agents/*.md`).

- [ ] **Step 5: Commit workflow docs**

Run in PowerShell:
```powershell
git add -- "AGENTS.md" "CLAUDE.md" "docs/AI_SETUP_AND_WORKFLOW.md"
git commit -m "docs: add AGENTS.md, CLAUDE.md, and update AI workflow guide"
```
Expected: clean commit on `chore/ai-workflow-setup`.

- [ ] **Step 6: Cross-family final whole-branch review**

Generate a review diff file for `develop..HEAD` (e.g. under `.superpowers/reviews/workflow-setup.diff`) and dispatch a fresh cross-family reviewer via T3 `delegate_task` targeting `opencode` / `opencode-go/kimi-k3.1-pro` (`variant: "high"`, `role: "review"`) checking `develop..HEAD` against `docs/superpowers/specs/2026-12-20-hybrid-ai-workflow-design.md` and every Global Constraint / Review Focus item. Fix any Critical/Important findings and re-verify before handing off via `finishing-a-development-branch` (always ask before merging to `develop`/`main` or pushing).
