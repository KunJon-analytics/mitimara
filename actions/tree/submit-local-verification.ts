"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { localVerificationSubmissionSchema } from "@/lib/validations/tree";

export async function submitLocalVerification(params: unknown) {
  const validatedFields = localVerificationSubmissionSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const {
    accessToken,
    milestoneId,
    latitude,
    longitude,
    isAuthentic,
    mediaUrl,
    mediaHandle,
    capturedLat,
    capturedLng,
    capturedAt,
    additionalInfo,
    videoUrl,
  } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.submitLocalVerification(auth.caller, {
    milestoneId,
    latitude,
    longitude,
    isAuthentic,
    mediaUrl,
    mediaHandle,
    capturedLat,
    capturedLng,
    capturedAt,
    additionalInfo: additionalInfo?.trim() ? additionalInfo.trim() : undefined,
    videoUrl: videoUrl?.trim() ? videoUrl.trim() : undefined,
  });

  if (!result.ok) {
    return {
      success: false as const,
      error: result.message,
      failure: result.failure,
    };
  }

  return {
    success: true as const,
    verificationId: result.verificationId,
    milestoneId: result.milestoneId,
    treeId: result.treeId,
    settled: result.settled,
    milestoneStatus: result.milestoneStatus,
  };
}
