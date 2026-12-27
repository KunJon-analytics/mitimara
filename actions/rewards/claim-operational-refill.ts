"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";

export async function claimOperationalRefill(accessToken: string) {
  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.claimOperationalRefill(auth.caller);
  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, points: result.points };
}
