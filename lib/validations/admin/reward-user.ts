import * as z from "zod";

import {
  MAX_ADMIN_ECOSYSTEM_ADJUSTMENT,
  MAX_ADMIN_POLICING_ADJUSTMENT,
} from "@/config/rules";

export const rewardUserSchema = z
  .object({
    pointType: z.enum(["ecosystem", "policing"], {
      error: "You must select a point type",
    }),
    action: z.enum(["reward", "penalize"], {
      error: "You must select an action",
    }),
    amount: z.coerce
      .number({
        error: "Amount must be a number",
      })
      .int({
        message: "Amount must be integer",
      })
      .positive({
        message: "Amount must be positive",
      }),
    reason: z.string().min(10, {
      message: "Reason must be at least 10 characters",
    }),
  })
  .superRefine((data, ctx) => {
    const max =
      data.pointType === "ecosystem"
        ? MAX_ADMIN_ECOSYSTEM_ADJUSTMENT
        : MAX_ADMIN_POLICING_ADJUSTMENT;
    if (data.amount > max) {
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: `Amount must be at most ${max} for ${data.pointType} points`,
      });
    }
  });

export const rewardUserParams = rewardUserSchema.extend({
  accessToken: z.string().min(1, {
    message: "User must be authenticated",
  }),
  userId: z.string().min(1, {
    message: "User ID must be provided",
  }),
});

export type RewardUserValues = z.infer<typeof rewardUserSchema>;

export type RewardUserParams = z.infer<typeof rewardUserParams>;
