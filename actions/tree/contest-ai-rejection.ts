"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { contestAiRejectionSchema } from "@/lib/validations/tree";

export async function contestAiRejection(params: unknown) {
  const validatedFields = contestAiRejectionSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const { accessToken, milestoneId, reason } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.contestAiRejection(auth.caller, {
    milestoneId,
    reason,
  });

  if (!result.ok) {
    return { success: false as const, error: result.message };
  }

  return { success: true as const, milestoneId: result.milestoneId };
}
