import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  revalidatePath: vi.fn(),
  transaction: vi.fn(),
  prismaUser: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  prismaAdminLogAction: {
    create: vi.fn(),
  },
  txUser: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  txAdminLogAction: {
    create: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/prisma", () => {
  const prisma = {
    user: mocks.prismaUser,
    adminLogAction: mocks.prismaAdminLogAction,
    $transaction: mocks.transaction,
  };
  return { default: prisma, prisma };
});

import { rewardUser } from "@/actions/admin/reward-user";
import { rewardUserSchema } from "@/lib/validations/admin/reward-user";

const BASE_INPUT = {
  accessToken: "admin-token",
  userId: "user-1",
  reason: "Correcting points ledger",
} as const;

describe("rewardUserSchema", () => {
  it("caps ecosystem adjustments at 500 and policing adjustments at 50", () => {
    expect(
      rewardUserSchema.safeParse({
        pointType: "ecosystem",
        action: "reward",
        amount: 500,
        reason: "Valid reason for reward",
      }).success,
    ).toBe(true);
    expect(
      rewardUserSchema.safeParse({
        pointType: "ecosystem",
        action: "reward",
        amount: 501,
        reason: "Valid reason for reward",
      }).success,
    ).toBe(false);
    expect(
      rewardUserSchema.safeParse({
        pointType: "policing",
        action: "reward",
        amount: 50,
        reason: "Valid reason for reward",
      }).success,
    ).toBe(true);
    expect(
      rewardUserSchema.safeParse({
        pointType: "policing",
        action: "reward",
        amount: 51,
        reason: "Valid reason for reward",
      }).success,
    ).toBe(false);
  });

  it("reports integer validation without the old typo", () => {
    const result = rewardUserSchema.safeParse({
      pointType: "ecosystem",
      action: "reward",
      amount: 1.5,
      reason: "Valid reason for reward",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]?.message).toBe("Amount must be integer");
  });
});

describe("rewardUser", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({
      ok: true,
      caller: { id: "admin-1", username: "admin", isAdmin: true },
    });
    mocks.transaction.mockImplementation(
      async (
        fn: (tx: {
          user: typeof mocks.txUser;
          adminLogAction: typeof mocks.txAdminLogAction;
        }) => Promise<unknown>,
      ) =>
        fn({
          user: mocks.txUser,
          adminLogAction: mocks.txAdminLogAction,
        }),
    );
  });

  it("rejects over-cap adjustments before authenticating or opening a transaction", async () => {
    const ecosystem = await rewardUser({
      ...BASE_INPUT,
      pointType: "ecosystem",
      action: "reward",
      amount: 501,
    });
    expect(ecosystem).toEqual({ error: "Invalid params", success: false });

    const policing = await rewardUser({
      ...BASE_INPUT,
      pointType: "policing",
      action: "reward",
      amount: 51,
    });
    expect(policing).toEqual({ error: "Invalid params", success: false });

    expect(mocks.requireCaller).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("updates points and writes the admin log inside one Serializable transaction", async () => {
    mocks.txUser.findUnique.mockResolvedValue({
      id: "user-1",
      points: 100,
      policingPoints: 10,
    });
    mocks.txUser.update.mockResolvedValue({ id: "user-1" });
    mocks.txAdminLogAction.create.mockResolvedValue({ id: "log-1" });

    const result = await rewardUser({
      ...BASE_INPUT,
      pointType: "ecosystem",
      action: "reward",
      amount: 25,
    });

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0]?.[1]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(mocks.txUser.findUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: { points: true, policingPoints: true, id: true },
    });
    expect(mocks.txUser.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: 125 },
    });
    expect(mocks.txAdminLogAction.create).toHaveBeenCalledWith({
      data: {
        action: "reward_25_ecosystem_points_for_user-1",
        reason: BASE_INPUT.reason,
        admin: "admin",
      },
    });
    expect(mocks.prismaUser.findUnique).not.toHaveBeenCalled();
    expect(mocks.prismaUser.update).not.toHaveBeenCalled();
    expect(mocks.prismaAdminLogAction.create).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/app/admin/users/user-1/reward",
    );
  });

  it("clamps a penalty at zero and logs the exact applied delta and requested amount", async () => {
    mocks.txUser.findUnique.mockResolvedValue({
      id: "user-1",
      points: 7,
      policingPoints: 10,
    });
    mocks.txUser.update.mockResolvedValue({ id: "user-1" });
    mocks.txAdminLogAction.create.mockResolvedValue({ id: "log-1" });

    const result = await rewardUser({
      ...BASE_INPUT,
      pointType: "ecosystem",
      action: "penalize",
      amount: 50,
    });

    expect(result).toEqual({ success: true });
    expect(mocks.txUser.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { points: 0 },
    });
    expect(mocks.txAdminLogAction.create).toHaveBeenCalledWith({
      data: {
        action: "penalize_7_ecosystem_points_for_user-1 (requested 50)",
        reason: BASE_INPUT.reason,
        admin: "admin",
      },
    });
  });

  it("adjusts policing points through the same atomic transaction", async () => {
    mocks.txUser.findUnique.mockResolvedValue({
      id: "user-1",
      points: 100,
      policingPoints: 40,
    });
    mocks.txUser.update.mockResolvedValue({ id: "user-1" });
    mocks.txAdminLogAction.create.mockResolvedValue({ id: "log-1" });

    const result = await rewardUser({
      ...BASE_INPUT,
      pointType: "policing",
      action: "reward",
      amount: 50,
    });

    expect(result).toEqual({ success: true });
    expect(mocks.txUser.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { policingPoints: 90 },
    });
    expect(mocks.txAdminLogAction.create).toHaveBeenCalledWith({
      data: {
        action: "reward_50_policing_points_for_user-1",
        reason: BASE_INPUT.reason,
        admin: "admin",
      },
    });
  });
});
