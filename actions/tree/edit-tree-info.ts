"use server";

import { editTreeInfoSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function editTreeInfo(params: unknown) {
  const validatedFields = editTreeInfoSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false, error: "Invalid Params" };
  }

  const { accessToken, treeId, additionalInfo } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.editTreeInfo(auth.caller, {
    treeId,
    additionalInfo,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, updatedTreeId: result.treeId };
}
