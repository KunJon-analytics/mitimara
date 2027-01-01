import { describe, expect, it } from "vitest";

import { getBountyTrancheDisplayStatus } from "@/lib/local-bounty/tranche-status";

const END_DATE = new Date("2026-01-01T00:00:00.000Z");
const AFTER_PLANTING_UNLOCK = new Date("2026-06-01T00:00:00.000Z");
const AFTER_ALL_UNLOCKS = new Date("2028-06-01T00:00:00.000Z");

const baseInput = {
  paymentId: "pay-1",
  stage: "PLANTING" as const,
  endDate: END_DATE,
  totalBounty: 100,
  taxRate: 0.1,
  now: AFTER_PLANTING_UNLOCK,
};

describe("getBountyTrancheDisplayStatus", () => {
  it("returns Draft when the Local Bounty has no payment", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        paymentId: null,
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 2,
            treesVerified: 1,
            isClaimed: true,
          },
        ],
      }),
    ).toEqual({ label: "Draft", tone: "neutral" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        paymentId: undefined,
      }),
    ).toEqual({ label: "Draft", tone: "neutral" });
  });

  it("returns Back to rewards pool when the stage was swept", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "SURVIVAL_90D",
        now: END_DATE,
        survival90SweptAt: new Date("2026-05-02T00:00:00.000Z"),
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "SURVIVAL_365D",
        now: END_DATE,
        survival365SweptAt: new Date("2027-02-16T00:00:00.000Z"),
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });
  });

  it("returns Not open yet before the stage unlock date", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        now: new Date(END_DATE.getTime() - 1),
        pendingStageTrees: { PLANTING: 2 },
      }),
    ).toEqual({ label: "Not open yet", tone: "warning" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "SURVIVAL_90D",
        now: new Date("2026-04-30T23:59:59.000Z"),
      }),
    ).toEqual({ label: "Not open yet", tone: "warning" });
  });

  it("returns Finalizing when stage trees are still awaiting verification", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        pendingStageTrees: { PLANTING: 2 },
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 2,
            treesVerified: 1,
            isClaimed: true,
          },
        ],
      }),
    ).toEqual({ label: "Finalizing", tone: "warning" });
  });

  it("returns Claimed when every active reward is claimed, ignoring zeroed overturned rows", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 2,
            treesVerified: 1,
            isClaimed: true,
          },
          {
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
          },
        ],
      }),
    ).toEqual({ label: "Claimed", tone: "success" });
  });

  it("returns Open when at least one active reward is unclaimed", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 2,
            treesVerified: 1,
            isClaimed: true,
          },
          {
            stage: "PLANTING",
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: false,
          },
        ],
      }),
    ).toEqual({ label: "Open", tone: "success" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 1,
            isClaimed: false,
          },
        ],
      }),
    ).toEqual({ label: "Open", tone: "success" });
  });

  it("returns Back to rewards pool when no remaining Pi is left", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        bountyClaimed: 100,
        trancheRewards: [],
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });
  });

  it("returns Back to rewards pool for swept empty PLANTING when tax plus stage budget was claimed", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 37,
        trancheRewards: [],
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });
  });

  it("returns Back to rewards pool for empty PLANTING after either survival sweep", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 10,
        survival90SweptAt: new Date("2026-05-02T00:00:00.000Z"),
        trancheRewards: [],
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 10,
        now: AFTER_ALL_UNLOCKS,
        survival365SweptAt: new Date("2027-02-16T00:00:00.000Z"),
        trancheRewards: [],
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });
  });

  it("returns No eligible trees when a stage has no active rewards before sweep", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 10,
        trancheRewards: [],
      }),
    ).toEqual({ label: "No eligible trees", tone: "neutral" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 10,
        trancheRewards: [
          {
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
          },
        ],
      }),
    ).toEqual({ label: "No eligible trees", tone: "neutral" });

    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "SURVIVAL_90D",
        bountyClaimed: 37,
        now: AFTER_PLANTING_UNLOCK,
        trancheRewards: [],
      }),
    ).toEqual({ label: "No eligible trees", tone: "neutral" });
  });

  it("uses taxRateApplied for tax-exempt rollover bounties", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        totalBounty: 31.5,
        taxRate: 0.1,
        taxRateApplied: 0,
        bountyClaimed: 9.45,
        trancheRewards: [],
      }),
    ).toEqual({ label: "Back to rewards pool", tone: "neutral" });
  });

  it("does not misclassify unswept empty PLANTING when another stage is already claimed", () => {
    expect(
      getBountyTrancheDisplayStatus({
        ...baseInput,
        stage: "PLANTING",
        bountyClaimed: 50,
        trancheRewards: [
          {
            stage: "SURVIVAL_90D",
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: true,
          },
        ],
      }),
    ).toEqual({ label: "No eligible trees", tone: "neutral" });
  });
});
