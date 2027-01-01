"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { skipNearbyTreeSchema } from "@/lib/validations/tree";

export async function skipNearbyTree(params: unknown) {
  const validatedFields = skipNearbyTreeSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid params!" };
  }

  const { accessToken, treeId, reason } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.skipNearbyTree(auth.caller, {
    treeId,
    reason,
  });

  if (!result.ok) {
    return {
      success: false as const,
      error: result.message,
      status: result.status,
    };
  }

  return {
    success: true as const,
    treeId: result.treeId,
  };
}
