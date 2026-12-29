import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_SESSION_TTL_SECONDS,
  SESSION_TOKEN_PREFIX,
  createHmacSessionTokenCodec,
  deriveSessionSigningSecret,
} from "@/lib/auth/session-token";

const SECRET = "test-session-secret-0123456789";
const INPUT = { uid: "pi-uid-1", userId: "user-1", username: "alice" };

function signRaw(payloadPart: string, secret = SECRET): string {
  return createHmac("sha256", secret)
    .update(`${SESSION_TOKEN_PREFIX}.${payloadPart}`)
    .digest("base64url");
}

function tokenWithPayload(payload: unknown, secret = SECRET): string {
  const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${SESSION_TOKEN_PREFIX}.${payloadPart}.${signRaw(payloadPart, secret)}`;
}

const FALLBACK_MATERIAL_A = "pi-secret-key-0123456789";
const FALLBACK_MATERIAL_B = "pi-api-key-0123456789";

describe("deriveSessionSigningSecret", () => {
  it("uses an explicit secret of at least 16 characters after trimming", () => {
    expect(
      deriveSessionSigningSecret("  explicit-secret-123456  ", [
        FALLBACK_MATERIAL_A,
        FALLBACK_MATERIAL_B,
      ]),
    ).toBe("explicit-secret-123456");
  });

  it("fails closed for a configured explicit secret shorter than 16 characters", () => {
    expect(() =>
      deriveSessionSigningSecret("short", [
        FALLBACK_MATERIAL_A,
        FALLBACK_MATERIAL_B,
      ]),
    ).toThrow("AUTH_SESSION_SECRET must be at least 16 non-whitespace characters");
    expect(() =>
      deriveSessionSigningSecret("   short   ", [
        FALLBACK_MATERIAL_A,
        FALLBACK_MATERIAL_B,
      ]),
    ).toThrow("AUTH_SESSION_SECRET must be at least 16 non-whitespace characters");
    expect(() =>
      deriveSessionSigningSecret("short", []),
    ).toThrow("AUTH_SESSION_SECRET must be at least 16 non-whitespace characters");
    expect(() =>
      deriveSessionSigningSecret("123456789012345", [
        FALLBACK_MATERIAL_A,
        FALLBACK_MATERIAL_B,
      ]),
    ).toThrow("AUTH_SESSION_SECRET must be at least 16 non-whitespace characters");
  });

  it("treats a whitespace-only explicit secret as unset and falls back", () => {
    const expected = createHmac("sha256", "mitimara-session-token-v1")
      .update(`${FALLBACK_MATERIAL_A}:${FALLBACK_MATERIAL_B}`)
      .digest("hex");

    expect(
      deriveSessionSigningSecret("   ", [
        FALLBACK_MATERIAL_A,
        FALLBACK_MATERIAL_B,
      ]),
    ).toBe(expected);
  });

  it("falls back to a deterministic domain-separated HMAC-SHA256 hex digest from high-entropy materials", () => {
    const expected = createHmac("sha256", "mitimara-session-token-v1")
      .update(`${FALLBACK_MATERIAL_A}:${FALLBACK_MATERIAL_B}`)
      .digest("hex");

    expect(
      deriveSessionSigningSecret(undefined, [
        ` ${FALLBACK_MATERIAL_A} `,
        FALLBACK_MATERIAL_B,
        "",
      ]),
    ).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it("throws when no explicit secret or fallback materials are available", () => {
    expect(() => deriveSessionSigningSecret(undefined, [])).toThrow();
    expect(() => deriveSessionSigningSecret(undefined, [" ", ""])).toThrow();
    expect(() => deriveSessionSigningSecret("   ", [" ", ""])).toThrow();
  });

  it("throws when fallback materials are shorter than 16 characters instead of deriving a weak key", () => {
    expect(() =>
      deriveSessionSigningSecret(undefined, ["pi-key", "pi-validation"]),
    ).toThrow();
    expect(() =>
      deriveSessionSigningSecret(undefined, [
        FALLBACK_MATERIAL_A,
        "short-fallback",
      ]),
    ).toThrow();
    expect(() =>
      deriveSessionSigningSecret(undefined, ["   short-materials   "]),
    ).toThrow();
  });

  it("throws when combined fallback entropy is shorter than 32 characters", () => {
    expect(() =>
      deriveSessionSigningSecret(undefined, [
        "fallback-material-16",
        "short",
      ]),
    ).toThrow();
    expect(() =>
      deriveSessionSigningSecret(undefined, ["fallback-material-16"]),
    ).toThrow();
  });
});

describe("createHmacSessionTokenCodec", () => {
  it("fails fast when the secret is shorter than 16 characters", () => {
    expect(() => createHmacSessionTokenCodec({ secret: "short" })).toThrow();
    expect(() =>
      createHmacSessionTokenCodec({ secret: "               " }),
    ).toThrow();
    expect(() =>
      createHmacSessionTokenCodec({ secret: "123456789012345" }),
    ).toThrow();
    expect(() =>
      createHmacSessionTokenCodec({ secret: "1234567890123456" }),
    ).not.toThrow();
  });

  it("issues an mm1 token with default 7-day TTL and verifies the claims", () => {
    const nowSec = 1_700_000_000;
    const codec = createHmacSessionTokenCodec({
      secret: SECRET,
      now: () => nowSec,
    });

    const issued = codec.issue(INPUT);
    const parts = issued.token.split(".");

    expect(DEFAULT_SESSION_TTL_SECONDS).toBe(60 * 60 * 24 * 7);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe("mm1");
    expect(parts[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(issued.expiresAt).toBe(
      (nowSec + DEFAULT_SESSION_TTL_SECONDS) * 1000,
    );

    const decodedPayload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    expect(decodedPayload).toEqual({
      v: 1,
      uid: INPUT.uid,
      sub: INPUT.userId,
      username: INPUT.username,
      iat: nowSec,
      exp: nowSec + DEFAULT_SESSION_TTL_SECONDS,
    });

    expect(codec.verify(issued.token)).toEqual({
      ok: true,
      claims: {
        uid: INPUT.uid,
        sub: INPUT.userId,
        username: INPUT.username,
        iat: nowSec,
        exp: nowSec + DEFAULT_SESSION_TTL_SECONDS,
      },
    });
  });

  it("supports a custom TTL and clock", () => {
    let nowSec = 1_700_000_000;
    const codec = createHmacSessionTokenCodec({
      secret: SECRET,
      ttlSeconds: 60,
      now: () => nowSec,
    });

    const issued = codec.issue(INPUT);
    expect(issued.expiresAt).toBe((nowSec + 60) * 1000);
    expect(codec.verify(issued.token).ok).toBe(true);

    nowSec += 59;
    expect(codec.verify(issued.token).ok).toBe(true);

    nowSec += 1;
    expect(codec.verify(issued.token)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects tampered payloads and signatures", () => {
    const codec = createHmacSessionTokenCodec({ secret: SECRET });
    const [prefix, payloadPart, signaturePart] = codec
      .issue(INPUT)
      .token.split(".");

    const flippedPayloadChar = payloadPart[0] === "A" ? "B" : "A";
    const tamperedPayload = `${prefix}.${flippedPayloadChar}${payloadPart.slice(1)}.${signaturePart}`;
    expect(codec.verify(tamperedPayload)).toEqual({
      ok: false,
      reason: "invalid",
    });

    const flippedSignatureChar = signaturePart[0] === "A" ? "B" : "A";
    const tamperedSignature = `${prefix}.${payloadPart}.${flippedSignatureChar}${signaturePart.slice(1)}`;
    expect(codec.verify(tamperedSignature)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects non-canonical base64url signatures", () => {
    const codec = createHmacSessionTokenCodec({ secret: SECRET });
    const [prefix, payloadPart, signaturePart] = codec
      .issue(INPUT)
      .token.split(".");
    const alphabet =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const lastChar = signaturePart.slice(-1);
    const value = alphabet.indexOf(lastChar);
    const nonCanonicalValue = value | 1;
    const nonCanonicalChar = alphabet[nonCanonicalValue];
    expect(nonCanonicalChar).not.toBe(lastChar);

    const nonCanonicalSignature =
      signaturePart.slice(0, -1) + nonCanonicalChar;
    expect(
      codec.verify(`${prefix}.${payloadPart}.${nonCanonicalSignature}`),
    ).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects tokens signed with a different secret", () => {
    const issuer = createHmacSessionTokenCodec({ secret: SECRET });
    const verifier = createHmacSessionTokenCodec({
      secret: "another-session-secret-0123456789",
    });

    expect(verifier.verify(issuer.issue(INPUT).token)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects tokens whose iat is more than 60 seconds in the future, but allows 60 seconds", () => {
    const issuedAt = 1_700_000_000;
    let verifyNow = issuedAt;
    const issuer = createHmacSessionTokenCodec({
      secret: SECRET,
      now: () => issuedAt,
    });
    const token = issuer.issue(INPUT).token;
    const verifier = createHmacSessionTokenCodec({
      secret: SECRET,
      now: () => verifyNow,
    });

    verifyNow = issuedAt - 60;
    expect(verifier.verify(token).ok).toBe(true);

    verifyNow = issuedAt - 61;
    expect(verifier.verify(token)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["number", 123],
    ["empty", ""],
    ["whitespace", "   "],
    ["leading whitespace", ` ${"mm1.a.b"}`],
    ["two parts", "mm1.payload"],
    ["four parts", "mm1.payload.signature.extra"],
    ["wrong prefix", "mm2.payload.signature"],
    ["empty payload", "mm1..signature"],
    ["empty signature", "mm1.payload."],
    ["invalid payload characters", "mm1.@@@.signature"],
    ["invalid signature characters", "mm1.payload.@@@"],
    ["padded signature", "mm1.cGF5bG9hZA.abc="],
  ])("returns invalid for malformed input (%s) without throwing", (_label, token) => {
    const codec = createHmacSessionTokenCodec({ secret: SECRET });
    expect(codec.verify(token as string)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("rejects legacy raw Pi access tokens", () => {
    const codec = createHmacSessionTokenCodec({ secret: SECRET });
    for (const token of [
      "tok-1",
      "eyJhbGciOiJub25lIn0.eyJ1aWQiOiJwaS11aWQifQ.",
      "pi-access-token.mm1.abc",
    ]) {
      expect(codec.verify(token)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  it("rejects signed payloads that are not valid JSON or have invalid claims", () => {
    const codec = createHmacSessionTokenCodec({ secret: SECRET });
    const badJsonPart = Buffer.from("{not-json", "utf8").toString("base64url");
    expect(
      codec.verify(
        `${SESSION_TOKEN_PREFIX}.${badJsonPart}.${signRaw(badJsonPart)}`,
      ),
    ).toEqual({ ok: false, reason: "invalid" });

    const invalidPayloads: unknown[] = [
      null,
      [],
      "payload",
      { v: 2, uid: "u", sub: "s", username: "n", iat: 1, exp: 2 },
      { v: 1, sub: "s", username: "n", iat: 1, exp: 2 },
      { v: 1, uid: "u", username: "n", iat: 1, exp: 2 },
      { v: 1, uid: "u", sub: "s", iat: 1, exp: 2 },
      { v: 1, uid: "", sub: "s", username: "n", iat: 1, exp: 2 },
      { v: 1, uid: "u", sub: " ", username: "n", iat: 1, exp: 2 },
      { v: 1, uid: "u", sub: "s", username: 123, iat: 1, exp: 2 },
      { v: 1, uid: "u", sub: "s", username: "n", iat: 1.5, exp: 2 },
      { v: 1, uid: "u", sub: "s", username: "n", iat: 1, exp: 1 },
      { v: 1, uid: "u", sub: "s", username: "n", iat: 1, exp: 0 },
      { v: 1, uid: "u", sub: "s", username: "n", iat: "1", exp: 2 },
    ];

    for (const payload of invalidPayloads) {
      expect(codec.verify(tokenWithPayload(payload))).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });
});
