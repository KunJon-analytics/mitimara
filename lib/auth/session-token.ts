import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_TOKEN_PREFIX = "mm1" as const;

export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type SessionTokenClaims = Readonly<{
  uid: string;
  sub: string;
  username: string;
  iat: number;
  exp: number;
}>;

export type SessionTokenVerifyResult =
  | { readonly ok: true; readonly claims: SessionTokenClaims }
  | { readonly ok: false; readonly reason: "invalid" | "expired" };

export type SessionTokenPort = {
  issue(input: {
    readonly uid: string;
    readonly userId: string;
    readonly username: string;
  }): { readonly token: string; readonly expiresAt: number };
  verify(token: string): SessionTokenVerifyResult;
};

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const MAX_FUTURE_IAT_SKEW_SECONDS = 60;
const DERIVATION_DOMAIN = "mitimara-session-token-v1";

export function deriveSessionSigningSecret(
  explicitSecret: string | undefined,
  fallbackMaterials: readonly string[],
): string {
  const trimmedExplicit = explicitSecret?.trim();
  if (trimmedExplicit && trimmedExplicit.length >= 16) {
    return trimmedExplicit;
  }

  const materials = fallbackMaterials
    .map((material) => material.trim())
    .filter((material) => material.length > 0);

  if (materials.length === 0) {
    throw new Error(
      "AUTH_SESSION_SECRET or fallback Pi credentials are required to derive the session signing secret.",
    );
  }

  return createHmac("sha256", DERIVATION_DOMAIN)
    .update(materials.join(":"))
    .digest("hex");
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function createHmacSessionTokenCodec(opts: {
  readonly secret: string;
  readonly ttlSeconds?: number;
  readonly now?: () => number;
}): SessionTokenPort {
  const secret = opts.secret.trim();
  if (secret.length < 16) {
    throw new Error("Session signing secret must be at least 16 characters.");
  }

  const ttlSeconds = opts.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));

  function sign(payloadPart: string): Buffer {
    return createHmac("sha256", secret)
      .update(`${SESSION_TOKEN_PREFIX}.${payloadPart}`)
      .digest();
  }

  function issue(input: {
    readonly uid: string;
    readonly userId: string;
    readonly username: string;
  }): { readonly token: string; readonly expiresAt: number } {
    const nowSec = Math.floor(now());
    const exp = nowSec + ttlSeconds;
    const payload = {
      v: 1,
      uid: input.uid,
      sub: input.userId,
      username: input.username,
      iat: nowSec,
      exp,
    };
    const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString(
      "base64url",
    );
    const signaturePart = sign(payloadPart).toString("base64url");
    return {
      token: `${SESSION_TOKEN_PREFIX}.${payloadPart}.${signaturePart}`,
      expiresAt: exp * 1000,
    };
  }

  function verify(token: string): SessionTokenVerifyResult {
    try {
      if (typeof token !== "string" || /\s/.test(token)) {
        return { ok: false, reason: "invalid" };
      }

      const parts = token.split(".");
      if (
        parts.length !== 3 ||
        parts[0] !== SESSION_TOKEN_PREFIX ||
        parts[1].length === 0 ||
        parts[2].length === 0
      ) {
        return { ok: false, reason: "invalid" };
      }

      const [, payloadPart, signaturePart] = parts;
      if (
        !BASE64URL_PATTERN.test(payloadPart) ||
        !BASE64URL_PATTERN.test(signaturePart)
      ) {
        return { ok: false, reason: "invalid" };
      }

      const expectedBuf = sign(payloadPart);
      const providedBuf = Buffer.from(signaturePart, "base64url");
      if (providedBuf.length !== expectedBuf.length) {
        return { ok: false, reason: "invalid" };
      }
      if (providedBuf.toString("base64url") !== signaturePart) {
        return { ok: false, reason: "invalid" };
      }
      if (!timingSafeEqual(expectedBuf, providedBuf)) {
        return { ok: false, reason: "invalid" };
      }

      const decoded = Buffer.from(payloadPart, "base64url").toString("utf8");
      const payload: unknown = JSON.parse(decoded);
      if (
        typeof payload !== "object" ||
        payload === null ||
        Array.isArray(payload)
      ) {
        return { ok: false, reason: "invalid" };
      }

      const record = payload as Record<string, unknown>;
      if (record.v !== 1) {
        return { ok: false, reason: "invalid" };
      }
      if (
        !isNonEmptyString(record.uid) ||
        !isNonEmptyString(record.sub) ||
        !isNonEmptyString(record.username)
      ) {
        return { ok: false, reason: "invalid" };
      }
      if (
        typeof record.iat !== "number" ||
        typeof record.exp !== "number" ||
        !Number.isInteger(record.iat) ||
        !Number.isInteger(record.exp) ||
        record.exp <= record.iat
      ) {
        return { ok: false, reason: "invalid" };
      }

      const nowSec = Math.floor(now());
      if (record.iat > nowSec + MAX_FUTURE_IAT_SKEW_SECONDS) {
        return { ok: false, reason: "invalid" };
      }
      if (record.exp <= nowSec) {
        return { ok: false, reason: "expired" };
      }

      return {
        ok: true,
        claims: {
          uid: record.uid,
          sub: record.sub,
          username: record.username,
          iat: record.iat,
          exp: record.exp,
        },
      };
    } catch {
      return { ok: false, reason: "invalid" };
    }
  }

  return { issue, verify };
}
