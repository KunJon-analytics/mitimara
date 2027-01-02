import { createHexAdoptionDraft } from "@/lib/adoptions";
import { withCaller } from "@/lib/auth";

type CreateHexAdoptionBody = {
  h3Res8?: unknown;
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
  const record = body as CreateHexAdoptionBody;

  if (typeof record.h3Res8 !== "string" || record.h3Res8.trim().length === 0) {
    return Response.json({ error: "H3 cell is required" }, { status: 400 });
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

  const result = await createHexAdoptionDraft({
    adopterUserId: caller.id,
    h3Res8: record.h3Res8.trim(),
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
    metadata: {
      type: "ADOPT_HEX",
      purpose: result.adoptionId,
    },
  });
});
