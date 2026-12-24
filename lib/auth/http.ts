import type { NextRequest } from "next/server";

import type {
  AdminCaller,
  AuthFailure,
  Caller,
  CallerAuth,
  NonAdminAuthFailure,
} from "./core";
import { EMPTY_SESSION } from "./core";

export type SessionHandlers = {
  GET(request: NextRequest): Promise<Response>;
  POST(request: NextRequest): Promise<Response>;
};

export type HttpAuth = {
  withCaller<Ctx = unknown>(
    handler: (
      request: NextRequest,
      caller: AdminCaller,
      context: Ctx,
    ) => Promise<Response>,
    options: { readonly requireAdmin: true },
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
  withCaller<Ctx = unknown>(
    handler: (
      request: NextRequest,
      caller: Caller,
      context: Ctx,
    ) => Promise<Response>,
    options?: { readonly requireAdmin?: false },
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
  createSessionHandlers(options?: {
    readonly afterLogin?: () => void | Promise<void>;
  }): SessionHandlers;
};

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function failureResponse(failure: AuthFailure | NonAdminAuthFailure): Response {
  return Response.json({ error: failure.message }, { status: failure.status });
}

function internalErrorResponse(): Response {
  return Response.json({ error: "Internal server error" }, { status: 500 });
}

export function createHttpAuth(auth: CallerAuth): HttpAuth {
  function withCaller<Ctx = unknown>(
    handler: (
      request: NextRequest,
      caller: AdminCaller,
      context: Ctx,
    ) => Promise<Response>,
    options: { readonly requireAdmin: true },
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
  function withCaller<Ctx = unknown>(
    handler: (
      request: NextRequest,
      caller: Caller,
      context: Ctx,
    ) => Promise<Response>,
    options?: { readonly requireAdmin?: false },
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
  function withCaller<Ctx = unknown>(
    handler: (
      request: NextRequest,
      caller: never,
      context: Ctx,
    ) => Promise<Response>,
    options?: { readonly requireAdmin?: boolean },
  ): (request: NextRequest, context: Ctx) => Promise<Response> {
    const invoke = handler as (
      request: NextRequest,
      caller: Caller,
      context: Ctx,
    ) => Promise<Response>;

    return async (request, context) => {
      try {
        const accessToken = extractBearerToken(request);
        const result =
          options?.requireAdmin === true
            ? await auth.authenticate(accessToken, { requireAdmin: true })
            : await auth.authenticate(accessToken);
        if (!result.ok) {
          return failureResponse(result);
        }
        return await invoke(request, result.caller, context);
      } catch (error) {
        console.error(
          "[auth/http] Unexpected error while handling request",
          error,
        );
        return internalErrorResponse();
      }
    };
  }

  function createSessionHandlers(options?: {
    readonly afterLogin?: () => void | Promise<void>;
  }): SessionHandlers {
    async function GET(request: NextRequest): Promise<Response> {
      const accessToken = extractBearerToken(request);
      if (!accessToken) {
        return Response.json(EMPTY_SESSION);
      }

      try {
        const result = await auth.authenticate(accessToken);
        if (!result.ok) {
          if (result.failure === "provider_unavailable") {
            return failureResponse(result);
          }
          return Response.json(EMPTY_SESSION);
        }
        return Response.json(result.session);
      } catch (error) {
        console.error(
          "[auth/http] Unexpected error while loading session",
          error,
        );
        return internalErrorResponse();
      }
    }

    async function POST(request: NextRequest): Promise<Response> {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return Response.json({ error: "Invalid request body" }, { status: 400 });
      }

      const record = body as Record<string, unknown>;
      const rawAccessToken = record.accessToken;
      if (
        typeof rawAccessToken !== "string" ||
        rawAccessToken.trim().length === 0
      ) {
        return Response.json(
          { error: "Access token is required" },
          { status: 400 },
        );
      }
      const referral =
        typeof record.referral === "string" ? record.referral : undefined;

      try {
        const result = await auth.signIn({
          accessToken: rawAccessToken,
          ...(referral !== undefined ? { referral } : {}),
        });
        if (!result.ok) {
          return failureResponse(result);
        }

        if (options?.afterLogin) {
          try {
            await options.afterLogin();
          } catch (error) {
            console.error("[auth/http] afterLogin callback failed", error);
          }
        }

        return Response.json(result.session);
      } catch (error) {
        console.error("[auth/http] Unexpected error while signing in", error);
        return internalErrorResponse();
      }
    }

    return { GET, POST };
  }

  return { withCaller, createSessionHandlers };
}
