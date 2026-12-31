import { env } from "@/env.mjs";
import { isStagingRuntime } from "@/lib/seo/environment";

export function GET(): Response {
  if (isStagingRuntime() || !env.INDEXNOW_API_KEY) {
    return new Response(null, { status: 404 });
  }

  return new Response(env.INDEXNOW_API_KEY, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
