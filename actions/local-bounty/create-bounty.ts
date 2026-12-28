"use server";

import { revalidatePath } from "next/cache";
import { endOfDay, startOfDay } from "date-fns";

import { localBountyLogicConfig } from "@/config/rules";
import { requireCaller } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
  CreateBountySchema,
  createBountySchema,
  resolveLocalBountyMode,
} from "@/lib/validations/local-bounty/create";

function isPrismaNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2025"
  );
}

export async function createBounty(params: CreateBountySchema) {
  const validatedFields = createBountySchema.safeParse(params);

  if (!validatedFields.success) {
    const firstIssue = validatedFields.error.issues[0];
    const message =
      firstIssue?.path[0] === "mode" &&
      typeof firstIssue.message === "string" &&
      firstIssue.message.length > 0
        ? firstIssue.message
        : "Invalid params!";
    return { error: message, success: false };
  }

  const { accessToken, mode: requestedMode, ...rest } = validatedFields.data;

  if (endOfDay(rest.endDate).getTime() <= Date.now()) {
    return { success: false as const, error: "End date must be in the future" };
  }

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }
  const { caller } = auth;

  if (caller.points < localBountyLogicConfig.minCreatorPoints) {
    return { success: false, error: "Insufficient points" };
  }

  const mode = resolveLocalBountyMode(rest.totalBounty, requestedMode);

  try {
    const localbountyCreator = await prisma.user.update({
      where: {
        id: caller.id,
        points: { gte: localBountyLogicConfig.minCreatorPoints },
      },
      data: {
        points: { decrement: localBountyLogicConfig.minCreatorPoints },
        createdBounties: {
          create: {
            ...rest,
            mode,
            startDate: startOfDay(rest.startDate),
            endDate: endOfDay(rest.endDate),
          },
        },
      },
      select: {
        createdBounties: {
          orderBy: { createdAt: "desc" },
          select: { id: true },
          take: 1,
        },
      },
    });

    const createdLocalBounty = localbountyCreator.createdBounties[0];

    revalidatePath("/app");
    revalidatePath("/app/local-bounty");
    revalidatePath("/app/local-bounty/active");
    revalidatePath(`/app/local-bounty/creator/${caller.id}`);
    return { success: true, localBountyId: createdLocalBounty.id };
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return { success: false, error: "Insufficient points" };
    }
    console.error("Failed to create local bounty:", error);
    return { success: false, error: "Failed to create local bounty" };
  }
}
