import { z } from "zod";

import { MAX_LOCAL_BOUNTY_PI, survivalEscrowConfig } from "@/config/rules";
import {
  boundaryGeoJsonInputSchema,
  selectedH3CellsSchema,
} from "./geometry";

export const localBountyModeSchema = z
  .enum(["QUICK_PLANTING", "SURVIVAL_ESCROW"])
  .optional();

export type LocalBountyModeValue =
  | "QUICK_PLANTING"
  | "SURVIVAL_ESCROW";

export const SURVIVAL_ESCROW_REQUIRED_MESSAGE = `Bounties of ${survivalEscrowConfig.defaultMinPi} Pi or more use Survival Escrow mode.`;

export function isValidBountyModeForAmount(data: {
  totalBounty: number;
  mode?: LocalBountyModeValue;
}): boolean {
  if (
    data.mode === "QUICK_PLANTING" &&
    data.totalBounty >= survivalEscrowConfig.defaultMinPi
  ) {
    return false;
  }
  return true;
}

export function resolveLocalBountyMode(
  totalBounty: number,
  requestedMode?: LocalBountyModeValue,
): LocalBountyModeValue {
  if (totalBounty >= survivalEscrowConfig.defaultMinPi) {
    return "SURVIVAL_ESCROW";
  }
  return requestedMode ?? "QUICK_PLANTING";
}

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

export const localBountyAmountSchema = z.coerce
  .number()
  .finite({ message: "Total bounty must be a finite number." })
  .min(1, {
    message: "Total bounty must be at least 1 Pi token.",
  })
  .max(MAX_LOCAL_BOUNTY_PI, {
    message: `Total bounty must be at most ${MAX_LOCAL_BOUNTY_PI} Pi.`,
  })
  .refine((value) => Number(value.toFixed(7)) === value, {
    message: "Total bounty can have at most 7 decimal places.",
  });

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * In any timezone on Earth (UTC-12 through UTC+14), today's local midnight is
 * always within (Date.now() - 24h, Date.now()], while yesterday's local midnight
 * is always >= 24h ago. Comparing against Date.now() - 24h avoids rejecting
 * "today" for non-UTC clients on a UTC server.
 */
export const notBeforeTodayRefinement = (value: Date) =>
  value.getTime() > Date.now() - MS_PER_DAY;

/**
 * Converts a client-local Date (from DatePicker) into UTC noon for the same
 * local calendar date (YYYY-MM-DDT12:00:00.000Z), so server-side UTC
 * startOfDay/endOfDay preserves the user's chosen day for both positive
 * (UTC+1..+14) and negative (UTC-1..-12) offsets without day drift.
 */
export function toUtcNoonCalendarDate(value: Date): Date {
  if (Number.isNaN(value.getTime())) return value;
  return new Date(
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0),
  );
}

/**
 * Hydrates a stored UTC timestamp (YYYY-MM-DDT00:00:00.000Z or T23:59:59.999Z)
 * into a local calendar Date for the same UTC day so DatePicker displays and
 * round-trips the exact stored calendar day without ±1 day drift in non-UTC
 * browsers.
 */
export function fromUtcCalendarDate(value: Date | string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return date;
  }
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
}

// add refine to ensure end date is not before start date (1-day drives allowed)
// and start date is not later than today

export function getCreateDefaultValues(): {
  title: string;
  description: string;
  radius: number;
  startDate: Date;
  endDate: Date;
  totalBounty: number;
  mode: "SURVIVAL_ESCROW";
  sweepEmptyTranchesToGlobal: boolean;
} {
  const now = new Date();
  return {
    title: "Enter Local Bounty Title",
    description:
      "Describe your Local Bounty, including goals, rules, and rewards.",
    radius: 0.5,
    startDate: new Date(now.getTime()),
    endDate: new Date(new Date(now.getTime()).setMonth(now.getMonth() + 1)),
    totalBounty: 100,
    mode: "SURVIVAL_ESCROW",
    sweepEmptyTranchesToGlobal: false,
  };
}

export const createDefaultValues = getCreateDefaultValues();

export const createBountySchema = z
  .object({
    accessToken: z.string().min(1),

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
    //min radius of 100m
    radius: z.coerce
      .number()
      .finite({ message: "Radius must be a finite number." })
      .min(0.1, {
        message: "Radius must be at least 0.1 km.",
      })
      .max(1000, {
        message: "Radius must be at most 1000 km.",
      }),

    startDate: z.coerce
      .date()
      .refine(notBeforeTodayRefinement, { message: "The past is not allowed" }),
    endDate: z.coerce
      .date()
      .refine(notBeforeTodayRefinement, { message: "The past is not allowed" }),

    centerLatitude: z.coerce
      .number()
      .finite({ message: "Latitude must be a finite number." })
      .min(-90)
      .max(90),
    centerLongitude: z.coerce
      .number()
      .finite({ message: "Longitude must be a finite number." })
      .min(-180)
      .max(180),
    mode: localBountyModeSchema,
    sweepEmptyTranchesToGlobal: z.boolean().optional().default(false),
    boundaryGeoJson: boundaryGeoJsonInputSchema,
    selectedH3Cells: selectedH3CellsSchema.optional(),
    groveId: z
      .preprocess(
        (value) => {
          if (typeof value === "string" && value.trim().length === 0) {
            return undefined;
          }
          return value;
        },
        z.string().trim().min(1).max(64).optional(),
      ),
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
      path: ["startDate", "endDate"], // path of error
    }
  );

export const formASchema = z.object({
  accessToken: z.string().min(1),
  centerLatitude: z.coerce
    .number()
    .finite({ message: "Latitude must be a finite number." })
    .min(-90)
    .max(90),
  centerLongitude: z.coerce
    .number()
    .finite({ message: "Longitude must be a finite number." })
    .min(-180)
    .max(180),
  radius: z.coerce
    .number()
    .finite({ message: "Radius must be a finite number." })
    .min(0.1, {
      message: "Radius must be at least 0.1 km.",
    })
    .max(1000, {
      message: "Radius must be at most 1000 km.",
    }),
});

export const formBSchema = z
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
    endDate: z.coerce
      .date()
      .refine(notBeforeTodayRefinement, { message: "The past is not allowed" }),
    mode: localBountyModeSchema,
    sweepEmptyTranchesToGlobal: z.boolean().optional().default(false),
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

export type CreateBountyInput = z.input<typeof createBountySchema>;
export type CreateBountySchema = z.infer<typeof createBountySchema>;

export const formSteps = ["location", "information", "summary"] as const;

export type FormStep = (typeof formSteps)[number];

export const formTabs: Record<FormStep, { title: string }> = {
  information: { title: "Information" },
  location: { title: "Location" },
  summary: { title: "Summary" },
};
