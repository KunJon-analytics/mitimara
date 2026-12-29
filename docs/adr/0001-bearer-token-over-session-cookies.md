# Use Pi Bearer Tokens Instead of Session Cookies

MitiMara authenticates client-to-server requests using the Pi Platform `accessToken` as an explicit bearer credential (`Authorization: Bearer <token>` on HTTP routes, and an explicit token argument on Server Actions) rather than issuing `HttpOnly` session cookies. Pi apps run inside the Pi Browser WebView, where session cookies suffer from a known persistence bug on iOS devices.

## Considered Options

- **Server-managed `HttpOnly` session cookies**: Rejected because iOS Pi Browser WebView drops or fails to persist cookies reliably, breaking sign-in for iPhone users, and would require either a new signing secret or a session table migration.
- **Query-string tokens (`?token=...`)**: Rejected because credentials leak into server logs, browser history, and referrer headers.

## Consequences

- Client code keeps the Pi `accessToken` in browser storage and attaches it explicitly (`Authorization: Bearer` header for HTTP routes, including Cloudinary upload signing via `CldUploadWidget`'s `options.uploadSignature`, and an explicit field for Server Actions).
- Server Components cannot read caller identity via `cookies()`; authenticated reads stay behind authenticated HTTP routes or Server Actions.
- Every server entry point verifies the bearer token against Pi Platform `/me` and resolves the local **User** strictly by verified `uid`. See [ADR-0002](./0002-signed-session-bearer-tokens.md) for locally verified `mm1.*` session bearer token verification.
