import { z } from "zod";

import {
  isValidBountyModeForAmount,
  localBountyAmountSchema,
  localBountyModeSchema,
  notBeforeTodayRefinement,
  SURVIVAL_ESCROW_REQUIRED_MESSAGE,
} from "./create";
import {
  boundaryGeoJsonInputSchema,
  selectedH3CellsSchema,
} from "./geometry";

const optionalDescriptionSchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim().length === 0) {
      return undefined;
    }
    return value;
  },
  z
    .string()
    .trim()
    .min(3, { message: "Description must be at least 3 characters." })
    .max(200, { message: "Description must be at most 200 characters." })
    .optional(),
);

export const updateBountySchema = z
  .object({
    title: z
      .string()
      .min(3, {
        message: "Title must be at least 3 characters.",
      })
      .max(60, {
        message: "Title must be at most 60 characters.",
      }),
    description: optionalDescriptionSchema,
    totalBounty: localBountyAmountSchema,
    startDate: z.coerce
      .date()
      .refine(notBeforeTodayRefinement, { message: "The past is not allowed" }),
    accessToken: z.string().min(1),
    id: z.string().min(1),
    endDate: z.coerce
      .date()
      .refine(notBeforeTodayRefinement, { message: "The past is not allowed" }),
    mode: localBountyModeSchema,
    radius: z.coerce
      .number()
      .finite({ message: "Radius must be a finite number." })
      .min(0.1, { message: "Radius must be at least 0.1 km." })
      .max(1000, { message: "Radius must be at most 1000 km." })
      .optional(),
    centerLatitude: z.coerce
      .number()
      .finite({ message: "Latitude must be a finite number." })
      .min(-90)
      .max(90)
      .optional(),
    centerLongitude: z.coerce
      .number()
      .finite({ message: "Longitude must be a finite number." })
      .min(-180)
      .max(180)
      .optional(),
    boundaryGeoJson: boundaryGeoJsonInputSchema,
    selectedH3Cells: selectedH3CellsSchema.optional(),
  })
  .refine((data) => isValidBountyModeForAmount(data), {
    message: SURVIVAL_ESCROW_REQUIRED_MESSAGE,
    path: ["mode"],
  })
  .refine(
    (data) => {
      if (data.endDate.getTime() < data.startDate.getTime()) {
        return false;
      } else {
        return true;
      }
    },
    {
      message: "End date cannot be before start date",
      path: ["startDate", "endDate"],
    }
  );

export type UpdateBountySchema = z.infer<typeof updateBountySchema>;

export const deleteBountySchema = z.object({
  accessToken: z.string().min(1),
  id: z.string().min(1),
});

export type DeleteBountySchema = z.infer<typeof deleteBountySchema>;
