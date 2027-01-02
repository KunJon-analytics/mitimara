"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { groveConfig } from "@/config/rules";
import { requireCaller } from "@/lib/auth";
import { createGroveForCaller } from "@/lib/groves";

const createGroveActionSchema = z.object({
  accessToken: z.string().min(1),
  slug: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(120),
  orgName: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  h3Coverage: z
    .array(z.string())
    .min(1)
    .max(groveConfig.maxH3Cells),
  boundaryGeoJson: z.unknown().optional().nullable(),
  centerLatitude: z.number().finite().min(-90).max(90),
  centerLongitude: z.number().finite().min(-180).max(180),
  plantingTarget: z
    .number()
    .int()
    .min(groveConfig.minPlantingTarget)
    .max(groveConfig.maxPlantingTarget),
  isPublicExactPin: z.boolean().optional(),
  isPublic: z.boolean().optional(),
});

export async function createGrove(params: unknown) {
  const parsed = createGroveActionSchema.safeParse(params);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false as const,
      error: firstIssue?.message || "Check your Grove details and try again.",
      code: "invalid_input",
    };
  }

  const { accessToken, ...input } = parsed.data;
  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  try {
    const result = await createGroveForCaller(auth.caller, input);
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
      groveId: result.grove.id,
      slug: result.grove.slug,
    };
  } catch (error) {
    console.error("Failed to create Grove:", error);
    return {
      success: false as const,
      error: "Failed to create Grove",
      code: "internal_error",
    };
  }
}
