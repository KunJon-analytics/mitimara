import { checkBotId } from "botid/server";

import { env } from "@/env.mjs";
import { maraAssistant } from "@/lib/ai";
import { createAiChatPostHandler } from "@/lib/ai/chat-route";
import { extractBearerToken, requireCaller } from "@/lib/auth";

export const POST = createAiChatPostHandler({
  appUrl: env.NEXT_PUBLIC_APP_URL,
  extractToken: extractBearerToken,
  authenticate: async (token) => {
    const auth = await requireCaller(token);
    if (auth.ok) return { ok: true };
    return {
      ok: false,
      status: auth.result.status ?? 500,
      error: auth.result.error,
    };
  },
  checkBot: () => checkBotId(),
  respond: (req, options) => maraAssistant.respond(req, options),
});
