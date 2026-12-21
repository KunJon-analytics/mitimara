import { v2 as cloudinary } from "cloudinary";

import { env } from "@/env.mjs";
import { withCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

cloudinary.config({
  cloud_name: env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: env.NEXT_PUBLIC_CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

export const POST = withCaller(async (request, caller) => {
  const treeId = request.nextUrl.searchParams.get("treeId");
  if (!treeId) {
    return Response.json({ error: "Tree id is required" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { paramsToSign } = body as Record<string, unknown>;
  if (
    typeof paramsToSign !== "object" ||
    paramsToSign === null ||
    Array.isArray(paramsToSign)
  ) {
    return Response.json(
      { error: "paramsToSign is required" },
      { status: 400 },
    );
  }

  const gate = await treeLifecycle.authorizeEvidenceUpload(caller, treeId);
  if (!gate.ok) {
    return Response.json({ error: gate.message }, { status: 403 });
  }

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign as Record<string, unknown>,
    env.CLOUDINARY_API_SECRET,
  );

  return Response.json({ signature });
});
