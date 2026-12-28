import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  userUpdate: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: { user: { update: mocks.userUpdate } },
  prisma: { user: { update: mocks.userUpdate } },
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { createBounty } from "@/actions/local-bounty/create-bounty";
import { localBountyLogicConfig } from "@/config/rules";
import {
  createBountySchema,
  formBSchema,
  getCreateDefaultValues,
} from "@/lib/validations/local-bounty/create";
import { updateBountySchema } from "@/lib/validations/local-bounty/update";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

function baseParams(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "tok-1",
    title: "Park cleanup",
    description: "Plant trees together",
    totalBounty: 10,
    radius: 1,
    startDate: new Date(Date.now() + 60_000),
    endDate: new Date(Date.now() + 86_400_000),
    centerLatitude: 40.7128,
    centerLongitude: -74.006,
    ...overrides,
  };
}

describe("local bounty mode validation", () => {
  it("rejects explicit QUICK_PLANTING at 10 Pi or more with a clear message", () => {
    const result = createBountySchema.safeParse(
      baseParams({ totalBounty: 10, mode: "QUICK_PLANTING" }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toContain(
        "Bounties of 10 Pi or more use Survival Escrow mode.",
      );
    }

    const tiny = createBountySchema.safeParse(
      baseParams({ totalBounty: 5, mode: "QUICK_PLANTING" }),
    );
    expect(tiny.success).toBe(true);

    const escrowTiny = createBountySchema.safeParse(
      baseParams({ totalBounty: 5, mode: "SURVIVAL_ESCROW" }),
    );
    expect(escrowTiny.success).toBe(true);
  });

  it("accepts optional mode on formB schema", () => {
    expect(
      formBSchema.safeParse({
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty: 10,
        mode: "SURVIVAL_ESCROW",
        startDate: new Date(Date.now() + 60_000),
        endDate: new Date(Date.now() + 86_400_000),
      }).success,
    ).toBe(true);
  });
});

describe("local bounty validation hardening", () => {
  it("evaluates past-date rules at parse time rather than module import time", () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const staleStart = new Date(Date.now() + 365 * dayMs);
    const staleEnd = new Date(staleStart.getTime() + 10 * dayMs);

    expect(
      createBountySchema.safeParse(
        baseParams({ startDate: staleStart, endDate: staleEnd }),
      ).success,
    ).toBe(true);

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(staleStart.getTime() + 180 * dayMs));
      const createResult = createBountySchema.safeParse(
        baseParams({ startDate: staleStart, endDate: staleEnd }),
      );
      expect(createResult.success).toBe(false);
      if (!createResult.success) {
        expect(createResult.error.issues.map((issue) => issue.message)).toContain(
          "The past is not allowed",
        );
      }

      const formBResult = formBSchema.safeParse({
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty: 5,
        startDate: staleStart,
        endDate: staleEnd,
      });
      expect(formBResult.success).toBe(false);

      const updateResult = updateBountySchema.safeParse({
        accessToken: "tok-1",
        id: "bounty-1",
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty: 5,
        startDate: staleStart,
        endDate: staleEnd,
      });
      expect(updateResult.success).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("normalizes blank and whitespace descriptions to undefined", () => {
    const result = createBountySchema.safeParse(
      baseParams({ description: "   " }),
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBeUndefined();
    }
  });

  it("aligns update limits with create and rejects QUICK_PLANTING at 10 Pi or more", () => {
    const tooLongTitle = updateBountySchema.safeParse({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "x".repeat(61),
      description: "Plant trees together",
      totalBounty: 5,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
    });
    expect(tooLongTitle.success).toBe(false);
    if (!tooLongTitle.success) {
      expect(tooLongTitle.error.issues.map((issue) => issue.message)).toContain(
        "Title must be at most 60 characters.",
      );
    }

    const forcedEscrow = updateBountySchema.safeParse({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 10,
      mode: "QUICK_PLANTING",
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
    });
    expect(forcedEscrow.success).toBe(false);
    if (!forcedEscrow.success) {
      expect(forcedEscrow.error.issues.map((issue) => issue.message)).toContain(
        "Bounties of 10 Pi or more use Survival Escrow mode.",
      );
    }
  });

  it("getCreateDefaultValues returns fresh date objects each call", () => {
    const first = getCreateDefaultValues();
    const second = getCreateDefaultValues();
    expect(first.startDate).not.toBe(second.startDate);
    expect(first.endDate).not.toBe(second.endDate);
  });
});

describe("createBounty action mode persistence", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userUpdate.mockResolvedValue({
      createdBounties: [{ id: "bounty-1" }],
    });
  });

  it("defaults mode to SURVIVAL_ESCROW for bounties of 10 Pi or more and persists it", async () => {
    const result = await createBounty(baseParams({ totalBounty: 10 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: CALLER.id,
          points: { gte: localBountyLogicConfig.minCreatorPoints },
        },
        data: expect.objectContaining({
          createdBounties: {
            create: expect.objectContaining({
              mode: "SURVIVAL_ESCROW",
              totalBounty: 10,
            }),
          },
        }),
      }),
    );
  });

  it("defaults mode to QUICK_PLANTING for bounties under 10 Pi", async () => {
    const result = await createBounty(baseParams({ totalBounty: 5 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          createdBounties: {
            create: expect.objectContaining({
              mode: "QUICK_PLANTING",
              totalBounty: 5,
            }),
          },
        }),
      }),
    );
  });

  it("rejects explicit QUICK_PLANTING for 10 Pi or more before debiting or creating", async () => {
    const result = await createBounty(
      baseParams({ totalBounty: 10, mode: "QUICK_PLANTING" }),
    );

    expect(result).toEqual({
      success: false,
      error: "Bounties of 10 Pi or more use Survival Escrow mode.",
    });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});
