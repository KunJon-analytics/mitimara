import { describe, expect, it, vi } from "vitest";

import { queryActivePublicRewardEpoch } from "../epochs";

describe("queryActivePublicRewardEpoch", () => {
  it("returns the active OPEN epoch or null when none exists", async () => {
    const epoch = {
      id: "epoch-1",
      epochNumber: 1,
      startsAt: new Date("2027-01-01T00:00:00.000Z"),
      endsAt: new Date("2027-01-29T00:00:00.000Z"),
      workBudgetPi: 25,
      policingBudgetPi: 5,
      referralBudgetPi: 1,
    };
    const findFirst = vi.fn().mockResolvedValue(epoch);
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst },
    });
    expect(result).toEqual(epoch);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "OPEN" },
        orderBy: { epochNumber: "desc" },
      }),
    );

    const none = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst: vi.fn().mockResolvedValue(null) },
    });
    expect(none).toBeNull();
  });

  it("returns null safely when the database query fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: {
        findFirst: vi.fn().mockRejectedValue(new Error("db offline")),
      },
    });
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("treats a missing RewardEpoch table as pre-Genesis null without logging", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const missingTable = Object.assign(new Error("table missing"), {
      code: "P2021",
    });
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst: vi.fn().mockRejectedValue(missingTable) },
    });
    expect(result).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
