"use server";

import { headers } from "next/headers";

import { requireCaller } from "@/lib/auth";
import { treeLifecycle } from "@/lib/trees";
import { milestoneEvidenceSubmissionSchema } from "@/lib/validations/tree";

async function readIpCountryCode(): Promise<string | null> {
  try {
    const headerStore = await headers();
    const value = headerStore.get("x-vercel-ip-country");
    if (!value) {
      return null;
    }
    const normalized = value.trim().toUpperCase();
    return normalized.length > 0 ? normalized : null;
  } catch {
    return null;
  }
}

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
    gpsAccuracyMeters,
    gpsAltitudeMeters,
    gpsSpeedMps,
    isLandmarkPhoto,
  } = validatedFields.data;

  const auth = await requireCaller(accessToken);
  if (!auth.ok) {
    return auth.result;
  }

  const ipCountryCode = await readIpCountryCode();
  const result = await treeLifecycle.submitMilestoneEvidence(auth.caller, {
    milestoneId,
    url,
    type: type ?? "IMAGE",
    handle,
    capturedLat,
    capturedLng,
    capturedAt,
    gpsAccuracyMeters,
    gpsAltitudeMeters,
    gpsSpeedMps,
    ipCountryCode,
    isLandmarkPhoto,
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
