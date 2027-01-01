import * as z from "zod";

import { onboardingRoleSchema } from "@/lib/onboarding/state";

const accessTokenSchema = z.string().min(1).optional();

export const selectOnboardingRoleActionSchema = z.object({
  role: onboardingRoleSchema,
  accessToken: accessTokenSchema,
});

export const onboardingActionSchema = z.object({
  accessToken: accessTokenSchema,
});

export type SelectOnboardingRoleActionInput = z.infer<
  typeof selectOnboardingRoleActionSchema
>;
