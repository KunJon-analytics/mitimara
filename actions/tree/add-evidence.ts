"use server";

import { treeEvidenceSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function addTreeEvidence(params: unknown) {
  const validatedFields = treeEvidenceSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { accessToken, url, treeId, type, handle } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.addTreeEvidence(auth.caller, {
    treeId,
    url,
    type,
    handle,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, treeId: result.treeId, evidenceId: result.evidenceId };
}
