import { adsService } from "@/lib/ads";
import { withCaller } from "@/lib/auth";

export const GET = withCaller(async (_request, caller) => {
  const status = await adsService.getDailyAdStatus(caller.id);
  return Response.json(status, { status: 200 });
});

export const POST = withCaller(async (request, caller) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 },
    );
  }

  const result = await adsService.verifyAndGrantRewardedAd(
    { id: caller.id },
    body,
  );

  if (!result.ok) {
    return Response.json(
      { ok: false, code: result.code, error: result.message },
      { status: result.status },
    );
  }

  return Response.json(result, { status: 200 });
});
