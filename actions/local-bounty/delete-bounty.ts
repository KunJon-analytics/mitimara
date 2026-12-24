"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import {
  DeleteBountySchema,
  deleteBountySchema,
} from "@/lib/validations/local-bounty/update";
import { requireCaller } from "@/lib/auth";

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
    await prisma.localBounty.delete({
      where: {
        id,
        paymentId: null,
        creatorId: caller.id,
      },
      select: { id: true },
    });

    revalidatePath(`/app`);
    return { success: true };
  } catch (error) {
    console.error("Failed to delete bounty hunt:", error);
    return { success: false, error: "Failed to delete bounty hunt" };
  }
}
