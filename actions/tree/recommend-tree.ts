"use server";

import { revalidatePath } from "next/cache";
import { v4 as uuidv4 } from "uuid";

import { prisma } from "@/lib/prisma";
import { createTreeSchema, CreateTreeSchema } from "@/lib/validations/tree";
import { requireCaller } from "@/lib/auth";
import { TREE_RECOMMENDATION_COST } from "@/config/rules";
import { inngest } from "@/inngest/client";

function isPrismaNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2025"
  );
}

export async function recommendTree(params: CreateTreeSchema) {
  const validatedFields = createTreeSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { accessToken, latitude, longitude } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }
  const { caller } = auth;

  if (caller.points < TREE_RECOMMENDATION_COST) {
    return { success: false, error: "Insufficient points" };
  }

  try {
    // reduce user points
    await prisma.user.update({
      where: {
        id: caller.id,
        points: { gte: TREE_RECOMMENDATION_COST },
      },
      data: { points: { decrement: TREE_RECOMMENDATION_COST } },
    });

    // Create a unique request ID
    const requestId = uuidv4();

    // Create a pending recommendation record
    const recommendation = await prisma.treeRecommendation.create({
      data: {
        userId: caller.id,
        requestId,
        status: "PENDING",
        latitude,
        longitude,
      },
      select: { latitude: true, longitude: true, requestId: true },
    });

    // Create a user activity log entry
    // await prisma.userActivity.create({
    //   data: {
    //     userId: caller.id,
    //     type: "TREE_RECOMMENDATION_REQUESTED",
    //     details: `Used ${SITE_CONSTANTS.TREE_RECOMMENDATION_COST} points for a tree recommendation`,
    //     date: new Date(),
    //   },
    // });

    // Send event to Inngest to process the recommendation in the background
    await inngest.send({
      name: "tree.recommendation.requested",
      data: recommendation,
    });

    revalidatePath("/app");

    return {
      success: true,
      message: "Your tree recommendation is being processed",
      requestId,
    };
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return { success: false, error: "Insufficient points" };
    }
    console.error("Error recommending tree:", error);
    return {
      success: false,
      error: "Failed to request tree recommendation",
    };
  }
}
