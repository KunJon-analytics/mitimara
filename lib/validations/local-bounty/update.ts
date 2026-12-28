import { subDays } from "date-fns";
import { z } from "zod";

import {
  isValidBountyModeForAmount,
  localBountyModeSchema,
  SURVIVAL_ESCROW_REQUIRED_MESSAGE,
} from "./create";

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

const notInPastRefinement = (value: Date) =>
  value.getTime() >= subDays(new Date(), 1).getTime();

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
    totalBounty: z.coerce
      .number()
      .finite({ message: "Total bounty must be a finite number." })
      .min(1, {
        message: "Total bounty must be at least 1 Pi token.",
      }),
    startDate: z.coerce
      .date()
      .refine(notInPastRefinement, { message: "The past is not allowed" }),
    accessToken: z.string().min(1),
    id: z.string().min(1),
    endDate: z.coerce
      .date()
      .refine(notInPastRefinement, { message: "The past is not allowed" }),
    mode: localBountyModeSchema,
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
      message: "End date must be later than start date",
      path: ["startDate", "endDate"],
    }
  );

export type UpdateBountySchema = z.infer<typeof updateBountySchema>;

export const deleteBountySchema = z.object({
  accessToken: z.string().min(1),
  id: z.string().min(1),
});

export type DeleteBountySchema = z.infer<typeof deleteBountySchema>;
