"use server";

import {
  treeReportFormSchema,
  type TreeReportFormSchema,
} from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { treePolicing } from "@/lib/trees";

export async function createTreeReport(params: TreeReportFormSchema) {
  const validatedFields = treeReportFormSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { accessToken, treeId, report, milestoneId } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treePolicing.createTreeReport(auth.caller, {
    treeId,
    report,
    milestoneId,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true };
}
