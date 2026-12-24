import { maraAssistant } from "@/lib/ai";
import { withCaller } from "@/lib/auth";

export const POST = withCaller(async (req) => maraAssistant.respond(req));
