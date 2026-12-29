import type { NextRequest } from "next/server";

import { STARTER_POINTS } from "@/config/rules";
import { env } from "@/env.mjs";
import { inngest } from "@/inngest/client";
import { prisma } from "@/lib/prisma";
import {
  createHmacSessionTokenCodec,
  deriveSessionSigningSecret,
} from "./session-token";

import {
  createActionAuth,
  type ActionAuth,
  type ActionAuthFailure,
} from "./action";
import {
  createInngestAuthEvents,
  createPiPlatformIdentity,
  createPrismaUserStore,
} from "./adapters";
import {
  createCallerAuth,
  EMPTY_SESSION,
  parseAdminUsernames,
  type AdminCaller,
  type Caller,
  type CallerAuth,
  type Session,
} from "./core";
import {
  createHttpAuth,
  extractBearerToken,
  type HttpAuth,
  type SessionHandlers,
} from "./http";

export { EMPTY_SESSION, extractBearerToken };
export type { AdminCaller, Caller, Session };

let cachedAuth: CallerAuth | undefined;
let cachedHttpAuth: HttpAuth | undefined;
let cachedActionAuth: ActionAuth | undefined;

function getAuth(): CallerAuth {
  if (!cachedAuth) {
    cachedAuth = createCallerAuth({
      piIdentity: createPiPlatformIdentity({
        baseUrl: env.PI_PLATFORM_API_URL,
      }),
      sessionTokens: createHmacSessionTokenCodec({
        secret: deriveSessionSigningSecret(env.AUTH_SESSION_SECRET, [
          env.PI_API_KEY,
          env.PI_VALIDATION_KEY,
        ]),
      }),
      userStore: createPrismaUserStore(prisma.user),
      events: createInngestAuthEvents(inngest),
      adminUsernames: parseAdminUsernames(env.ADMIN_USERNAMES),
      starterPoints: STARTER_POINTS,
      onEventError: (error, context) => {
        console.error(
          `[auth] Failed to emit ${context.event} for user ${context.userId}`,
          error,
        );
      },
    });
  }
  return cachedAuth;
}

function getHttpAuth(): HttpAuth {
  if (!cachedHttpAuth) {
    cachedHttpAuth = createHttpAuth(getAuth());
  }
  return cachedHttpAuth;
}

function getActionAuth(): ActionAuth {
  if (!cachedActionAuth) {
    cachedActionAuth = createActionAuth(getAuth());
  }
  return cachedActionAuth;
}

export function withCaller<Ctx = unknown>(
  handler: (
    request: NextRequest,
    caller: AdminCaller,
    context: Ctx,
  ) => Promise<Response>,
  options: { readonly requireAdmin: true },
): (request: NextRequest, context: Ctx) => Promise<Response>;
export function withCaller<Ctx = unknown>(
  handler: (
    request: NextRequest,
    caller: Caller,
    context: Ctx,
  ) => Promise<Response>,
  options?: { readonly requireAdmin?: false },
): (request: NextRequest, context: Ctx) => Promise<Response>;
export function withCaller<Ctx = unknown>(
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

  return (request, context) => {
    const httpAuth = getHttpAuth();
    if (options?.requireAdmin === true) {
      return httpAuth.withCaller(invoke, { requireAdmin: true })(
        request,
        context,
      );
    }
    return httpAuth.withCaller(invoke)(request, context);
  };
}

export function createSessionHandlers(options?: {
  readonly afterLogin?: () => void | Promise<void>;
}): SessionHandlers {
  let handlers: SessionHandlers | undefined;
  const resolveHandlers = (): SessionHandlers =>
    (handlers ??= getHttpAuth().createSessionHandlers(options));

  return {
    GET: (request) => resolveHandlers().GET(request),
    POST: (request) => resolveHandlers().POST(request),
  };
}

export function requireCaller(
  accessToken: string | null | undefined,
  options: { readonly requireAdmin: true },
): Promise<
  | { readonly ok: true; readonly caller: AdminCaller }
  | { readonly ok: false; readonly result: ActionAuthFailure }
>;
export function requireCaller(
  accessToken: string | null | undefined,
  options?: { readonly requireAdmin?: false },
): Promise<
  | { readonly ok: true; readonly caller: Caller }
  | { readonly ok: false; readonly result: ActionAuthFailure }
>;
export async function requireCaller(
  accessToken: string | null | undefined,
  options?: { readonly requireAdmin?: boolean },
): Promise<
  | { readonly ok: true; readonly caller: Caller }
  | { readonly ok: false; readonly result: ActionAuthFailure }
> {
  const actionAuth = getActionAuth();
  if (options?.requireAdmin === true) {
    return actionAuth.requireCaller(accessToken, { requireAdmin: true });
  }
  return actionAuth.requireCaller(accessToken);
}
