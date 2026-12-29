"use server";

import { revalidatePath } from "next/cache";
import { endOfDay, startOfDay } from "date-fns";

import { prisma } from "@/lib/prisma";
import {
  UpdateBountySchema,
  updateBountySchema,
} from "@/lib/validations/local-bounty/update";
import { resolveLocalBountyMode } from "@/lib/validations/local-bounty/create";
import { requireCaller } from "@/lib/auth";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

export async function updateBountyHunt(params: UpdateBountySchema) {
  const validatedFields = updateBountySchema.safeParse(params);

  if (!validatedFields.success) {
    const firstIssue = validatedFields.error.issues[0];
    return {
      error: firstIssue?.message || "Invalid params!",
      success: false,
    };
  }

  const { id, accessToken, mode: requestedMode, ...data } =
    validatedFields.data;

  if (endOfDay(data.endDate).getTime() <= Date.now()) {
    return { success: false as const, error: "End date must be in the future" };
  }

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }
  const { caller } = auth;
  try {
    const outcome = await withSerializableRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const existing = await tx.localBounty.findUnique({
            where: { id },
            select: {
              id: true,
              creatorId: true,
              paymentId: true,
              mode: true,
            },
          });

          if (!existing) {
            return { success: false as const, error: "Local bounty not found" };
          }
          if (existing.creatorId !== caller.id) {
            return {
              success: false as const,
              error: "You can only edit Local Bounties you created",
            };
          }
          if (existing.paymentId !== null) {
            return {
              success: false as const,
              error: "Only unfunded draft Local Bounties can be edited",
            };
          }

          const activePayment = await tx.payment.findFirst({
            where: {
              type: "LOCAL_BOUNTY",
              purposeId: id,
              status: { not: "CANCELLED" },
            },
            select: { paymentId: true },
          });
          if (activePayment) {
            return {
              success: false as const,
              error:
                "Another deposit payment is already in progress for this local bounty",
            };
          }

          const treeCount = await tx.tree.count({
            where: { localBountyId: id },
          });
          if (treeCount > 0) {
            return {
              success: false as const,
              error:
                "This Local Bounty already has planted Trees and cannot be edited.",
            };
          }

          const mode = resolveLocalBountyMode(
            data.totalBounty,
            requestedMode ?? existing.mode,
          );

          const updated = await tx.localBounty.updateMany({
            where: { id, paymentId: null, creatorId: caller.id },
            data: {
              ...data,
              mode,
              startDate: startOfDay(data.startDate),
              endDate: endOfDay(data.endDate),
            },
          });

          if (updated.count !== 1) {
            return {
              success: false as const,
              error:
                "Only unfunded draft Local Bounties you created can be edited.",
            };
          }

          return { success: true as const };
        },
        { isolationLevel: "Serializable" },
      ),
    );

    if (!outcome.success) {
      return outcome;
    }

    revalidatePath(`/app/local-bounty/${id}`);
    revalidatePath("/app/local-bounty");
    revalidatePath("/app/local-bounty/active");
    revalidatePath(`/app/local-bounty/creator/${caller.id}`);
    return { success: true };
  } catch (error) {
    console.error("Failed to update bounty hunt:", error);
    return { success: false, error: "Failed to update bounty hunt" };
  }
}
