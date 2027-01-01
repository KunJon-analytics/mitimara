"use server";

import { requireCaller } from "@/lib/auth";
import {
  markAllNotificationsRead,
  markNotificationRead,
  updatePiNotificationsPreference,
} from "@/lib/notifications/store";
import { prisma } from "@/lib/prisma";
import {
  markAllNotificationsReadActionSchema,
  markNotificationReadActionSchema,
  setPiNotificationsEnabledActionSchema,
} from "@/lib/validations/notifications";

const INVALID_PARAMS = { success: false as const, error: "Invalid params" };

export async function markNotificationReadAction(input: unknown) {
  const validated = markNotificationReadActionSchema.safeParse(input);
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await markNotificationRead(
    prisma,
    auth.caller.id,
    validated.data.notificationId,
  );
  return { success: true as const, count: result.count };
}

export async function markAllNotificationsReadAction(input?: unknown) {
  const normalized =
    typeof input === "string"
      ? { accessToken: input }
      : (input ?? {});
  const validated = markAllNotificationsReadActionSchema.safeParse(normalized);
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await markAllNotificationsRead(prisma, auth.caller.id);
  return { success: true as const, count: result.count };
}

export async function setPiNotificationsEnabledAction(input: unknown) {
  const validated = setPiNotificationsEnabledActionSchema.safeParse(input);
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await updatePiNotificationsPreference(
    prisma,
    auth.caller.id,
    validated.data.enabled,
  );
  return {
    success: true as const,
    enabled: result.piNotificationsEnabled,
  };
}
