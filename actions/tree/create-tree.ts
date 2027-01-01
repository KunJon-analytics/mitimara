"use server";

import { createTreeSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function createTree(params: unknown) {
  const validatedFields = createTreeSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const {
    accessToken,
    latitude,
    longitude,
    localBountyId,
    speciesName,
    isPublicExactPin,
  } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.createTree(auth.caller, {
    latitude,
    longitude,
    localBountyId,
    speciesName,
    isPublicExactPin,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, treeId: result.treeId };
}
