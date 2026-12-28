import { isAllowedPublicOrigin } from "./rules";
import type { MaraRespondOptions } from "./types";

export type AiChatAuthResult =
  | Readonly<{ ok: true }>
  | Readonly<{
      ok: false;
      status: number;
      error: string;
    }>;

export type AiChatRouteDeps = Readonly<{
  appUrl: string;
  extractToken: (request: Request) => string | null;
  authenticate: (token: string) => Promise<AiChatAuthResult>;
  checkBot: () => Promise<Readonly<{ isBot: boolean }>>;
  respond: (
    request: Request,
    options?: MaraRespondOptions,
  ) => Promise<Response>;
}>;

export function createAiChatPostHandler(
  deps: AiChatRouteDeps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const token = deps.extractToken(request);

    if (token === null) {
      const rawAuthHeader = request.headers.get("authorization");
      if (rawAuthHeader !== null && rawAuthHeader.trim().length > 0) {
        return Response.json(
          { error: "Invalid authorization header" },
          { status: 401 },
        );
      }
    }

    if (token !== null) {
      let auth: AiChatAuthResult;
      try {
        auth = await deps.authenticate(token);
      } catch {
        return Response.json(
          { error: "Authentication is temporarily unavailable" },
          { status: 503 },
        );
      }
      if (!auth.ok) {
        return Response.json(
          { error: auth.error },
          { status: auth.status },
        );
      }
      return deps.respond(request, { tier: "authenticated" });
    }

    if (!isAllowedPublicOrigin(request, deps.appUrl)) {
      return Response.json(
        { error: "Cross-origin requests are not allowed" },
        { status: 403 },
      );
    }

    let bot: Readonly<{ isBot: boolean }>;
    try {
      bot = await deps.checkBot();
    } catch {
      return Response.json(
        { error: "Bot protection is temporarily unavailable" },
        { status: 503 },
      );
    }
    if (bot.isBot) {
      return Response.json(
        { error: "Automated requests are not allowed" },
        { status: 403 },
      );
    }

    return deps.respond(request, { tier: "guest" });
  };
}
