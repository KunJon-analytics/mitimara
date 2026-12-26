import { describe, expect, it } from "vitest";

import {
  PI_SIGN_IN_AUTHORIZE_URL,
  PI_SIGN_IN_SCOPES,
  buildPiSignInAuthorizeUrl,
  getPiSignInErrorMessage,
  isPiBrowserEnvironment,
  parsePiSignInHash,
  sanitizePostLoginRedirect,
} from "@/lib/auth/pi-sign-in";

describe("isPiBrowserEnvironment", () => {
  it("detects Pi Browser via UA or embedded Pi referrer, without false positives", () => {
    expect(
      isPiBrowserEnvironment({
        userAgent: "Mozilla/5.0 PiBrowser/1.8.0 Mobile",
      }),
    ).toBe(true);
    expect(
      isPiBrowserEnvironment({
        userAgent: "Mozilla/5.0 Chrome/130",
        referrer: "https://app-cdn.minepi.com/",
        isEmbedded: true,
      }),
    ).toBe(true);
    expect(
      isPiBrowserEnvironment({
        userAgent: "Mozilla/5.0 Chrome/130",
        referrer: "https://app-cdn.minepi.com/",
        isEmbedded: false,
      }),
    ).toBe(false);
    expect(
      isPiBrowserEnvironment({
        userAgent: "Mozilla/5.0 Chrome/130",
        referrer: "https://evil.example/",
        isEmbedded: true,
      }),
    ).toBe(false);
    expect(
      isPiBrowserEnvironment({
        userAgent: "Mozilla/5.0 Safari/605.1.15",
        referrer: "https://google.com",
        isEmbedded: false,
      }),
    ).toBe(false);
  });
});

describe("buildPiSignInAuthorizeUrl", () => {
  it("builds the official implicit-flow authorize URL with non-payment scopes", () => {
    const url = new URL(
      buildPiSignInAuthorizeUrl({
        clientId: "client-123",
        redirectUri: "https://mitimara.com/signin/callback",
        state: "state-abc",
      }),
    );

    expect(`${url.origin}${url.pathname}`).toBe(PI_SIGN_IN_AUTHORIZE_URL);
    expect(url.searchParams.get("response_type")).toBe("token");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://mitimara.com/signin/callback",
    );
    expect(url.searchParams.get("scope")).toBe(PI_SIGN_IN_SCOPES.join(" "));
    expect(url.searchParams.get("scope")).not.toContain("payments");
    expect(url.searchParams.get("state")).toBe("state-abc");
  });

  it("throws when required parameters are blank", () => {
    expect(() =>
      buildPiSignInAuthorizeUrl({
        clientId: " ",
        redirectUri: "https://mitimara.com/signin/callback",
        state: "s",
      }),
    ).toThrow(/clientId/i);
    expect(() =>
      buildPiSignInAuthorizeUrl({
        clientId: "c",
        redirectUri: "",
        state: "s",
      }),
    ).toThrow(/redirectUri/i);
    expect(() =>
      buildPiSignInAuthorizeUrl({
        clientId: "c",
        redirectUri: "https://mitimara.com/signin/callback",
        state: "",
      }),
    ).toThrow(/state/i);
  });
});

describe("parsePiSignInHash", () => {
  it("parses successful fragment responses", () => {
    expect(
      parsePiSignInHash(
        "#access_token=tok_123&token_type=Bearer&expires_in=3600&state=st_1",
      ),
    ).toEqual({
      ok: true,
      accessToken: "tok_123",
      tokenType: "Bearer",
      expiresIn: 3600,
      state: "st_1",
    });
  });

  it("parses error fragment responses", () => {
    expect(parsePiSignInHash("#error=access_denied&state=st_2")).toEqual({
      ok: false,
      error: "access_denied",
      state: "st_2",
    });
  });

  it("returns missing_token when hash lacks token and error", () => {
    expect(parsePiSignInHash("#state=st_3")).toEqual({
      ok: false,
      error: "missing_token",
      state: "st_3",
    });
    expect(parsePiSignInHash("")).toEqual({
      ok: false,
      error: "missing_token",
      state: null,
    });
  });
});

describe("sanitizePostLoginRedirect", () => {
  it("allows safe internal paths and rejects open redirects", () => {
    expect(sanitizePostLoginRedirect("/trees/abc")).toBe("/trees/abc");
    expect(sanitizePostLoginRedirect("/app/verify-tree?foo=1")).toBe(
      "/app/verify-tree?foo=1",
    );
    expect(sanitizePostLoginRedirect("//evil.com/path")).toBe("/app");
    expect(sanitizePostLoginRedirect("https://evil.com")).toBe("/app");
    expect(sanitizePostLoginRedirect("/\\evil.com")).toBe("/app");
    expect(sanitizePostLoginRedirect("javascript:alert(1)")).toBe("/app");
    expect(sanitizePostLoginRedirect("")).toBe("/app");
    expect(sanitizePostLoginRedirect(null)).toBe("/app");
  });
});

describe("getPiSignInErrorMessage", () => {
  it("maps documented OAuth error codes to readable user messages", () => {
    expect(getPiSignInErrorMessage("access_denied")).toMatch(/declined/i);
    expect(getPiSignInErrorMessage("expired")).toMatch(/expired|timed out/i);
    expect(getPiSignInErrorMessage("cancelled")).toMatch(/cancel/i);
    expect(getPiSignInErrorMessage("state_mismatch")).toMatch(/session|security|again/i);
    expect(getPiSignInErrorMessage("server_error")).toMatch(/Pi/i);
    expect(getPiSignInErrorMessage("missing_token")).toMatch(/token/i);
    expect(getPiSignInErrorMessage("unexpected")).toMatch(/again/i);
  });
});
