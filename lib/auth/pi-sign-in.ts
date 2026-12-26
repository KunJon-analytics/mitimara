export const PI_SIGN_IN_AUTHORIZE_URL =
  "https://accounts.pinet.com/oauth/authorize";

export const PI_SIGN_IN_SCOPES = ["username", "wallet_address"] as const;

export type PiSignInScope = (typeof PI_SIGN_IN_SCOPES)[number];

export type PiSignInHashResult =
  | {
      readonly ok: true;
      readonly accessToken: string;
      readonly tokenType: string;
      readonly expiresIn: number | null;
      readonly state: string | null;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly state: string | null;
    };

export const PI_OAUTH_STATE_KEY = "pi_oauth_state";
export const PI_OAUTH_REDIRECT_KEY = "pi_oauth_redirect";
export const PI_OAUTH_REFERRAL_KEY = "pi_oauth_referral";

const PI_REFERRER_PATTERN =
  /^https:\/\/(?:[\w-]+\.)*(?:minepi\.com|pinet\.com)(?:\/|$)/i;

export function isPiBrowserEnvironment(input: {
  readonly userAgent?: string;
  readonly referrer?: string;
  readonly isEmbedded?: boolean;
}): boolean {
  if (input.userAgent && /PiBrowser/i.test(input.userAgent)) return true;
  if (
    input.isEmbedded &&
    input.referrer &&
    PI_REFERRER_PATTERN.test(input.referrer)
  ) {
    return true;
  }
  return false;
}

export function buildPiSignInAuthorizeUrl(opts: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly scopes?: readonly PiSignInScope[];
}): string {
  const clientId = opts.clientId.trim();
  const redirectUri = opts.redirectUri.trim();
  const state = opts.state.trim();

  if (!clientId) {
    throw new Error("Pi Sign-In clientId is required.");
  }
  if (!redirectUri) {
    throw new Error("Pi Sign-In redirectUri is required.");
  }
  if (!state) {
    throw new Error("Pi Sign-In state is required.");
  }

  const scopes =
    opts.scopes && opts.scopes.length > 0 ? opts.scopes : PI_SIGN_IN_SCOPES;
  const url = new URL(PI_SIGN_IN_AUTHORIZE_URL);
  url.searchParams.set("response_type", "token");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", state);

  return url.toString();
}

export function parsePiSignInHash(hash: string): PiSignInHashResult {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const state = params.get("state");
  const error = params.get("error");

  if (error) {
    return {
      ok: false,
      error,
      state,
    };
  }

  const accessToken = params.get("access_token")?.trim();
  if (!accessToken) {
    return {
      ok: false,
      error: "missing_token",
      state,
    };
  }

  const rawExpires = params.get("expires_in");
  const parsedExpires = rawExpires !== null ? Number(rawExpires) : NaN;
  const expiresIn =
    Number.isFinite(parsedExpires) && parsedExpires > 0 ? parsedExpires : null;

  return {
    ok: true,
    accessToken,
    tokenType: params.get("token_type") || "Bearer",
    expiresIn,
    state,
  };
}

export function sanitizePostLoginRedirect(
  path: string | null | undefined,
): string {
  if (typeof path !== "string") return "/app";
  const trimmed = path.trim();
  if (!trimmed.startsWith("/")) return "/app";
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "/app";
  if (trimmed.includes("\r") || trimmed.includes("\n")) return "/app";
  return trimmed;
}

export function getPiSignInErrorMessage(code: string): string {
  switch (code) {
    case "access_denied":
      return "You declined the Pi Sign-In request. You can keep exploring live Trees or try again anytime.";
    case "expired":
      return "Your Pi Sign-In request timed out. Please start sign-in again.";
    case "cancelled":
      return "Pi Sign-In was cancelled before completion. Try again when you are ready.";
    case "state_mismatch":
      return "Your sign-in session could not be verified for security reasons. Please try signing in again.";
    case "server_error":
      return "Pi Network returned a server error while signing you in. Please try again shortly.";
    case "missing_token":
      return "No sign-in token was returned by Pi Network. Please start sign-in again.";
    default:
      return "Pi Sign-In could not be completed. Please try again or open MitiMara in Pi Browser.";
  }
}
