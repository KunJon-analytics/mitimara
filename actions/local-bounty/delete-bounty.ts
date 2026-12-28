"use server";

import { revalidatePath } from "next/cache";

import { localBountyLogicConfig } from "@/config/rules";
import { prisma } from "@/lib/prisma";
import {
  DeleteBountySchema,
  deleteBountySchema,
} from "@/lib/validations/local-bounty/update";
import { requireCaller } from "@/lib/auth";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

export async function deleteBountyHunt(params: DeleteBountySchema) {
  const validatedFields = deleteBountySchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { id, accessToken } = validatedFields.data;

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
            select: { id: true, creatorId: true, paymentId: true },
          });

          if (!existing) {
            return { success: false as const, error: "Local bounty not found" };
          }
          if (existing.creatorId !== caller.id) {
            return {
              success: false as const,
              error: "You can only delete Local Bounties you created",
            };
          }
          if (existing.paymentId !== null) {
            return {
              success: false as const,
              error: "Only unfunded draft Local Bounties can be deleted",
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
                "Cannot delete this Local Bounty while a deposit payment is in progress",
            };
          }

          const treeCount = await tx.tree.count({
            where: { localBountyId: id },
          });
          if (treeCount > 0) {
            return {
              success: false as const,
              error:
                "This Local Bounty already has planted Trees and cannot be deleted.",
            };
          }

          const deleted = await tx.localBounty.deleteMany({
            where: { id, paymentId: null, creatorId: caller.id },
          });
          if (deleted.count !== 1) {
            return {
              success: false as const,
              error:
                "Only unfunded draft Local Bounties you created can be deleted.",
            };
          }

          await tx.user.update({
            where: { id: caller.id },
            data: {
              points: { increment: localBountyLogicConfig.minCreatorPoints },
            },
          });

          return { success: true as const };
        },
        { isolationLevel: "Serializable" },
      ),
    );

    if (!outcome.success) {
      return outcome;
    }

    revalidatePath("/app");
    revalidatePath("/app/local-bounty");
    revalidatePath("/app/local-bounty/active");
    revalidatePath(`/app/local-bounty/creator/${caller.id}`);
    return { success: true };
  } catch (error) {
    console.error("Failed to delete bounty hunt:", error);
    return { success: false, error: "Failed to delete bounty hunt" };
  }
}
