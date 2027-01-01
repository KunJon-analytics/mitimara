"use server";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import {
  juryClaimSchema,
  juryReleaseSchema,
  juryVoteSchema,
} from "@/lib/validations/tree";

export async function claimJuryAssignment(params: unknown) {
  const validatedFields = juryClaimSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const auth = await requireCaller(validatedFields.data.accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.claimNextJuryAssignment(auth.caller);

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
      assignmentId: result.assignmentId,
      stage: result.stage,
      expiresAt: result.expiresAt,
      mediaUrls: result.mediaUrls,
      priorMediaUrls: result.priorMediaUrls,
      latitude: result.latitude,
      longitude: result.longitude,
      exifStatus: result.exifStatus,
      contestReason: result.contestReason,
      aiUnverifiedFlag: result.aiUnverifiedFlag,
      captureWarnings: result.captureWarnings,
      gpsAccuracyMeters: result.gpsAccuracyMeters,
      matchesPriorLandmark: result.matchesPriorLandmark,
      hasLandmarkPhoto: result.hasLandmarkPhoto,
    },
  };
}

export async function submitJuryVote(params: unknown) {
  const validatedFields = juryVoteSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const { accessToken, assignmentId, isAuthentic, notes } =
    validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.submitJuryVote(auth.caller, {
    assignmentId,
    isAuthentic,
    notes: notes?.trim() ? notes.trim() : undefined,
  });

  if (!result.ok) {
    return { success: false as const, error: result.message };
  }

  return {
    success: true as const,
    assignmentId: result.assignmentId,
    outcome:
      result.outcome === "honeypot_scored"
        ? ("submitted" as const)
        : result.outcome,
    suspendedUntil: result.suspendedUntil,
    settled: result.settled,
    milestoneStatus: result.milestoneStatus,
  };
}

export async function releaseJuryAssignment(params: unknown) {
  const validatedFields = juryReleaseSchema.safeParse(params);

  if (!validatedFields.success) {
    return { success: false as const, error: "Invalid Params" };
  }

  const { accessToken, assignmentId } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const result = await treeLifecycle.releaseJuryAssignment(auth.caller, {
    assignmentId,
  });

  if (!result.ok) {
    return {
      success: false as const,
      error: result.message,
      inactive:
        result.failure === "assignment_not_active" ||
        result.failure === "not_found",
    };
  }

  return {
    success: true as const,
    assignmentId: result.assignmentId,
  };
}
