"use server";

import { revalidatePath } from "next/cache";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { updateTreeLocationPrivacySchema } from "@/lib/validations/tree";

export async function updateTreeLocationPrivacy(params: unknown) {
  const validatedFields = updateTreeLocationPrivacySchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false, error: "Invalid params!" };
  }

  const { accessToken, treeId, isPublicExactPin } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.updateLocationPrivacy(auth.caller, {
    treeId,
    isPublicExactPin,
  });

  if (!result.ok) {
    return { success: false, error: result.message, status: result.status };
  }

  revalidatePath("/");
  revalidatePath("/trees");
  revalidatePath(`/trees/${treeId}`);
  revalidatePath(`/app/tree/${treeId}`);

  return {
    success: true,
    treeId: result.treeId,
    isPublicExactPin: result.isPublicExactPin,
  };
}
