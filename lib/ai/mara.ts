import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";

import {
  assembleRetrievedContext,
  buildMaraSystemPrompt,
  buildRetrievalQuery,
  DEFAULT_MARA_POLICY,
  GUEST_MARA_POLICY,
  parseAndNormalizeMaraBody,
} from "./rules";
import type {
  MaraAccessTier,
  MaraAssistant,
  MaraDeps,
  MaraFailureCode,
  MaraPolicy,
  MaraRespondOptions,
} from "./types";

const RESPONSE_HEADERS = {
  "content-type": "application/json",
} as const;

function jsonResponse(
  body: Readonly<Record<string, unknown>>,
  status: number,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: RESPONSE_HEADERS,
  });
}

type BoundedReadResult =
  | Readonly<{ ok: true; text: string }>
  | Readonly<{ ok: false; code: MaraFailureCode }>;

async function readBoundedRequestBody(
  request: Request,
  maxPayloadBytes: number,
): Promise<BoundedReadResult> {
  if (request.body === null) {
    return { ok: false, code: "invalid_body" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (totalBytes + value.byteLength > maxPayloadBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancellation failures; the body is already over the cap.
        }
        return { ok: false, code: "payload_too_large" };
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } catch {
    return { ok: false, code: "invalid_body" };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(combined) };
}

function failureMessage(code: MaraFailureCode): string {
  switch (code) {
    case "payload_too_large":
      return "Request body is too large";
    case "invalid_body":
      return "Invalid request body";
    default:
      return "Invalid request body";
  }
}

export function createMaraAssistant(deps: MaraDeps): MaraAssistant {
  function resolveTierPolicy(tier: MaraAccessTier | undefined): MaraPolicy {
    const base = tier === "guest" ? GUEST_MARA_POLICY : DEFAULT_MARA_POLICY;
    return deps.policy ? { ...base, ...deps.policy } : base;
  }

  return {
    async respond(
      request: Request,
      options?: MaraRespondOptions,
    ): Promise<Response> {
      const policy = resolveTierPolicy(options?.tier);
      const bounded = await readBoundedRequestBody(
        request,
        policy.maxPayloadBytes,
      );

      if (!bounded.ok) {
        return jsonResponse(
          { error: failureMessage(bounded.code) },
          400,
        );
      }

      const parsed = parseAndNormalizeMaraBody(bounded.text, policy);
      if (!parsed.ok) {
        return jsonResponse({ error: parsed.message }, 400);
      }

      const query = buildRetrievalQuery(parsed.messages, policy);

      let matches;
      try {
        matches = await deps.retriever.retrieve(query);
      } catch {
        return jsonResponse(
          { error: "Knowledge base is temporarily unavailable" },
          503,
        );
      }

      const context = assembleRetrievedContext(matches, policy);
      const modelMessages = await convertToModelMessages(parsed.messages);

      const result = streamText({
        model: deps.model,
        instructions: buildMaraSystemPrompt(context),
        messages: modelMessages,
        maxOutputTokens: policy.maxOutputTokens,
      });

      return createUIMessageStreamResponse({
        stream: toUIMessageStream({ stream: result.stream }),
      });
    },
  };
}
