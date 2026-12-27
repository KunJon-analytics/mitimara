import { withCaller } from "@/lib/auth";
import { mediaStorage } from "@/lib/media";
import { treeLifecycle } from "@/lib/trees";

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

  const purposeParam = request.nextUrl.searchParams.get("purpose");
  if (
    purposeParam !== null &&
    purposeParam !== "" &&
    purposeParam !== "evidence" &&
    purposeParam !== "verification"
  ) {
    return Response.json({ error: "Invalid upload purpose" }, { status: 400 });
  }
  const purpose = purposeParam === "verification" ? "verification" : "evidence";

  const gate =
    purpose === "verification"
      ? await treeLifecycle.authorizeVerificationUpload(caller, treeId)
      : await treeLifecycle.authorizeEvidenceUpload(caller, treeId);
  if (!gate.ok) {
    return Response.json({ error: gate.message }, { status: gate.status });
  }

  const signed = await mediaStorage.signTreeEvidenceUpload({
    treeId,
    paramsToSign: paramsToSign as Record<string, unknown>,
    purpose,
  });
  if (!signed.ok) {
    return Response.json({ error: signed.message }, { status: signed.status });
  }

  return Response.json({ signature: signed.signature });
});
