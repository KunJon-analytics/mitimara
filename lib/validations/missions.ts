import * as z from "zod";

export const verificationMissionsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const verificationMissionSchema = z.object({
  h3Res7: z.string().min(1),
  zoneCode: z.string().min(1),
  pendingPlantingCount: z.number().int().nonnegative(),
  pendingSurvivalCount: z.number().int().nonnegative(),
  totalPending: z.number().int().nonnegative(),
  nearestDistanceMeters: z.number().int().nonnegative(),
  nextStageLabel: z.enum([
    "1-Year Survival",
    "90-Day Survival",
    "Day-0 Planting",
  ]),
});

export const verificationMissionsResponseSchema = z.object({
  eligible: z.boolean(),
  restrictionReason: z.enum(["restricted_tier"]).nullable().optional(),
  missions: z.array(verificationMissionSchema),
  totalPendingTrees: z.number().int().nonnegative(),
});

export type VerificationMissionPayload = z.infer<
  typeof verificationMissionSchema
>;
export type VerificationMissionsResponse = z.infer<
  typeof verificationMissionsResponseSchema
>;
