import { beforeEach, describe, expect, it, vi } from "vitest";

const claimNextJuryAssignmentMock = vi.fn();
const submitJuryVoteMock = vi.fn();
const releaseJuryAssignmentMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireCaller: vi.fn(async () => ({
    ok: true,
    caller: { id: "steward-1", username: "steward" },
  })),
}));

vi.mock("@/lib/trees", () => ({
  treeLifecycle: {
    claimNextJuryAssignment: (...args: unknown[]) =>
      claimNextJuryAssignmentMock(...args),
    submitJuryVote: (...args: unknown[]) => submitJuryVoteMock(...args),
    releaseJuryAssignment: (...args: unknown[]) =>
      releaseJuryAssignmentMock(...args),
  },
}));

import {
  claimJuryAssignment,
  releaseJuryAssignment,
  submitJuryVote,
} from "@/actions/tree/jury";

describe("submitJuryVote server action masking", () => {
  beforeEach(() => {
    claimNextJuryAssignmentMock.mockReset();
    submitJuryVoteMock.mockReset();
    releaseJuryAssignmentMock.mockReset();
  });

  it("claimJuryAssignment returns contestReason, neutral forensic fields, and omits sensitive fields", async () => {
    const expiresAt = new Date("2027-01-20T12:00:00.000Z");
    claimNextJuryAssignmentMock.mockResolvedValueOnce({
      ok: true,
      assignmentId: "jury-1",
      stage: "PLANTING",
      expiresAt,
      mediaUrls: ["https://cdn.example.com/a.jpg"],
      priorMediaUrls: [],
      latitude: 1.5,
      longitude: 2.5,
      exifStatus: "STRIPPED",
      contestReason: "Sapling visible behind fence",
      aiUnverifiedFlag: true,
      captureWarnings: ["EXIF_STRIPPED", "ZERO_GPS_ACCURACY"],
      gpsAccuracyMeters: 35,
      matchesPriorLandmark: false,
      hasLandmarkPhoto: true,
    });

    const result = await claimJuryAssignment({ accessToken: "token" });

    expect(result).toEqual({
      success: true,
      assignment: {
        assignmentId: "jury-1",
        stage: "PLANTING",
        expiresAt,
        mediaUrls: ["https://cdn.example.com/a.jpg"],
        priorMediaUrls: [],
        latitude: 1.5,
        longitude: 2.5,
        exifStatus: "STRIPPED",
        contestReason: "Sapling visible behind fence",
        aiUnverifiedFlag: true,
        captureWarnings: ["EXIF_STRIPPED", "ZERO_GPS_ACCURACY"],
        gpsAccuracyMeters: 35,
        matchesPriorLandmark: false,
        hasLandmarkPhoto: true,
      },
    });
    if (!result.success) return;
    for (const omitted of [
      "aiSummary",
      "aiVerdict",
      "isHoneypot",
      "planter",
      "planterId",
    ]) {
      expect(result.assignment).not.toHaveProperty(omitted);
    }
  });

  it("releaseJuryAssignment returns inactive for stale or missing leases", async () => {
    for (const failure of ["assignment_not_active", "not_found"]) {
      releaseJuryAssignmentMock.mockResolvedValueOnce({
        ok: false,
        failure,
        status: failure === "not_found" ? 404 : 409,
        message: "lease inactive",
      });
      const result = await releaseJuryAssignment({
        accessToken: "token",
        assignmentId: "jury-1",
      });
      expect(result).toEqual({
        success: false,
        error: "lease inactive",
        inactive: true,
      });
    }

    releaseJuryAssignmentMock.mockResolvedValueOnce({
      ok: true,
      assignmentId: "jury-1",
    });
    await expect(
      releaseJuryAssignment({
        accessToken: "token",
        assignmentId: "jury-1",
      }),
    ).resolves.toEqual({ success: true, assignmentId: "jury-1" });
  });

  it("masks honeypot_scored to submitted while keeping suspendedUntil", async () => {
    const suspendedUntil = new Date("2027-01-20T12:00:00.000Z");
    submitJuryVoteMock.mockResolvedValueOnce({
      ok: true,
      assignmentId: "jury-1",
      outcome: "honeypot_scored",
      passedHoneypot: false,
      suspendedUntil,
      settled: false,
    });

    const result = await submitJuryVote({
      accessToken: "token",
      assignmentId: "jury-1",
      isAuthentic: false,
    });

    expect(result).toEqual({
      success: true,
      assignmentId: "jury-1",
      outcome: "submitted",
      suspendedUntil,
      settled: false,
      milestoneStatus: undefined,
    });
    expect(result).not.toHaveProperty("passedHoneypot");
  });
});
