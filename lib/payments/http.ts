import type { NextRequest } from "next/server";

import type { Caller } from "@/lib/auth/core";
import type { HttpAuth } from "@/lib/auth/http";

import type { PaymentSettlement, Settled } from "./types";

export class PaymentHttpInputError extends Error {
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "PaymentHttpInputError";
  }
}

function requireRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new PaymentHttpInputError("Invalid request body");
  }
  return body as Record<string, unknown>;
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string {
  const raw = record[key];
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new PaymentHttpInputError(message);
  }
  return raw.trim();
}

export function parsePaymentIdBody(body: unknown): string {
  const record = requireRecord(body);
  return readRequiredString(record, "paymentId", "Payment ID is required");
}

export function parseCompletePaymentBody(body: unknown): {
  paymentId: string;
  txid?: string;
} {
  const record = requireRecord(body);
  const paymentId = readRequiredString(
    record,
    "paymentId",
    "Payment ID is required",
  );
  const rawTxid = record.txid;
  if (rawTxid === undefined || rawTxid === null) {
    return { paymentId };
  }
  if (typeof rawTxid !== "string" || rawTxid.trim().length === 0) {
    throw new PaymentHttpInputError("Invalid transaction ID");
  }
  return { paymentId, txid: rawTxid.trim() };
}

export function parseIncompletePaymentBody(body: unknown): string {
  const record = requireRecord(body);

  if (record.paymentId !== undefined) {
    return readRequiredString(record, "paymentId", "Payment ID is required");
  }

  const legacy = record.payment;
  if (
    typeof legacy === "object" &&
    legacy !== null &&
    !Array.isArray(legacy)
  ) {
    const identifier = (legacy as Record<string, unknown>).identifier;
    if (typeof identifier === "string" && identifier.trim().length > 0) {
      return identifier.trim();
    }
  }

  throw new PaymentHttpInputError("Payment ID is required");
}

/**
 * Authenticated payment route handler. Receives the Next request, the
 * authenticated caller, the route context, the parsed JSON body (undefined
 * for an empty body), and the lazily created settlement service.
 */
export type PaymentHttpHandler<Ctx, T> = (
  request: NextRequest,
  caller: Caller,
  context: Ctx,
  body: unknown,
  settlement: PaymentSettlement,
) => Promise<Settled<T>>;

/**
 * Bearer-free payment route handler (used by Pi's onIncompletePaymentFound
 * callback). Receives the request, route context, parsed body, and settlement.
 */
export type AnonymousPaymentHttpHandler<Ctx, T> = (
  request: NextRequest,
  context: Ctx,
  body: unknown,
  settlement: PaymentSettlement,
) => Promise<Settled<T>>;

async function readJsonBody(request: NextRequest): Promise<unknown> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new PaymentHttpInputError("Invalid JSON body");
  }
  if (text.trim().length === 0) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new PaymentHttpInputError("Invalid JSON body");
  }
}

async function execute<T>(task: () => Promise<Settled<T>>): Promise<Response> {
  try {
    const result = await task();
    if (result.ok) {
      const payload: Record<string, unknown> = { ...result };
      delete payload.ok;
      return Response.json({ success: true, ...payload }, { status: 200 });
    }

    const body: Record<string, unknown> = {
      success: false,
      error: result.message,
    };
    if (result.retryable !== undefined) {
      body.retryable = result.retryable;
    }
    if (result.committed !== undefined) {
      body.committed = result.committed;
    }
    return Response.json(body, { status: result.status });
  } catch (error) {
    if (error instanceof PaymentHttpInputError) {
      return Response.json(
        { success: false, error: error.message },
        { status: 400 },
      );
    }
    console.error(
      "[payments/http] Unexpected error while handling payment request",
      error,
    );
    return Response.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export function createPaymentHttp(
  getSettlement: () => PaymentSettlement,
  getHttpAuth: () => Pick<HttpAuth, "withCaller">,
): {
  withPayment<Ctx = unknown, T = unknown>(
    handler: PaymentHttpHandler<Ctx, T>,
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
  withAnonymousPayment<Ctx = unknown, T = unknown>(
    handler: AnonymousPaymentHttpHandler<Ctx, T>,
  ): (request: NextRequest, context: Ctx) => Promise<Response>;
} {
  function withPayment<Ctx = unknown, T = unknown>(
    handler: PaymentHttpHandler<Ctx, T>,
  ): (request: NextRequest, context: Ctx) => Promise<Response> {
    return (request, context) => {
      const httpAuth = getHttpAuth();
      const wrapped = httpAuth.withCaller<Ctx>(async (req, caller, ctx) =>
        execute(async () => {
          const body = await readJsonBody(req);
          const settlement = getSettlement();
          return handler(req, caller, ctx, body, settlement);
        }),
      );
      return wrapped(request, context);
    };
  }

  function withAnonymousPayment<Ctx = unknown, T = unknown>(
    handler: AnonymousPaymentHttpHandler<Ctx, T>,
  ): (request: NextRequest, context: Ctx) => Promise<Response> {
    return (request, context) =>
      execute(async () => {
        const body = await readJsonBody(request);
        const settlement = getSettlement();
        return handler(request, context, body, settlement);
      });
  }

  return { withPayment, withAnonymousPayment };
}
