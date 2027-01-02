"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { groveConfig } from "@/config/rules";
import { requireCaller } from "@/lib/auth";
import { updateGroveForCaller } from "@/lib/groves";

const updateGroveActionSchema = z.object({
  accessToken: z.string().min(1),
  slug: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120).optional(),
  orgName: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  h3Coverage: z
    .array(z.string())
    .min(1)
    .max(groveConfig.maxH3Cells)
    .optional(),
  boundaryGeoJson: z.unknown().optional().nullable(),
  centerLatitude: z.number().finite().min(-90).max(90).optional(),
  centerLongitude: z.number().finite().min(-180).max(180).optional(),
  plantingTarget: z
    .number()
    .int()
    .min(groveConfig.minPlantingTarget)
    .max(groveConfig.maxPlantingTarget)
    .optional(),
  isPublicExactPin: z.boolean().optional(),
  isPublic: z.boolean().optional(),
});

export async function updateGrove(params: unknown) {
  const parsed = updateGroveActionSchema.safeParse(params);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false as const,
      error: firstIssue?.message || "Check your Grove details and try again.",
      code: "invalid_input",
    };
  }

  const { accessToken, slug, ...input } = parsed.data;
  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  try {
    const result = await updateGroveForCaller(auth.caller, slug, input);
    if (!result.success) {
      return {
        success: false as const,
        error: result.error,
        code: result.code,
      };
    }

    revalidatePath("/groves");
    revalidatePath(`/groves/${result.grove.slug}`);
    revalidatePath(`/embed/groves/${result.grove.slug}`);
    revalidatePath("/app/groves");
    revalidatePath(`/app/groves/${result.grove.slug}`);

    return {
      success: true as const,
      slug: result.grove.slug,
    };
  } catch (error) {
    console.error("Failed to update Grove:", error);
    return {
      success: false as const,
      error: "Failed to update Grove",
      code: "internal_error",
    };
  }
}
