"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireCaller } from "@/lib/auth";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";
import {
  RewardUserParams,
  rewardUserParams,
} from "@/lib/validations/admin/reward-user";

type RewardUserOutcome =
  | { success: true }
  | { success: false; error: string };

export async function rewardUser(params: RewardUserParams) {
  const validatedFields = rewardUserParams.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params", success: false };
  }

  const { accessToken, ...input } = validatedFields.data;

  const auth = await requireCaller(accessToken, { requireAdmin: true });
  if (!auth.ok) {
    return auth.result;
  }

  try {
    const outcome = await withSerializableRetry<RewardUserOutcome>(() =>
      prisma.$transaction(
        async (tx): Promise<RewardUserOutcome> => {
          const user = await tx.user.findUnique({
            where: { id: input.userId },
            select: { points: true, policingPoints: true, id: true },
          });

          if (!user) {
            return { success: false, error: "User not found" };
          }

          const pointsChange =
            input.action === "reward" ? input.amount : -input.amount;
          const oldValue =
            input.pointType === "ecosystem"
              ? user.points
              : user.policingPoints;
          const newValue = Math.max(0, oldValue + pointsChange);

          if (input.pointType === "ecosystem") {
            await tx.user.update({
              where: { id: input.userId },
              data: { points: newValue },
            });
          } else {
            await tx.user.update({
              where: { id: input.userId },
              data: { policingPoints: newValue },
            });
          }

          const actualDelta = newValue - oldValue;
          const appliedAmount = Math.abs(actualDelta);
          const clamped = appliedAmount !== input.amount;
          const action = clamped
            ? `${input.action}_${appliedAmount}_${input.pointType}_points_for_${user.id} (requested ${input.amount})`
            : `${input.action}_${appliedAmount}_${input.pointType}_points_for_${user.id}`;

          await tx.adminLogAction.create({
            data: {
              action,
              reason: input.reason,
              admin: auth.caller.username,
            },
          });

          return { success: true };
        },
        { isolationLevel: "Serializable" },
      ),
    );

    if (!outcome.success) {
      return outcome;
    }

    revalidatePath(`/app/admin/users/${input.userId}/reward`);

    return { success: true };
  } catch (error) {
    console.error("Error rewarding user:", error);
    return { success: false, error: "Failed to update user points" };
  }
}
