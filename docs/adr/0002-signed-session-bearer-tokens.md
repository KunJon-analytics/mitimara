# Locally Verified Signed Session Bearer Tokens

MitiMara keeps explicit Bearer transport (per [ADR-0001](./0001-bearer-token-over-session-cookies.md)) because the iOS Pi Browser WebView does not reliably persist session cookies. Instead of calling Pi Platform `GET /me` on every authenticated request, the server now mints a locally verifiable HMAC-SHA256 session token (`mm1.<payload>.<signature>`) during `POST /api/session` login/signup only, and verifies that token locally on every subsequent request.

## Considered Options

- **Keep calling Pi Platform `/me` per request**: Rejected because every API route and Server Action pays a network round-trip to Pi Platform, making MitiMara slow and dependent on Pi Platform availability for already-authenticated users.
- **Opaque server-side session tokens in a database table**: Rejected because it adds a migration and a per-request database lookup while still requiring cookie-like transport state.
- **Signed stateless Bearer tokens**: Chosen. Minimal latency, no new dependencies (Node `node:crypto` only), no schema migration, and the token remains transport-compatible with the existing `Authorization: Bearer` flow on iOS Pi Browser.

## Decision

- `lib/auth/session-token.ts` implements the env-free codec using `createHmac` and `timingSafeEqual`.
- Payload claims are `{ v: 1, uid, sub, username, iat, exp }` with integer Unix-second timestamps and a default 7-day TTL. The issued `expiresAt` is returned as epoch milliseconds (`exp * 1000`).
- `POST /api/session` is the only runtime path that calls Pi Platform `GET /me`; it verifies the Pi access token, resolves the local User strictly by verified `uid`, redacts the raw Pi access token before writing (`"redacted"`), and returns the minted `sessionToken`.
- `authenticate()` verifies the `mm1.*` token locally, loads the live User by `claims.uid`, requires `claims.sub === user.id`, rejects inactive Users with 403, and derives `isAdmin` from the live `user.username` against the configured admin usernames.
- Signing secret precedence: `AUTH_SESSION_SECRET` when configured (recommended dedicated >=32-byte secret in deploy envs) is used as the signing key and fails closed if configured under 16 non-whitespace characters rather than silently falling back. When `AUTH_SESSION_SECRET` is unset (or whitespace-only), a deterministic domain-separated HMAC-SHA256 key is derived from server-only `PI_SECRET_KEY` and `PI_API_KEY` (explicitly NOT the publicly served `PI_VALIDATION_KEY`); fallback materials must each have at least 16 non-whitespace characters and at least 32 characters combined, or derivation throws. Changing any of those env values invalidates existing tokens.
- Legacy raw Pi access tokens are not accepted as MitiMara session tokens. Client code detects non-`mm1.` stored values and clears them so users sign in once after deployment.

## Consequences

- Authenticated requests no longer depend on Pi Platform availability; only sign-in does.
- Revocation/invalidation of a session is bounded by the 7-day TTL plus live `isActive` checks on every request.
- The database `accessToken` column remains in place for compatibility but is written as `"redacted"` on sign-in.
- Any client code or Server Action must stop sending raw Pi access tokens after authentication; it must use the `mm1.*` session token returned by `POST /api/session`.
