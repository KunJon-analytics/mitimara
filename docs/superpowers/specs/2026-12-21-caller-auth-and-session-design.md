# Pi Caller Auth & Session Deepening — Design Spec

**Date:** 2026-12-21
**Status:** Approved
**Glossary:** [GLOSSARY.md](../../../GLOSSARY.md)
**ADR:** [0001-bearer-token-over-session-cookies.md](../../adr/0001-bearer-token-over-session-cookies.md)

## Problem

1. [lib/pi/platform-api-client.ts](../../../lib/pi/platform-api-client.ts) exports a shallow boolean `isValidAccessToken` that calls Pi Platform `GET /me` and discards the verified **Pi Identity** (`uid`, `username`), turning every failure (invalid token vs Pi outage) into `false`.
2. [app/api/session/route.ts](../../../app/api/session/route.ts) trusts client-supplied `auth.user.uid` and `auth.user.username` on `POST`, enabling account takeover (including **Admin** impersonation).
3. 18 callers repeat token verification, `prisma.user.findFirst({ where: { accessToken } })` (breaking multi-device login), hardcoded client-shipped `isAdmin`, and divergent failure responses (`500`, `200 null`, `200 { signature: "invalid" }`, `400`).
4. 4 HTTP routes accept bearer tokens in URL query strings (`?token=` / `?accessToken=`), and 3 self-only read routes (`/api/profile/[userId]`, `/api/profile/[userId]/rewards`, `/api/trees?userid=`) are completely unauthenticated.
5. `User.isActive` is never enforced, and eager `@/env.mjs` imports block Vitest tests.

## Settled Decisions

- **Bearer credential transport (ADR-0001):** Keep Pi `accessToken` as bearer credential — NO session cookies (iOS Pi Browser WebView cookie bug). HTTP routes read `Authorization: Bearer <token>` only (including `CldUploadWidget` via `options.uploadSignature`); Server Actions take `accessToken: string`. Zero query-string tokens.
- **Pi-attested identity resolution:** Resolve local **User** strictly by Pi `/me`-verified `uid` (indexed `@unique`), never by `accessToken`. `POST /api/session` accepts only `{ accessToken, referral? }` and ignores any client-supplied `user` object.
- **Module-owned gates:** **Pi Identity** verification (invalid/expired → `unauthenticated`, network/5xx/429/timeout → `provider_unavailable`), local **User** lookup (`unauthenticated` if missing), `User.isActive` check (`inactive`), and server-only **Admin** allowlist (`ADMIN_USERNAMES` optional comma-separated env var, case-insensitive trimmed match, fallback `["gshawn"]`; failing admin gate → `forbidden`). **Session** includes `isAdmin: boolean` so client UI stops importing hardcoded usernames.
- **Domain balance rules stay outside:** Resolved `Caller` exposes `{ id, uid, username, points, policingPoints, isAdmin }` so domain callers enforce point thresholds without a second lookup (keeping atomic conditional `where: { id: caller.id, points: { gte } }` on debits).
- **Uniform failure mapping:**
  - Protected HTTP routes: `unauthenticated` → `401`, `inactive` / `forbidden` → `403`, `provider_unavailable` → `503`.
  - `GET /api/session`: `unauthenticated` or `inactive` → `200 EMPTY_SESSION`, `provider_unavailable` → `503`.
  - `POST /api/session`: malformed body → `400`, `unauthenticated` → `401`, `inactive` → `403` (before any DB write or event), `provider_unavailable` → `503`.
  - Server Actions: `{ success: false, error: string }`.
- **Self-derived read routes:** Replace `/api/profile/[userId]` and `/api/profile/[userId]/rewards` with `/api/me/profile` and `/api/me/rewards`; lock down `/api/trees` using `caller.id` (no `?userid=`). Update `useProfile`, `useProfileRewards`, and `useMyTrees` to read `accessToken` and `session` from `useCurrentSession()`, preserving existing `["profile", session.id]`, `["profile-rewards", session.id]`, and `["my-trees", session.id]` React Query keys.
- **Compact 6-file hybrid architecture (`lib/auth/`):**
  - `lib/auth/core.ts` — env/Prisma/Next-free core (`createCallerAuth`, `EMPTY_SESSION`, `toSession`, `parseAdminUsernames`)
  - `lib/auth/http.ts` — `extractBearerToken`, `createHttpAuth` (`withCaller`, `createSessionHandlers`)
  - `lib/auth/action.ts` — `createActionAuth` (`requireCaller`, compatible with Next.js `"use server"` static `export async function` rules)
  - `lib/auth/adapters.ts` — pure adapter factories (`createPiPlatformIdentity`, `createPrismaUserStore`, `createInngestAuthEvents`)
  - `lib/auth/index.ts` — lazy production wiring (only file importing `@/env.mjs`, `@/lib/prisma`, `@/inngest/client`, `@/config/site`)
  - `lib/auth/testing.ts` — in-memory test stand-ins (`createFakePiIdentity`, `createInMemoryUserStore`, `createRecordingAuthEvents`)
