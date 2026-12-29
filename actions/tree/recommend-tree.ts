"use server";

import { revalidatePath } from "next/cache";

import { treeRecommender } from "@/lib/ai";
import { requireCaller } from "@/lib/auth";
import {
  recommendTreeSchema,
  type RecommendTreeSchema,
} from "@/lib/validations/tree";

export async function recommendTree(params: RecommendTreeSchema) {
  const validatedFields = recommendTreeSchema.safeParse(params);

  if (!validatedFields.success) {
    return { error: "Invalid params!", success: false };
  }

  const { accessToken, latitude, longitude, requestId } =
    validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }
  const { caller } = auth;

  // The recommender atomically consumes an active supporter's free AI rec or
  // debits operational points, so no pre-check on caller.points is performed.
  try {
    const result = await treeRecommender.request({
      userId: caller.id,
      latitude,
      longitude,
      ...(requestId ? { requestId } : {}),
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
