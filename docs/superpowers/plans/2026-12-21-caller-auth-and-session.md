# Pi Caller Auth & Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate Pi token verification, local **User** lookup, `isActive` enforcement, **Admin** checks, and **Session** management into one deep, env-free testable `lib/auth/` module and migrate all 21 server callers plus client hooks/components onto it.

**Architecture:** Compact hybrid design under `lib/auth/`: an env/Prisma/Next-free core (`core.ts`) behind three internal seams (`PiIdentityPort`, `UserStorePort`, `AuthEventPort`), thin inbound transport adapters (`http.ts` with `withCaller` / `createSessionHandlers`; `action.ts` with `"use server"`-safe `requireCaller`), pure adapter factories (`adapters.ts`), and a single lazy production composition root (`index.ts`).

**Tech Stack:** Next.js 16.5 App Router, TypeScript 6, Prisma 7, Zod 4, Inngest 4, TanStack Query 5, `next-cloudinary` 7, AI SDK 7, Vitest 5, `pnpm` only.

**Spec:** [docs/superpowers/specs/2026-12-21-caller-auth-and-session-design.md](../specs/2026-12-21-caller-auth-and-session-design.md) · [GLOSSARY.md](../../../GLOSSARY.md) · [ADR-0001](../../adr/0001-bearer-token-over-session-cookies.md)

## Global Constraints

- **No session cookies (ADR-0001):** HTTP routes accept ONLY `Authorization: Bearer <token>`; Server Actions accept `accessToken: string`. Never read cookies or `?token=` / `?accessToken=` / `?userid=` query parameters.
- **No new dependencies & no Prisma schema migrations:** Do not edit `package.json`, `pnpm-lock.yaml`, or `prisma/schema.prisma`.
- **No `.env*` access:** Never read or edit `.env*` files; only `.env.example` and `env.mjs` (optional `ADMIN_USERNAMES`) may be modified.
- **Zero-env core:** `lib/auth/core.ts`, `lib/auth/http.ts`, `lib/auth/action.ts`, `lib/auth/adapters.ts`, and `lib/auth/testing.ts` MUST have zero top-level imports of `@/env.mjs`, `@/config/site`, `@/lib/prisma`, or `@/inngest/client` (type-only imports allowed).
- **Next.js `"use server"` compatibility:** Every Server Action file keeps statically declared `export async function ...` exports (never export the result of a higher-order function call from a `"use server"` module).
- **Preserve `platformAPIClient` default export:** Keep `export default platformAPIClient` in `lib/pi/platform-api-client.ts` for existing payment routes; delete only `isValidAccessToken`.
- **Verification before claiming any task done:** Run fresh `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm test` (plus `pnpm build` on Task 5).
- **Branching:** Execute on a normal git branch off `develop` (e.g. `refactor/deepen-caller-auth`); never commit to `main`.

## Review Focus

1. **Spoofed identity on `POST /api/session`:** Sending `{ accessToken: attackerToken, user: { uid: "victim-uid", username: "gshawn" } }` must completely ignore `user` and authenticate/upsert strictly by the Pi `/me`-verified `uid` and `username` (pinned in Task 1 & Task 2 tests).
2. **Inactive User behavior across entry points:** `GET /api/session` returns `200 EMPTY_SESSION` (preventing React Query retry loops), `POST /api/session` returns `403` before any DB write or event, and protected HTTP routes / Server Actions return `403` / `{ success: false, error }` (pinned in Task 1 & Task 2 tests).
3. **Pi Platform outage vs invalid token & malformed headers:** Pi `5xx`/`429`/timeout/network failure returns `provider_unavailable` (`503`) so clients keep credentials; missing/empty/malformed `Authorization` headers (`Basic x`, `Bearer `, `Bearer a b`) and query-string `?token=` fail as `unauthenticated` without calling Pi `/me` (pinned in Task 1 & Task 2 tests).
4. **Multi-device concurrent login & first-login unique-`uid` race:** Concurrent `signIn` calls for a new `uid` handle Prisma `P2002` conflict by re-reading and updating without double-emitting `"auth/user.created"`, and an existing device's valid bearer token keeps working after a second device rotates `User.accessToken` (pinned in Task 1 & Task 2 tests).
5. **Client stale-closure, cache isolation, and atomic point debits:** `CldUploadWidget`'s `options.uploadSignature` reads `accessToken` via a `useRef` (never stale empty string after post-mount login), `logout()` clears all user-scoped React Query caches, and point-spending actions (`createTree`, `createBounty`, `recommendTree`) enforce conditional `where: { id: caller.id, points: { gte: cost } }` atomically (pinned in Tasks 4 & 5).

---

### Task 1: Core Caller Auth Module & In-Memory Test Stand-Ins

**Files:**
- Create: `lib/auth/core.ts`
- Create: `lib/auth/testing.ts`
- Test: `lib/auth/__tests__/caller-auth.test.ts`

**Interfaces:**
- Consumes: none (pure TypeScript; zero `@/env.mjs`, `@/config/site`, `@/lib/prisma`, `@/inngest/client`, or `next/*` imports).
- Produces (exported from `lib/auth/core.ts`):
  - `PiIdentity = Readonly<{ uid: string; username: string }>`
  - `PiIdentityResult = { readonly ok: true; readonly identity: PiIdentity } | { readonly ok: false; readonly reason: "invalid" | "unavailable" }`
  - `PiIdentityPort = { verify(accessToken: string): Promise<PiIdentityResult> }`
  - `StoredUser = Readonly<{ id: string; uid: string; username: string; isActive: boolean; points: number; policingPoints: number }>`
  - `UserStorePort`:
    - `findByUid(uid: string): Promise<StoredUser | null>`
    - `create(data: { uid: string; username: string; accessToken: string; referrer?: string; points: number }): Promise<{ status: "created"; user: StoredUser } | { status: "conflict" }>`
    - `updateOnSignIn(uid: string, data: { username: string; accessToken: string }): Promise<StoredUser>`
  - `AuthEventPort = { userCreated(payload: { userId: string }): Promise<void> }`
  - `Caller = Readonly<{ id: string; uid: string; username: string; points: number; policingPoints: number; isAdmin: boolean }>`
  - `AdminCaller = Caller & { readonly isAdmin: true }`
  - `Session = Readonly<{ id: string; username: string; isLoggedIn: boolean; isAdmin: boolean }>`
  - `EMPTY_SESSION: Session` (`{ id: "", username: "", isLoggedIn: false, isAdmin: false }`, frozen)
  - `AuthFailureCode = "unauthenticated" | "inactive" | "forbidden" | "provider_unavailable"`
  - `AuthFailure`:
    - `{ readonly ok: false; readonly failure: "unauthenticated"; readonly status: 401; readonly message: string }`
    - `| { readonly ok: false; readonly failure: "inactive"; readonly status: 403; readonly message: string }`
    - `| { readonly ok: false; readonly failure: "forbidden"; readonly status: 403; readonly message: string }`
    - `| { readonly ok: false; readonly failure: "provider_unavailable"; readonly status: 503; readonly message: string }`
  - `NonAdminAuthFailure = Exclude<AuthFailure, { readonly failure: "forbidden" }>`
  - `AuthenticateSuccess<C extends Caller = Caller> = { readonly ok: true; readonly caller: C; readonly session: Session & { readonly isLoggedIn: true } }`
  - `SignInSuccess = AuthenticateSuccess<Caller> & { readonly created: boolean }`
  - `CallerAuthDeps = { readonly piIdentity: PiIdentityPort; readonly userStore: UserStorePort; readonly events: AuthEventPort; readonly adminUsernames?: readonly string[]; readonly starterPoints: number; readonly onEventError?: (error: unknown, context: { event: "auth/user.created"; userId: string }) => void }`
  - `CallerAuth`:
    - `authenticate(accessToken: string | null | undefined, options: { readonly requireAdmin: true }): Promise<AuthenticateSuccess<AdminCaller> | AuthFailure>`
    - `authenticate(accessToken: string | null | undefined, options?: { readonly requireAdmin?: false }): Promise<AuthenticateSuccess<Caller> | NonAdminAuthFailure>`
    - `signIn(input: { readonly accessToken: string | null | undefined; readonly referral?: string | null | undefined }): Promise<SignInSuccess | NonAdminAuthFailure>`
  - `DEFAULT_ADMIN_USERNAMES = ["gshawn"] as const`
  - `parseAdminUsernames(raw?: string | null): readonly string[]`
  - `toSession(caller: Caller): Session & { readonly isLoggedIn: true }`
  - `createCallerAuth(deps: CallerAuthDeps): CallerAuth`
- Produces (exported from `lib/auth/testing.ts`):
  - `createFakePiIdentity(tokens: Record<string, PiIdentity>, opts?: { unavailableTokens?: string[]; allUnavailable?: boolean }): PiIdentityPort & { calls: string[] }`
  - `createInMemoryUserStore(initial?: StoredUser[]): UserStorePort & { deactivate(uid: string): void; setConflictOnNextCreate(uid: string): void; getAll(): StoredUser[] }`
  - `createRecordingAuthEvents(opts?: { failWith?: Error }): AuthEventPort & { createdUserIds: string[] }`

- [ ] **Step 1: Write failing unit tests in `lib/auth/__tests__/caller-auth.test.ts`**

Write Vitest tests asserting:
1. `parseAdminUsernames`: `undefined` / `""` / `" , "` returns `["gshawn"]`; `" Alice, BOB , "` returns `["alice", "bob"]`.
2. `authenticate` with `null` / `""` / `"  "` / `"tok with space"` returns `{ ok: false, failure: "unauthenticated", status: 401 }` and records `piIdentity.calls.length === 0`.
3. `authenticate` with invalid token returns `unauthenticated` (`401`); Pi outage token returns `provider_unavailable` (`503`).
4. `authenticate` with verified `uid` not in `userStore` returns `unauthenticated` (`401`).
5. Multi-device: `signIn("tok-1")` then `signIn("tok-2")` for the same `uid` rotates stored token without duplicating the **User** or re-emitting `"auth/user.created"`, and `authenticate("tok-1")` still succeeds with `{ caller: { uid, points: 10 }, session: { isLoggedIn: true } }`.
6. Inactive **User**: `authenticate` returns `{ ok: false, failure: "inactive", status: 403 }`; `signIn` returns `inactive` (`403`) BEFORE updating `username`/`accessToken` and emits zero new events.
7. **Admin** gate: non-admin with `{ requireAdmin: true }` returns `{ ok: false, failure: "forbidden", status: 403 }`; admin match (case-insensitive against verified `PiIdentity.username`) returns `caller.isAdmin === true` and `session.isAdmin === true`.
8. `signIn` referral sanitization: trims whitespace, drops empty referral, ignores self-referral matching verified username case-insensitively, creates with `starterPoints`, emits `"auth/user.created"` once after commit.
9. Concurrent first-login race: when `userStore.create` returns `{ status: "conflict" }` (simulating Prisma `P2002`), `signIn` re-reads by `uid`, checks `isActive` (returns `inactive` if false), calls `updateOnSignIn`, returns `created: false`, and does NOT emit `"auth/user.created"`.
10. Non-blocking event error: if `events.userCreated` throws, `onEventError` receives the error and `signIn` still returns `{ ok: true, created: true }`.

- [ ] **Step 2: Run tests to verify RED**

Run: `pnpm test lib/auth/__tests__/caller-auth.test.ts`
Expected: FAIL (cannot resolve `@/lib/auth/core` / `@/lib/auth/testing`).

- [ ] **Step 3: Implement `lib/auth/core.ts` and `lib/auth/testing.ts`**

Implement the exact exported types, `parseAdminUsernames`, `toSession`, `EMPTY_SESSION`, and `createCallerAuth` in `lib/auth/core.ts`, plus the in-memory test stand-ins in `lib/auth/testing.ts`. Enforce fixed gate order (`token shape → piIdentity.verify → userStore.findByUid → isActive → isAdmin`), compute `isAdmin` from Pi-verified `identity.username` lowercased/trimmed, and never log tokens.

- [ ] **Step 4: Run tests and static checks to verify GREEN**

Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
Expected: All tests in `lib/__tests__/utils.test.ts` and `lib/auth/__tests__/caller-auth.test.ts` PASS; `tsc` and `eslint` exit 0.

- [ ] **Step 5: Commit**

```bash
git add GLOSSARY.md docs/adr/0001-bearer-token-over-session-cookies.md docs/superpowers/specs/2026-12-21-caller-auth-and-session-design.md docs/superpowers/plans/2026-12-21-caller-auth-and-session.md lib/auth/core.ts lib/auth/testing.ts lib/auth/__tests__/caller-auth.test.ts
git commit -m "feat(auth): add env-free caller-auth core module and unit tests"
```

---

### Task 2: HTTP/Action Transports, Production Adapters, Composition Root & Optional `ADMIN_USERNAMES` Env

**Files:**
- Create: `lib/auth/http.ts`
- Create: `lib/auth/action.ts`
- Create: `lib/auth/adapters.ts`
- Create: `lib/auth/index.ts`
- Modify: `env.mjs`
- Modify: `.env.example`
- Test: `lib/auth/__tests__/transports-and-adapters.test.ts`

**Interfaces:**
- Consumes: Task 1 exports from `@/lib/auth/core` and `@/lib/auth/testing`.
- Produces:
  - `lib/auth/http.ts`:
    - `extractBearerToken(request: Request): string | null`
    - `createHttpAuth(auth: CallerAuth)` returning:
      - `withCaller<Ctx = unknown>(handler: (request: NextRequest, caller: AdminCaller, context: Ctx) => Promise<Response>, options: { readonly requireAdmin: true }): (request: NextRequest, context: Ctx) => Promise<Response>`
      - `withCaller<Ctx = unknown>(handler: (request: NextRequest, caller: Caller, context: Ctx) => Promise<Response>, options?: { readonly requireAdmin?: false }): (request: NextRequest, context: Ctx) => Promise<Response>`
      - `createSessionHandlers(options?: { readonly afterLogin?: () => void | Promise<void> }): { GET(request: NextRequest): Promise<Response>; POST(request: NextRequest): Promise<Response> }`
  - `lib/auth/action.ts`:
    - `ActionAuthFailure = { readonly success: false; readonly error: string }`
    - `createActionAuth(auth: CallerAuth)` returning:
      - `requireCaller(accessToken: string | null | undefined, options: { readonly requireAdmin: true }): Promise<{ readonly ok: true; readonly caller: AdminCaller } | { readonly ok: false; readonly result: ActionAuthFailure }>`
      - `requireCaller(accessToken: string | null | undefined, options?: { readonly requireAdmin?: false }): Promise<{ readonly ok: true; readonly caller: Caller } | { readonly ok: false; readonly result: ActionAuthFailure }>`
  - `lib/auth/adapters.ts`:
    - `createPiPlatformIdentity(opts: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number }): PiIdentityPort`
    - `createPrismaUserStore(userDelegate: Pick<PrismaClient["user"], "findUnique" | "create" | "update">): UserStorePort`
    - `createInngestAuthEvents(sender: { send: (event: { name: "auth/user.created"; data: { userId: string } }) => Promise<unknown> }): AuthEventPort`
  - `lib/auth/index.ts`:
    - Exports `withCaller`, `createSessionHandlers`, `requireCaller`, `EMPTY_SESSION`, and types `Caller`, `AdminCaller`, `Session`.

- [ ] **Step 1: Write failing tests in `lib/auth/__tests__/transports-and-adapters.test.ts`**

Write Vitest tests asserting:
1. `extractBearerToken`: accepts `Authorization: Bearer tok123` and `authorization: bearer tok123`; returns `null` for missing header, `Basic tok123`, `Bearer `, `Bearer a b`, and ignores `?token=tok123` in URL.
2. `withCaller`: maps `unauthenticated` → `401`, `inactive` → `403`, `forbidden` (`requireAdmin: true`) → `403`, `provider_unavailable` → `503`, unexpected handler/store error → `500`, and forwards route `context` (`{ params: Promise.resolve({ treeId: "t1" }) }`) to the handler.
3. `createSessionHandlers().GET`: returns `200 EMPTY_SESSION` for missing header, invalid token, or inactive **User** (zero Pi call when header missing); returns `200 Session` with `isAdmin` for active **User**; returns `503` on Pi outage.
4. `createSessionHandlers().POST`:
   - Returns `400` on invalid JSON, non-object body, or missing/blank `accessToken`.
   - **Account-takeover regression:** posting `{ accessToken: "tok-attacker", user: { uid: "admin-uid", username: "gshawn" } }` ignores `user` completely and creates/returns **Session** for the Pi-verified identity (`uid: "attacker-uid"`, `isAdmin: false`).
   - Returns `403` for inactive **User** without calling `afterLogin`.
   - Returns `503` on Pi outage.
   - Calls `afterLogin` on success and still returns `200 Session` if `afterLogin` throws.
5. `requireCaller`: returns `{ ok: true, caller }` for valid caller, `{ ok: false, result: { success: false, error } }` for `unauthenticated`, `inactive`, `forbidden`, `provider_unavailable`, and unexpected store exceptions.
6. `createPiPlatformIdentity` (using stub `fetchImpl`):
   - Calls `${baseUrl}/me` with `Authorization: Bearer <token>` and NO `Key` header.
   - Maps `200 { uid, username }` → `{ ok: true, identity }`.
   - Maps `401`, `403`, or `200` missing `uid`/`username` → `{ ok: false, reason: "invalid" }`.
   - Maps `500`, `429`, invalid JSON, aborted timeout, or rejected fetch → `{ ok: false, reason: "unavailable" }`.
7. `createPrismaUserStore`: maps Prisma unique error (`{ code: "P2002" }`) on `create` to `{ status: "conflict" }` and rethrows other errors.

- [ ] **Step 2: Run tests to verify RED**

Run: `pnpm test lib/auth/__tests__/transports-and-adapters.test.ts`
Expected: FAIL (modules do not exist yet).

- [ ] **Step 3: Implement `lib/auth/http.ts`, `lib/auth/action.ts`, `lib/auth/adapters.ts`, `lib/auth/index.ts`, and update `env.mjs` + `.env.example`**

- In `env.mjs`, add `ADMIN_USERNAMES: z.string().optional()` to `server` and `ADMIN_USERNAMES: process.env.ADMIN_USERNAMES` to `runtimeEnv`. Document optional `# ADMIN_USERNAMES="gshawn"` in `.env.example`.
- `lib/auth/http.ts`, `lib/auth/action.ts`, and `lib/auth/adapters.ts` import ZERO runtime modules from `@/env.mjs`, `@/config/site`, `@/lib/prisma`, or `@/inngest/client` (type-only `NextRequest` / `PrismaClient` imports only).
- `lib/auth/index.ts` lazily builds and caches the production `CallerAuth`, HTTP transport, and action transport using `env.PI_PLATFORM_API_URL`, `parseAdminUsernames(env.ADMIN_USERNAMES)`, `STARTER_POINTS`, `prisma.user`, and `inngest`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**

Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
Expected: All Vitest suites PASS; `tsc` and `eslint` exit 0.

- [ ] **Step 5: Commit**

```bash
git add env.mjs .env.example lib/auth/http.ts lib/auth/action.ts lib/auth/adapters.ts lib/auth/index.ts lib/auth/__tests__/transports-and-adapters.test.ts
git commit -m "feat(auth): add HTTP/action transports, adapters, and production wiring"
```

---

### Task 3: Migrate Session Route, Protected HTTP Routes & Self-Derived Read Routes

**Files:**
- Modify: `lib/validations/session.ts`
- Modify: `app/api/session/route.ts`
- Modify: `app/api/ai-chat/route.ts`
- Modify: `app/api/sign-cloudinary-params/route.ts`
- Modify: `app/api/payments/reward/[rewardId]/claim/route.ts`
- Modify: `app/api/trees/find-nearby/route.ts`
- Modify: `app/api/trees/[treeId]/code/route.ts`
- Modify: `app/api/trees/route.ts`
- Create: `app/api/me/profile/route.ts`
- Create: `app/api/me/rewards/route.ts`
- Delete: `app/api/profile/[userId]/route.ts`
- Delete: `app/api/profile/[userId]/rewards/route.ts`
- Test: `lib/auth/__tests__/session-validation.test.ts`

**Interfaces:**
- Consumes: `withCaller`, `createSessionHandlers`, `EMPTY_SESSION` from `@/lib/auth`.
- Produces:
  - `lib/validations/session.ts`: `sessionSchema` with `{ username: z.string(), isLoggedIn: z.boolean(), id: z.string(), isAdmin: z.boolean() }`, `defaultSession` (`isAdmin: false`), `loginPayloadSchema = z.object({ accessToken: z.string().min(1), referral: z.string().optional() })` (keep `authResultSchema` / `AuthResultSchema` for `window.Pi.authenticate` return typing in `session-provider.tsx`).
  - HTTP contracts (all reading `Authorization: Bearer <token>` only):
    - `GET /api/session` → `200 Session | 200 EMPTY_SESSION | 503`
    - `POST /api/session` → `{ accessToken, referral? }` → `200 Session | 400 | 401 | 403 | 503`
    - `POST /api/ai-chat` → `{ messages }` → streams UI message response (`401`/`403`/`503` on auth failure, never `500`)
    - `POST /api/sign-cloudinary-params?treeId=<id>` → `{ paramsToSign }` → `{ signature }` (`400` missing `treeId`/`paramsToSign`, `401`/`403`/`503` on auth failure, `403` when tree not owned/editable or evidence cap reached)
    - `POST /api/payments/reward/[rewardId]/claim` → empty/optional body → `{ success: true }` (lookup `participantReward` with `userId: caller.id`, never `user: { accessToken }`)
    - `GET /api/trees/find-nearby?lat=&lng=` → `NearbyTreeReturnType | null` (`400` on invalid coords, `null` when `caller.points < treeLogicConfig.minVerifierPoints`, `401`/`403`/`503` on auth failure)
    - `GET /api/trees/[treeId]/code` → `{ code } | null` (lookup with `planterId: caller.id`)
    - `GET /api/me/profile` → `getUserprofile(caller.id)`
    - `GET /api/me/rewards` → `getUserRewards(caller.id)`
    - `GET /api/trees` → `getTreesAwaitingVerification(caller.id)`

- [ ] **Step 1: Write failing test in `lib/auth/__tests__/session-validation.test.ts`**

Write Vitest assertions verifying:
1. `defaultSession` equals `{ id: "", username: "", isLoggedIn: false, isAdmin: false }`.
2. `sessionSchema.parse` requires boolean `isAdmin` and accepts `{ id: "u1", username: "gshawn", isLoggedIn: true, isAdmin: true }`.
3. `loginPayloadSchema.parse` accepts `{ accessToken: "tok", referral: "alice" }` and strips extra client-supplied `user` keys so `result` has no `user` property.

- [ ] **Step 2: Run test to verify RED**

Run: `pnpm test lib/auth/__tests__/session-validation.test.ts`
Expected: FAIL (`isAdmin` missing on `defaultSession` / `sessionSchema`, `loginPayloadSchema` missing).

- [ ] **Step 3: Update `lib/validations/session.ts` and migrate all HTTP routes**

- Update `lib/validations/session.ts` to satisfy the test.
- Replace `app/api/session/route.ts` with `createSessionHandlers({ afterLogin: () => revalidatePath("/") })`.
- Migrate `app/api/ai-chat/route.ts`, `app/api/sign-cloudinary-params/route.ts`, `app/api/payments/reward/[rewardId]/claim/route.ts`, `app/api/trees/find-nearby/route.ts`, `app/api/trees/[treeId]/code/route.ts`, and `app/api/trees/route.ts` onto `withCaller`, removing all `?token=`, `?accessToken=`, `?userid=`, body `accessToken`, and `where: { accessToken }` queries.
- Create `app/api/me/profile/route.ts` and `app/api/me/rewards/route.ts` using `withCaller` + `getUserprofile(caller.id)` / `getUserRewards(caller.id)`, and delete `app/api/profile/[userId]/route.ts` and `app/api/profile/[userId]/rewards/route.ts`.

- [ ] **Step 4: Run tests and static checks to verify GREEN**

Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
Expected: All Vitest tests PASS; `tsc` and `eslint` exit 0.

- [ ] **Step 5: Commit**

```bash
git add lib/validations/session.ts lib/auth/__tests__/session-validation.test.ts app/api/session/route.ts app/api/ai-chat/route.ts app/api/sign-cloudinary-params/route.ts app/api/payments/reward/[rewardId]/claim/route.ts app/api/trees/find-nearby/route.ts app/api/trees/[treeId]/code/route.ts app/api/trees/route.ts app/api/me/profile/route.ts app/api/me/rewards/route.ts
git rm app/api/profile/[userId]/route.ts app/api/profile/[userId]/rewards/route.ts
git commit -m "refactor(api): route session and HTTP endpoints through caller-auth"
```

---

### Task 4: Migrate All 13 Server Actions & Remove `isValidAccessToken`

**Files:**
- Modify: `actions/admin/resolve-report.ts`
- Modify: `actions/admin/reward-user.ts`
- Modify: `actions/local-bounty/create-bounty.ts`
- Modify: `actions/local-bounty/update-bounty.ts`
- Modify: `actions/local-bounty/delete-bounty.ts`
- Modify: `actions/rewards/exchange-points.ts`
- Modify: `actions/tree/create-tree.ts`
- Modify: `actions/tree/add-evidence.ts`
- Modify: `actions/tree/delete-evidence.ts`
- Modify: `actions/tree/edit-tree-info.ts`
- Modify: `actions/tree/submit-verification.ts`
- Modify: `actions/tree/create-tree-report.ts`
- Modify: `actions/tree/recommend-tree.ts`
- Modify: `lib/pi/platform-api-client.ts` (remove `isValidAccessToken`, preserve `export default platformAPIClient`)
- Test: `lib/auth/__tests__/admin-and-action-regression.test.ts`

**Interfaces:**
- Consumes: `requireCaller` from `@/lib/auth`.
- Produces: All 13 `"use server"` actions keep their existing exported `export async function` names and parameter shapes (`accessToken`), authenticate via `requireCaller`, resolve ownership via `planterId: caller.id` / `creatorId: caller.id` / `id: caller.id` (never `where: { accessToken }`), and preserve atomic conditional point debits (`where: { id: caller.id, points: { gte: cost } }`).

- [ ] **Step 1: Write failing structural regression test in `lib/auth/__tests__/admin-and-action-regression.test.ts`**

Write a fast, zero-env Vitest test that reads `lib/pi/platform-api-client.ts`, all `actions/**/*.ts`, and all `app/api/**/route.ts` via `node:fs` and asserts:
1. Zero files under `actions/` or `app/api/` import or call `isValidAccessToken`.
2. Zero files under `actions/` or `app/api/` query Prisma by `{ accessToken }` (`planter: { accessToken }`, `creator: { accessToken }`, `user: { accessToken }`, `where: { accessToken }`).
3. `lib/pi/platform-api-client.ts` does NOT export `isValidAccessToken`, while still exporting `default platformAPIClient`.
4. Zero files under `actions/admin/` import `@/lib/validations/admin/is-admin`.

- [ ] **Step 2: Run test to verify RED**

Run: `pnpm test lib/auth/__tests__/admin-and-action-regression.test.ts`
Expected: FAIL listing the 13 unmigrated action files and `isValidAccessToken` export.

- [ ] **Step 3: Migrate all 13 Server Actions and clean up `lib/pi/platform-api-client.ts`**

- Admin actions (`resolve-report.ts`, `reward-user.ts`): use `requireCaller(accessToken, { requireAdmin: true })` and `auth.caller.username` directly; remove `isAdmin` import.
- Bounty actions (`create-bounty.ts`, `update-bounty.ts`, `delete-bounty.ts`): use `requireCaller(accessToken)`, replace `creator: { accessToken }` with `creatorId: caller.id`, keep atomic `where: { id: caller.id, points: { gte: localBountyLogicConfig.minCreatorPoints } }` on `create-bounty.ts` debit (returning `{ success: false, error: "Insufficient points" }` on pre-check or `P2025`).
- Exchange action (`exchange-points.ts`): use `requireCaller(accessToken)` and `caller.id` directly (removing `findFirstOrThrow({ where: { accessToken } })`).
- Tree actions (`create-tree.ts`, `add-evidence.ts`, `delete-evidence.ts`, `edit-tree-info.ts`, `submit-verification.ts`, `create-tree-report.ts`, `recommend-tree.ts`): use `requireCaller(accessToken)`, replace every `planter: { accessToken }` / `where: { accessToken }` with `planterId: caller.id` / `caller.id`, use `caller.points` / `caller.policingPoints` for pre-checks, and keep atomic `where: { id: caller.id, points: { gte: cost } }` on point debits in `create-tree.ts` and `recommend-tree.ts`.
- Remove `isValidAccessToken` from `lib/pi/platform-api-client.ts` (keep `export default platformAPIClient`).

- [ ] **Step 4: Run tests and static checks to verify GREEN**

Run: `pnpm test; pnpm exec tsc --noEmit; pnpm lint`
Expected: All Vitest suites PASS; `tsc` and `eslint` exit 0.

- [ ] **Step 5: Commit**

```bash
git add actions/ lib/pi/platform-api-client.ts lib/auth/__tests__/admin-and-action-regression.test.ts
git commit -m "refactor(actions): migrate all 13 server actions to requireCaller"
```

---

### Task 5: Migrate Client Hooks, Providers, Upload/Chat/Claim Callers, Admin UI & Delete `is-admin.ts`

**Files:**
- Modify: `hooks/use-session.ts`
- Modify: `components/providers/session-provider.tsx`
- Modify: `hooks/queries/use-find-nearby-tree.ts`
- Modify: `hooks/queries/use-tree-code.ts`
- Modify: `hooks/queries/use-profile.ts`
- Modify: `hooks/queries/use-profile-rewards.ts`
- Modify: `hooks/queries/use-my-trees.ts`
- Modify: `app/app/(geo-needed)/local-bounty/create/_components/create-bounty-form.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx`
- Modify: `app/app/(geo-needed)/plant-tree/_components/tree-recommendation.tsx`
- Modify: `app/app/(geo-needed)/verify-tree/_components/verify-tree-client.tsx`
- Modify: `app/app/_components/profile-stats.tsx`
- Modify: `app/app/exchange/ecosystem/page.tsx`
- Modify: `app/app/my-recommendations/_components/recommendation-list.tsx`
- Modify: `app/app/my-trees/_components/my-trees.tsx`
- Modify: `app/app/referrals/_components/user-referrals.tsx`
- Modify: `app/app/rewards/bounty-contest/_components/rewards-list.tsx`
- Modify: `app/app/tree/[treeId]/report/_components/report-form-container.tsx`
- Modify: `app/app/tree/[treeId]/_component/cloudinary-button.tsx`
- Modify: `components/chat/chat-support.tsx`
- Modify: `app/app/rewards/bounty-contest/[rewardId]/_components/reward-footer.tsx`
- Modify: `app/app/admin/users/[id]/reward/components/reward-user-form.tsx`
- Modify: `app/app/reports/[id]/_components/resolution-form-container.tsx`
- Delete: `lib/validations/admin/is-admin.ts`
- Test: extend `lib/auth/__tests__/admin-and-action-regression.test.ts`

**Interfaces:**
- Consumes: Task 3 HTTP contracts (`Authorization: Bearer <token>`, `Session.isAdmin`, `/api/me/profile`, `/api/me/rewards`, `/api/trees`).
- Produces:
  - `useProfile()` (0 args; reads `{ accessToken, session }` from `useCurrentSession()`; keeps `queryKey: ["profile", session.id]`)
  - `useProfileRewards()` (0 args; keeps `queryKey: ["profile-rewards", session.id]`)
  - `useMyTrees()` (0 args; keeps `queryKey: ["my-trees", session.id]`)
  - Zero query-string tokens anywhere in client code; zero client imports of hardcoded admin allowlists.

- [ ] **Step 1: Add failing client-hygiene regression assertions to `lib/auth/__tests__/admin-and-action-regression.test.ts`**

Add assertions checking `app/`, `components/`, and `hooks/` via `node:fs`:
1. Zero occurrences of `?token=`, `?accessToken=`, `?userid=`, `/api/profile/`.
2. Zero occurrences of `lib/validations/admin/is-admin` and `lib/validations/admin/is-admin.ts` does not exist on disk.
3. `cloudinary-button.tsx` does NOT use `signatureEndpoint=` and uses `Authorization` header inside `uploadSignature`.

- [ ] **Step 2: Run test to verify RED**

Run: `pnpm test lib/auth/__tests__/admin-and-action-regression.test.ts`
Expected: FAIL on legacy query-string tokens, `/api/profile/`, `signatureEndpoint`, and existing `is-admin.ts`.

- [ ] **Step 3: Migrate client hooks, providers, upload/chat/claim callers, admin UI & delete `is-admin.ts`**

- `hooks/use-session.ts`: `GET /api/session` with `{ headers: { Authorization: \`Bearer ${token}\` } }`; `POST /api/session` sends `{ accessToken, referral }` (`LoginPayload`).
- `components/providers/session-provider.tsx`: `login` passes `{ accessToken: authResult.accessToken, referral: params?.referral }`; `logout` clears `["session"]`, `["profile"]`, `["profile-rewards"]`, `["my-trees"]`, `["nearby-tree"]`, and `["tree-code"]`.
- `hooks/queries/use-find-nearby-tree.ts` & `hooks/queries/use-tree-code.ts`: send `Authorization: Bearer ${accessToken}` header (remove `?token=`).
- `hooks/queries/use-profile.ts`, `use-profile-rewards.ts`, `use-my-trees.ts`: take 0 params, read `{ accessToken, session }` via `useCurrentSession()`, keep `queryKey: ["profile" | "profile-rewards" | "my-trees", session.id]`, enable only when `Boolean(accessToken && session.isLoggedIn)`, fetch `/api/me/profile`, `/api/me/rewards`, `/api/trees` with `Authorization: Bearer ${accessToken}`. Update all 11 caller components to call them with 0 arguments.
- `app/app/tree/[treeId]/_component/cloudinary-button.tsx`: remove `signatureEndpoint`, keep `accessTokenRef` synced via `useRef`/`useEffect`, and pass `options.uploadSignature` POSTing `{ paramsToSign }` to `/api/sign-cloudinary-params?treeId=${encodeURIComponent(treeId)}` with `Authorization: Bearer ${accessTokenRef.current}`.
- `components/chat/chat-support.tsx`: `sendMessage({ text }, { headers: { Authorization: \`Bearer ${accessToken}\` } })`.
- `app/app/rewards/bounty-contest/[rewardId]/_components/reward-footer.tsx`: `axios.post(\`/api/payments/reward/${rewardId}/claim\`, {}, { headers: { Authorization: \`Bearer ${accessToken}\` }, timeout: 60000 })`.
- `app/app/admin/users/[id]/reward/components/reward-user-form.tsx` & `app/app/reports/[id]/_components/resolution-form-container.tsx`: replace `isAdmin(session.username)` with `session.isAdmin` and delete `lib/validations/admin/is-admin.ts`.

- [ ] **Step 4: Run full verification suite (including `pnpm build`)**

Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test; pnpm build`
Expected: TypeScript, ESLint, all Vitest tests, and Next.js production build ALL pass cleanly (note: if `pnpm build` requires `.env` in this environment, verify `tsc`, `lint`, `test` pass and report `build` status honestly).

- [ ] **Step 5: Commit**

```bash
git add hooks/ components/ app/ lib/auth/__tests__/admin-and-action-regression.test.ts
git rm lib/validations/admin/is-admin.ts
git commit -m "refactor(client): switch hooks, upload, chat, claim, and admin UI to bearer caller-auth"
```
