"use server";

import { requireCaller } from "@/lib/auth";
import {
  resolutionFormSchema,
  type ResolutionFormValues,
} from "@/lib/validations/tree";
import { treePolicing } from "@/lib/trees";

export async function resolveReport(params: ResolutionFormValues) {
  const validatedFields = resolutionFormSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params", success: false };
  }

  const { accessToken, reportId, resolution, notes } = validatedFields.data;

  const auth = await requireCaller(accessToken, { requireAdmin: true });
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treePolicing.resolveReport(auth.caller, {
    reportId,
    resolution,
    notes,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true };
}
