"use server";

import { treeVerificationSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function submitVerification(params: unknown) {
  const validatedFields = treeVerificationSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false, error: "Invalid Params" };
  }

  const { accessToken, isAuthentic, treeId, type, url, additionalInfo, code } =
    validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.submitVerification(auth.caller, {
    treeId,
    code,
    isAuthentic,
    additionalInfo,
    type,
    url,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, verificationId: result.verificationId };
}
