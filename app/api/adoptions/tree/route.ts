import { createTreeAdoptionDraft } from "@/lib/adoptions";
import { withCaller } from "@/lib/auth";

type CreateTreeAdoptionBody = {
  treeId?: unknown;
  amountPi?: unknown;
  dedication?: unknown;
  isAnonymous?: unknown;
};

export const POST = withCaller(async (request, caller) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const record = body as CreateTreeAdoptionBody;

  if (typeof record.treeId !== "string" || record.treeId.trim().length === 0) {
    return Response.json({ error: "Tree ID is required" }, { status: 400 });
  }
  if (typeof record.amountPi !== "number") {
    return Response.json(
      { error: "Amount must be a number" },
      { status: 400 },
    );
  }
  if (
    record.dedication !== undefined &&
    record.dedication !== null &&
    typeof record.dedication !== "string"
  ) {
    return Response.json(
      { error: "Dedication must be text" },
      { status: 400 },
    );
  }
  if (
    record.isAnonymous !== undefined &&
    typeof record.isAnonymous !== "boolean"
  ) {
    return Response.json(
      { error: "isAnonymous must be a boolean" },
      { status: 400 },
    );
  }

  const result = await createTreeAdoptionDraft({
    adopterUserId: caller.id,
    treeId: record.treeId.trim(),
    amountPi: record.amountPi,
    dedication:
      typeof record.dedication === "string" ? record.dedication : null,
    isAnonymous: record.isAnonymous === true,
  });

  if (!result.ok) {
    return Response.json(
      { error: result.message, code: result.code },
      { status: result.status },
    );
  }

  return Response.json({
    adoptionId: result.adoptionId,
    amountPi: result.amountPi,
    potSharePi: result.potSharePi,
    escrowSharePi: result.escrowSharePi,
    metadata: {
      type: "ADOPT_TREE",
      purpose: result.adoptionId,
    },
  });
});
