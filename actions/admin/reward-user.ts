"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireCaller } from "@/lib/auth";
import {
  RewardUserParams,
  rewardUserParams,
} from "@/lib/validations/admin/reward-user";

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
    // Get the user
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { points: true, policingPoints: true, id: true },
    });

    if (!user) {
      return { success: false, error: "User not found" };
    }

    // Calculate the new points value
    const pointsChange =
      input.action === "reward" ? input.amount : -input.amount;

    // Update the user's points
    if (input.pointType === "ecosystem") {
      // Ensure points don't go below 0
      const newPoints = Math.max(0, user.points + pointsChange);

      await prisma.user.update({
        where: { id: input.userId },
        data: { points: newPoints },
      });
    } else {
      // Ensure policing points don't go below 0
      const newPolicingPoints = Math.max(0, user.policingPoints + pointsChange);

      await prisma.user.update({
        where: { id: input.userId },
        data: { policingPoints: newPolicingPoints },
      });
    }

    // Log the action in an audit log (you might want to create a model for this)
    await prisma.adminLogAction.create({
      data: {
        action: `${input.action}_${input.amount}_${input.pointType}_points_for_${user.id}`,
        reason: input.reason,
        admin: auth.caller.username,
      },
    });

    // Revalidate the user's page
    revalidatePath(`/app/admin/users/${input.userId}/reward`);

    return { success: true };
  } catch (error) {
    console.error("Error rewarding user:", error);
    return { success: false, error: "Failed to update user points" };
  }
}
