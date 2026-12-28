import { describe, expect, it, vi } from "vitest";

import { createAiChatPostHandler } from "@/lib/ai/chat-route";
import { extractBearerToken } from "@/lib/auth/http";

const APP_URL = "https://mitimara.com";

function sameOriginGuestRequest(
  headers: Record<string, string> = {},
): Request {
  return new Request(`${APP_URL}/api/ai-chat`, {
    method: "POST",
    headers: {
      origin: APP_URL,
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      messages: [{ role: "user", parts: [{ type: "text", text: "Hello" }] }],
    }),
  });
}

function setup(overrides: {
  authenticate?: (token: string) => Promise<
    | { ok: true }
    | { ok: false; status: number; error: string }
  >;
  checkBot?: () => Promise<{ isBot: boolean }>;
  respond?: (request: Request, options?: unknown) => Promise<Response>;
} = {}) {
  const authenticate = vi.fn(
    overrides.authenticate ??
      (async () => ({ ok: true as const })),
  );
  const checkBot = vi.fn(
    overrides.checkBot ?? (async () => ({ isBot: false })),
  );
  const respond = vi.fn(
    overrides.respond ??
      (async () => Response.json({ ok: true }, { status: 200 })),
  );

  const handler = createAiChatPostHandler({
    appUrl: APP_URL,
    extractToken: extractBearerToken,
    authenticate,
    checkBot,
    respond: respond as (request: Request, options?: unknown) => Promise<Response>,
  });

  return { handler, authenticate, checkBot, respond };
}

describe("createAiChatPostHandler", () => {
  it("authenticates a valid Pi token, skips BotID, and tags the request authenticated", async () => {
    const { handler, authenticate, checkBot, respond } = setup();
    const request = sameOriginGuestRequest({
      authorization: "Bearer valid-pi-token",
    });

    const response = await handler(request);

    expect(response.status).toBe(200);
    expect(authenticate).toHaveBeenCalledWith("valid-pi-token");
    expect(checkBot).not.toHaveBeenCalled();
    expect(respond).toHaveBeenCalledWith(request, { tier: "authenticated" });
  });

  it("returns 401 for an invalid token and never falls back to guest access", async () => {
    const { handler, checkBot, respond } = setup({
      authenticate: async () => ({
        ok: false,
        status: 401,
        error: "Authentication required",
      }),
    });
    const request = sameOriginGuestRequest({
      authorization: "Bearer bad-token",
    });

    const response = await handler(request);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Authentication required",
    });
    expect(checkBot).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it("returns 503 when the auth provider is unavailable and never falls back to guest access", async () => {
    const { handler, checkBot, respond } = setup({
      authenticate: async () => ({
        ok: false,
        status: 503,
        error: "Authentication provider is unavailable",
      }),
    });
    const request = sameOriginGuestRequest({
      authorization: "Bearer any-token",
    });

    const response = await handler(request);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "Authentication provider is unavailable",
    });
    expect(checkBot).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it("returns 403 for a cross-origin guest request without calling BotID or Mara", async () => {
    const { handler, checkBot, respond } = setup();
    const request = afterCrossOriginRequest();

    const response = await handler(request);

    expect(response.status).toBe(403);
    expect(checkBot).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it("returns 403 when BotID flags a guest as a bot", async () => {
    const { handler, checkBot, respond } = setup({
      checkBot: async () => ({ isBot: true }),
    });

    const response = await handler(sameOriginGuestRequest());

    expect(response.status).toBe(403);
    expect(checkBot).toHaveBeenCalledTimes(1);
    expect(respond).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when the BotID check throws", async () => {
    const { handler, checkBot, respond } = setup({
      checkBot: async () => {
        throw new Error("botid service down");
      },
    });

    const response = await handler(sameOriginGuestRequest());

    expect(response.status).toBe(503);
    expect(checkBot).toHaveBeenCalledTimes(1);
    expect(respond).not.toHaveBeenCalled();
  });

  it("returns 401 for malformed Authorization headers and never falls back to guest access", async () => {
    for (const header of ["Bearer ", "Bearer a b", "Basic abc"]) {
      const { handler, authenticate, checkBot, respond } = setup();
      const response = await handler(
        sameOriginGuestRequest({ authorization: header }),
      );

      expect(response.status, header).toBe(401);
      await expect(response.json()).resolves.toEqual({
        error: "Invalid authorization header",
      });
      expect(authenticate, header).not.toHaveBeenCalled();
      expect(checkBot, header).not.toHaveBeenCalled();
      expect(respond, header).not.toHaveBeenCalled();
    }
  });

  it("returns a guest response from Mara for a valid same-origin non-bot visitor", async () => {
    const { handler, checkBot, respond } = setup();
    const request = sameOriginGuestRequest();

    const response = await handler(request);

    expect(response.status).toBe(200);
    expect(checkBot).toHaveBeenCalledTimes(1);
    expect(respond).toHaveBeenCalledWith(request, { tier: "guest" });
  });
});

function afterCrossOriginRequest(): Request {
  return new Request(`${APP_URL}/api/ai-chat`, {
    method: "POST",
    headers: {
      origin: "https://evil.example",
      "sec-fetch-site": "cross-site",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      messages: [{ role: "user", parts: [{ type: "text", text: "Hello" }] }],
    }),
  });
}
