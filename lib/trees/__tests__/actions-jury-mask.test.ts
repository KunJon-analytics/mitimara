import { beforeEach, describe, expect, it, vi } from "vitest";

const submitJuryVoteMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireCaller: vi.fn(async () => ({
    ok: true,
    caller: { id: "steward-1", username: "steward" },
  })),
}));

vi.mock("@/lib/trees", () => ({
  treeLifecycle: {
    claimNextJuryAssignment: vi.fn(),
    submitJuryVote: (...args: unknown[]) => submitJuryVoteMock(...args),
  },
}));

import { submitJuryVote } from "@/actions/tree/jury";

describe("submitJuryVote server action masking", () => {
  beforeEach(() => {
    submitJuryVoteMock.mockReset();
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
