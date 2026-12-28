"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { milestoneEvidenceSubmissionSchema } from "@/lib/validations/tree";

export async function submitMilestoneEvidence(params: unknown) {
  const validatedFields = milestoneEvidenceSubmissionSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const {
    accessToken,
    milestoneId,
    url,
    handle,
    type,
    capturedLat,
    capturedLng,
    capturedAt,
  } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.submitMilestoneEvidence(auth.caller, {
    milestoneId,
    url,
    type: type ?? "IMAGE",
    handle,
    capturedLat,
    capturedLng,
    capturedAt,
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
    milestoneId: result.milestoneId,
    treeId: result.treeId,
    mediaId: result.mediaId,
  };
}
