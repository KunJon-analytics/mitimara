"use server";

import { requireCaller } from "@/lib/auth";
import { treePolicing } from "@/lib/trees";
import {
  disputePanelClaimSchema,
  disputePanelVoteSchema,
} from "@/lib/validations/tree";

export async function claimDisputeCase(params: unknown) {
  const validatedFields = disputePanelClaimSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const auth = await requireCaller(validatedFields.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treePolicing.claimNextDisputePanelAssignment(
    auth.caller,
  );

  if (!result.ok) {
    return {
      success: false as const,
      error: result.message,
      empty: result.failure === "not_found",
    };
  }

  return {
    success: true as const,
    assignment: {
      reportId: result.reportId,
      expiresAt: result.expiresAt,
      treeId: result.treeId,
      reportText: result.reportText,
      treeIsAuthentic: result.treeIsAuthentic,
      milestoneStage: result.milestoneStage,
      latitude: result.latitude,
      longitude: result.longitude,
      mediaUrls: result.mediaUrls,
    },
  };
}

export async function submitDisputeVote(params: unknown) {
  const validatedFields = disputePanelVoteSchema.safeParse(params);

  if (!validatedFields.success) {
    return {
      success: false as const,
      error:
        validatedFields.error.issues[0]?.message ?? "Invalid Params",
    };
  }

  const { accessToken, reportId, vote, notes } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treePolicing.submitDisputePanelVote(auth.caller, {
    reportId,
    vote,
    notes,
  });

  if (!result.ok) {
    return { success: false as const, error: result.message };
  }

  return {
    success: true as const,
    reportId: result.reportId,
    autoResolved: result.autoResolved,
    escalatedToAdmin: result.escalatedToAdmin,
    resolution: result.resolution,
  };
}
