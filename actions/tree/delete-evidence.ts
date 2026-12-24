"use server";

import { deleteEvidenceSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function deleteTreeEvidence(params: unknown) {
  const validatedFields = deleteEvidenceSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { accessToken, evidenceId } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.deleteTreeEvidence(auth.caller, {
    evidenceId,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, evidenceId: result.evidenceId };
}
