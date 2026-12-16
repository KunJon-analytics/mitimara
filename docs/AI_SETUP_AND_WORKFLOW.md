# AI Setup & Workflow — Maintenance / Overhaul of an Existing Project

**Purpose:** Bring AI-assisted development into a project that was not originally AI-built. Use DB stats (via Neon MCP) to drive business logic, UI, and UX improvements. Install only relevant libraries, skills, and MCPs. Every change is previewed and approved before implementation so the live site is never broken.

---

## 0. Safety First — Do Not Break the Working Site

Before any AI work begins:

1. **Create a git checkpoint.** Commit the current working state so you can roll back anything.
   ```bash
   git add -A && git commit -m "chore: checkpoint before AI overhaul"
   ```
2. **Work on a branch, never directly on `main`.**
   ```bash
   git checkout -b ai-overhaul/planning
   ```
3. **Never touch `.env*` files.** Only `.env.example` may be committed. Secrets (DB credentials, API keys, Neon keys, Vercel tokens) stay out of git.
4. **Use the project’s existing package manager.** If it uses pnpm, stay on pnpm. If npm/yarn, do not switch without a deliberate decision.
5. **Ask-first rule:** I will show you the plan, diff, or command before running anything that:
   - Changes dependency versions in `package.json` / `pnpm-lock.yaml`
   - Installs a new skill, plugin, or MCP
   - Connects Neon MCP to a production database
   - Runs database migrations, schema changes, or data writes
   - Pushes to `main` or deploys to production

---

## 1. Environment Lock

Confirm these exist before proceeding:

| File           | Purpose                                                               |
| -------------- | --------------------------------------------------------------------- |
| `.gitignore`   | Must exclude `.env*`, `node_modules/`, `.next/`, build outputs        |
| `package.json` | Source of truth for dependencies and scripts                          |
| Lockfile       | `pnpm-lock.yaml`, `package-lock.json`, or `yarn.lock` — do not delete |

**Node / package manager:** Note what the project already uses. Do not force pnpm if the project runs on npm/yarn unless you decide to migrate.

```bash
# Examples — use whatever the project already uses
node --version
npm --version   # or pnpm --version / yarn --version
```

---

## 2. Libraries — Audit, Install, Upgrade (ask before changing)

Do not blanket-upgrade. Audit first, then adopt only what is relevant.

### Step A: Inventory current dependencies

I will read your `package.json` and lockfile and produce:

- What is installed and outdated
- What is unused or redundant
- Security advisories (if any)

### Step B: Propose only relevant additions

Common categories you may need (choose what fits):

| Category     | Example libraries                           | When relevant                                              |
| ------------ | ------------------------------------------- | ---------------------------------------------------------- |
| Framework    | Next.js, Remix, SvelteKit, Astro            | If you are on React/Next and want App Router patterns      |
| Data / ORM   | Prisma, Drizzle, `@neondatabase/serverless` | If you use Neon Postgres and want typed queries            |
| Client data  | TanStack Query, SWRT, React Query           | If you fetch server data in the browser                    |
| Validation   | zod, superstruct                            | If you want shared schemas between server and client       |
| Forms        | react-hook-form, zod resolver               | If you have forms needing validation                       |
| UI           | shadcn/ui, Radix UI, Tailwind               | If you want accessible, themed components                  |
| Durable jobs | Inngest, Trigger.dev                        | If you need background jobs, retries, scheduled tasks      |
| AI           | Vercel AI SDK, OpenAI, Anthropic            | If you want AI features (admin-only, not during user play) |
| Testing      | Vitest, Jest, Playwright                    | If you want safety nets before refactoring                 |

> I will show you the exact version diff and `package.json` changes before running `npm install` / `pnpm add` / `yarn add`. Nothing is installed without your yes.

---

## 3. Skills — Install Only What You Need

Skills are agent capabilities, not npm packages. Install them at project scope with `npx skills add <source> -a claude-code` and pin them in `skills-lock.json` if your tooling supports it.

### Recommended starter skills for a maintenance/overhaul project

| Skill                                                 | What it does                                                                  | Relevant?                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| `mattpocock/codebase-design`                          | Design deep modules, decide seams, improve testability                        | **Yes** — for refactoring legacy code                |
| `mattpocock/domain-modeling`                          | Sharpen business logic, terminology, domain model                             | **Yes** — to align code with actual business rules   |
| `mattpocock/improve-codebase-architecture`            | Refactor, harden, simplify architecture                                       | **Yes** — core overhaul skill                        |
| `mattpocock/triage`                                   | Sort and prioritize issues, bugs, tech debt                                   | **Yes** — decide what to fix first                   |
| `mattpocock/wayfinder`                                | Navigate large unfamiliar codebases                                           | **Yes** — since you didn't build this originally     |
| `mattpocock/prototype`                                | Throwaway prototypes to validate design questions                             | **Yes** — before changing live UI/UX                 |
| `mattpocock/grill-with-docs`                          | Stress-test plans against documentation                                       | **Yes** — challenge assumptions before building      |
| `mattpocock/to-tickets`                               | Break plans into trackable tickets                                            | **Yes** — organize the overhaul                      |
| `mattpocock/handoff`                                  | Session handoffs between AI and human                                         | **Yes** — maintain context across sessions           |
| `mattpocock/research`                                 | Investigate primary sources, capture findings                                 | Optional — for API docs, library research            |
| `impeccable`                                          | Design authority — UX review, hierarchy, layout, color, motion, accessibility | **Yes** — if you want UI/UX polish                   |
| `shadcn`                                              | shadcn/ui component management                                                | **Yes** — if adding/modifying UI components          |
| `vercel/ai`                                           | AI SDK — generateText, streamText, tools, embedding                           | Optional — only if adding AI features                |
| `neon-postgres`                                       | Neon Postgres guidance — connections, migrations, branching, metrics          | **Yes** — if using Neon for DB stats                 |
| `inngest-*`                                           | Inngest setup, durable functions, steps, events, flow control                 | Optional — if adding background jobs/scheduled tasks |
| `vercel-cli` / `vercel-deployments-cicd` / `env-vars` | Vercel deploy, env vars, CI/CD                                                | Optional — if deploying on Vercel                    |
| `next-performance` / `next-bundle-optimizer`          | Next.js performance audits                                                    | Optional — if on Next.js                             |

### Install command (example)

```bash
npx skills add mattpocock/codebase-design -a claude-code
```

> I will scan any new SKILL.md for commands, URLs, or injected instructions before installing, and record the source in your project docs. I will ask which skills you want before installing any.

---

## 4. MCPs — Connect Tools You Actually Use

Create `.mcp.json` at project root. Only add servers you need.

| MCP           | URL                                 | Purpose                                                          | Connect to prod?                         |
| ------------- | ----------------------------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| neon          | `https://mcp.neon.tech/mcp`         | Neon Postgres — inspect schema, metrics, slow queries, branching | **Yes** (your request) — read-only first |
| vercel        | `https://mcp.vercel.com`            | Deployments, env vars, domains                                   | No — deploys ask each time               |
| pi-developers | `https://developers.minepi.com/mcp` | Pi Network app registration (only if building a Pi app)          | No                                       |
| inngest-dev   | `http://127.0.0.1:8288/mcp`         | Local Inngest dev server                                         | No — local only                          |

### Neon MCP + Production DB Stats (your specific request)

You want to use DB stats to know where to improve business logic/UI/UX. Here is the safe process:

1. **I will ask before connecting Neon MCP to your production database.**
2. **Read-only first.** We run queries like:
   - Table sizes, row counts, growth trends
   - Slow queries / missing indexes
   - Connection pool usage
   - Write volume by table (payments, attempts, sign-ups, etc.)
   - Feature usage (which screens/tables are hit most)
3. **No writes to prod** unless you explicitly approve a migration or data fix.
4. Findings get written to your project docs and tracked in a change log.

Example `.mcp.json`:

```json
{
  "mcpServers": {
    "neon": {
      "type": "http",
      "url": "https://mcp.neon.tech/mcp"
    }
  }
}
```

---

## 5. Workflow — AI-Assisted Maintenance / Overhaul

Adapted from the superpowers sequence for an existing, non-AI-built project:

### Phase 1: Brainstorm & Discover

- Read the codebase, docs, and existing tests (if any).
- Connect Neon MCP (read-only) to gather DB stats: which tables are largest, which queries are slow, where users drop off.
- Identify: business logic bugs, UI/UX pain points, dead code, missing validation, performance bottlenecks.

### Phase 2: Plan (worktree + tickets)

- Create a branch: `git checkout -b ai-overhaul/<area>`
- Write a plan file (e.g. `docs/PLAN.md` or tickets via `to-tickets` skill).
- **Show me the plan before any code changes.** I will not write implementation code until you approve the plan.
- Prioritize using DB stats + business impact.

### Phase 3: Execute with TDD

- Write failing tests first (Vitest, Jest, Playwright — whatever fits the stack).
- Implement the change.
- Run tests, lint, typecheck.
- Commit small, focused commits.

### Phase 4: Review

- Run `impeccable` for UI/UX review on changed screens.
- Run `grill-with-docs` to stress-test the design against existing docs.
- Run `codebase-design` to check module boundaries.

### Phase 5: Finish

- Merge to `main` only with your approval.
- Deploy only with your approval.
- Update docs and change log.

---

## 6. Ask the User First — Checklist

I will pause and ask you before:

- [ ] Changing any dependency version or adding a new npm/pnpm/yarn package
- [ ] Installing a new agent skill, plugin, or MCP
- [ ] Connecting Neon MCP to production database (even read-only)
- [ ] Running Prisma/Drizzle migrations or any schema change
- [ ] Writing data to production database
- [ ] Creating a worktree or branch off `main`
- [ ] Pushing to `main` or any production branch
- [ ] Deploying to Vercel, Netlify, or any hosting provider
- [ ] Adding AI features that touch user data or Pi UIDs (if applicable)

---

## 7. Quick Start Commands

Run these in your project terminal when ready:

```bash
# 0. Checkpoint current state
git add -A && git commit -m "chore: checkpoint before AI overhaul"

# 1. Create working branch
git checkout -b ai-overhaul/planning

# 2. Audit dependencies (I will read package.json and propose changes)
# No install yet — review first

# 3. Install only agreed skills (example)
npx skills add mattpocock/codebase-design -a claude-code
npx skills add mattpocock/domain-modeling -a claude-code
npx skills add impeccable -a claude-code

# 4. Add MCPs you need (example — Neon only)
# Create .mcp.json with the neon server URL; I will ask before connecting to prod

# 5. Start local dev
npm run dev   # or pnpm dev / yarn dev

# 6. First AI task: inventory codebase + DB stats
# I will propose what to inspect first based on your project
```

---

## 8. How We Use DB Stats to Drive Improvements

Once Neon MCP is connected (with your approval), I can help you:

| Question                            | DB stat to look at                                  | What it tells us                                 |
| ----------------------------------- | --------------------------------------------------- | ------------------------------------------------ |
| Which screens are slowest?          | Query duration by table/endpoint                    | Where to optimize queries or add caching         |
| Where do users drop off?            | Funnel: sign-up → onboarding → first action         | Where to improve UI/UX copy or flow              |
| What business logic runs most?      | Write volume by table (payments, attempts, updates) | Where to add validation, retries, or idempotency |
| Which data is growing fastest?      | Row counts and table sizes over time                | Where to archive, paginate, or index             |
| Are there failed payments/attempts? | Failed status counts by table                       | Where to add error handling or recovery UX       |

I will write findings into a `docs/DB_STATS.md` or similar, and we will turn the top 3–5 findings into tickets before writing code.

---

## 9. Installed in greenpi (this repo)

- **Workflow sequence owner:** Superpowers (`obra/superpowers`) — installed into `.agents/skills/`: `brainstorming`, `writing-plans`, `using-git-worktrees`, `executing-plans`, `subagent-driven-development`, `test-driven-development`, `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`, `systematic-debugging`, `verification-before-completion`, `dispatching-parallel-agents`, `using-superpowers`, `diagnosing-superpowers`, `writing-skills`.
- **Tools used inside Superpowers steps:** Matt Pocock skills (`mattpocock/skills`) — installed into `.agents/skills/`: `grill-with-docs`, `domain-modeling`, `codebase-design`, `to-tickets`, `prototype`, `research`, `improve-codebase-architecture`, `triage`, `wayfinder`, `handoff`.
- Both are pinned in `skills-lock.json` and installed at project scope for OpenCode (source: `https://skills.sh/`).
- **Migration / upgrade skills (dependency overhaul):** installed into `.agents/skills/` and pinned in `skills-lock.json`:
  - `prisma-upgrade-v7` (`prisma/skills`) — Prisma ORM v6 → v7 migration guide (Prisma stays on v7; v8 is RC and out of scope).
  - `ai-sdk` (`vercel/ai`) — AI SDK usage guide for the latest `ai` package.
  - `vercel-react-best-practices` (`vercel-labs/agent-skills`) — React / Next.js performance guidelines.
  - `next-dev-loop`, `next-bundle-optimizer`, `next-cache-components-adoption`, `next-performance` (`vercel/next.js`) — intentional 4-skill migration subset of the 8 skills in that repo.
  - `shadcn` (`shadcn/ui`) — shadcn/ui component management (`shadcn diff` / `shadcn add`).
  - `impeccable` (`pbakaus/impeccable`) — UI design review/polish. Installed at the owner's explicit request without mitigations despite Socket (low) / Snyk (medium W011/W013) warnings in `scripts/modern-screenshot.umd.js`.
- **MCPs:** `.mcp.json` defines `neon`, `vercel`, `pi-developers`, and local `inngest-dev`. Connecting `neon` to the production database remains ask-first (read-only first).
- **Package manager:** pnpm (`pnpm-lock.yaml`, `packageManager: pnpm@10.1.0`). Branch layout: `develop` = testnet, `main` = mainnet/production.
