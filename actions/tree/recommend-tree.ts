"use server";

import { revalidatePath } from "next/cache";

import { TREE_RECOMMENDATION_COST } from "@/config/rules";
import { treeRecommender } from "@/lib/ai";
import { requireCaller } from "@/lib/auth";
import { createTreeSchema, CreateTreeSchema } from "@/lib/validations/tree";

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
    const result = await treeRecommender.request({
      userId: caller.id,
      latitude,
      longitude,
    });

    if (result.success === true) {
      revalidatePath("/app");
    }

    return result;
  } catch (error) {
    console.error("Error recommending tree:", error);
    return {
      success: false,
      error: "Failed to request tree recommendation",
    };
  }
}
