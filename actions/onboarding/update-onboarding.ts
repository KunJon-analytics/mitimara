"use server";

import * as z from "zod";

import { requireCaller } from "@/lib/auth";
import {
  dismissRoleRouter,
  dismissStarterChecklist,
  markOnboardingExplored,
  markOnboardingProofShared,
  reopenRoleRouter,
  setOnboardingRole,
} from "@/lib/onboarding/store";
import { prisma } from "@/lib/prisma";
import {
  onboardingActionSchema,
  selectOnboardingRoleActionSchema,
} from "@/lib/validations/onboarding";

const INVALID_PARAMS = { success: false as const, error: "Invalid params" };

const onboardingUpdateIntents = [
  "dismiss_role_router",
  "reopen_role_router",
] as const;

const updateOnboardingActionSchema = z.object({
  intent: z.enum(onboardingUpdateIntents),
  accessToken: z.string().min(1).optional(),
});

function normalizeOptionalInput(input: unknown): unknown {
  if (typeof input === "string") {
    return { accessToken: input };
  }
  return input ?? {};
}

export async function selectOnboardingRoleAction(input: unknown) {
  const validated = selectOnboardingRoleActionSchema.safeParse(input);
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const onboardingState = await setOnboardingRole(
    prisma,
    auth.caller.id,
    validated.data.role,
  );
  return { success: true as const, onboardingState };
}

export async function markOnboardingExploredAction(input?: unknown) {
  const validated = onboardingActionSchema.safeParse(
    normalizeOptionalInput(input),
  );
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const onboardingState = await markOnboardingExplored(
    prisma,
    auth.caller.id,
  );
  return { success: true as const, onboardingState };
}

export async function markOnboardingProofSharedAction(input?: unknown) {
  const validated = onboardingActionSchema.safeParse(
    normalizeOptionalInput(input),
  );
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const onboardingState = await markOnboardingProofShared(
    prisma,
    auth.caller.id,
  );
  return { success: true as const, onboardingState };
}

export async function dismissStarterChecklistAction(input?: unknown) {
  const validated = onboardingActionSchema.safeParse(
    normalizeOptionalInput(input),
  );
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await dismissStarterChecklist(prisma, auth.caller.id);
  return {
    success: true as const,
    starterChecklistDismissedAt: result.starterChecklistDismissedAt,
  };
}

export async function updateOnboardingAction(input?: unknown) {
  const validated = updateOnboardingActionSchema.safeParse(
    normalizeOptionalInput(input),
  );
  if (!validated.success) {
    return INVALID_PARAMS;
  }

  const auth = await requireCaller(validated.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  switch (validated.data.intent) {
    case "dismiss_role_router": {
      const onboardingState = await dismissRoleRouter(
        prisma,
        auth.caller.id,
      );
      return { success: true as const, onboardingState };
    }
    case "reopen_role_router": {
      const onboardingState = await reopenRoleRouter(prisma, auth.caller.id);
      return { success: true as const, onboardingState };
    }
  }
}
