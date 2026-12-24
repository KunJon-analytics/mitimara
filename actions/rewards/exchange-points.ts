"use server";

import { requireCaller } from "@/lib/auth";
import { initiatePointsExchange } from "@/lib/payments";

export async function exchangePoints(accessToken: string) {
  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await initiatePointsExchange(auth.caller);
  if (!result.ok) {
    return { success: false, error: result.message };
  }

  return { success: true, exchangeId: result.exchangeId };
}
