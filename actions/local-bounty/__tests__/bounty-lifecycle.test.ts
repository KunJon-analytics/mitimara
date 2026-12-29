import { endOfDay, startOfDay } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCaller: vi.fn(),
  revalidatePath: vi.fn(),
  transaction: vi.fn(),
  localBounty: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  payment: { findFirst: vi.fn() },
  tree: { count: vi.fn() },
  user: { update: vi.fn() },
}));

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/prisma", () => {
  const prisma = {
    localBounty: mocks.localBounty,
    payment: mocks.payment,
    tree: mocks.tree,
    user: mocks.user,
    $transaction: mocks.transaction,
  };
  return { default: prisma, prisma };
});

import { deleteBountyHunt } from "@/actions/local-bounty/delete-bounty";
import { updateBountyHunt } from "@/actions/local-bounty/update-bounty";
import { localBountyLogicConfig } from "@/config/rules";
import { toUtcNoonCalendarDate } from "@/lib/validations/local-bounty/create";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

function baseUpdate(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "tok-1",
    id: "bounty-1",
    title: "Park cleanup",
    description: "Plant trees together",
    totalBounty: 10,
    startDate: new Date(Date.now() + 60_000),
    endDate: new Date(Date.now() + 86_400_000),
    ...overrides,
  };
}

describe("updateBountyHunt lifecycle hardening", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.tree.count.mockResolvedValue(0);
    mocks.transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          localBounty: mocks.localBounty,
          payment: mocks.payment,
          tree: mocks.tree,
          user: mocks.user,
        }),
    );
  });

  function stubEditableDraft() {
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "SURVIVAL_ESCROW",
    });
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.tree.count.mockResolvedValue(0);
    mocks.localBounty.updateMany.mockResolvedValue({ count: 1 });
  }

  function persistedUpdateDates() {
    const call = mocks.localBounty.updateMany.mock.calls[0]?.[0] as
      | { data: { startDate: Date; endDate: Date } }
      | undefined;
    return call?.data;
  }

  function expectLocalCalendarDate(
    date: Date | undefined,
    year: number,
    monthIndex: number,
    day: number,
  ) {
    expect(date).toBeInstanceOf(Date);
    expect(date?.getFullYear()).toBe(year);
    expect(date?.getMonth()).toBe(monthIndex);
    expect(date?.getDate()).toBe(day);
  }

  it("persists a UTC+8 client's 1-day Dec 29 update on 2026-12-29 (not Dec 28 or Dec 30)", async () => {
    stubEditableDraft();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T02:00:00.000Z"));
      const normalized = toUtcNoonCalendarDate(new Date(2026, 11, 29, 0, 0, 0));
      expect(normalized.toISOString()).toBe("2026-12-29T12:00:00.000Z");

      const result = await updateBountyHunt(
        baseUpdate({ startDate: normalized, endDate: normalized }),
      );

      expect(result).toEqual({ success: true });
      const persisted = persistedUpdateDates();
      expect(persisted?.startDate).toEqual(
        startOfDay(new Date("2026-12-29T12:00:00.000Z")),
      );
      expect(persisted?.endDate).toEqual(
        endOfDay(new Date("2026-12-29T12:00:00.000Z")),
      );
      expectLocalCalendarDate(persisted?.startDate, 2026, 11, 29);
      expectLocalCalendarDate(persisted?.endDate, 2026, 11, 29);
    } finally {
      vi.useRealTimers();
    }
  });

  it("persists a UTC-5 client's Dec 30 update on 2026-12-30 (not Dec 31)", async () => {
    stubEditableDraft();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T15:00:00.000Z"));
      const normalized = toUtcNoonCalendarDate(new Date(2026, 11, 30, 0, 0, 0));
      expect(normalized.toISOString()).toBe("2026-12-30T12:00:00.000Z");

      const result = await updateBountyHunt(
        baseUpdate({ startDate: normalized, endDate: normalized }),
      );

      expect(result).toEqual({ success: true });
      const persisted = persistedUpdateDates();
      expect(persisted?.startDate).toEqual(
        startOfDay(new Date("2026-12-30T12:00:00.000Z")),
      );
      expect(persisted?.endDate).toEqual(
        endOfDay(new Date("2026-12-30T12:00:00.000Z")),
      );
      expectLocalCalendarDate(persisted?.startDate, 2026, 11, 30);
      expectLocalCalendarDate(persisted?.endDate, 2026, 11, 30);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forces SURVIVAL_ESCROW when an edited draft crosses 10 Pi and revalidates the bounty page", async () => {
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "QUICK_PLANTING",
    });
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.localBounty.updateMany.mockResolvedValue({ count: 1 });

    const result = await updateBountyHunt(baseUpdate({ totalBounty: 10 }));

    expect(result).toEqual({ success: true });
    expect(mocks.transaction.mock.calls[0][1]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(mocks.localBounty.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "bounty-1", paymentId: null, creatorId: CALLER.id },
        data: expect.objectContaining({
          mode: "SURVIVAL_ESCROW",
          totalBounty: 10,
        }),
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/app/local-bounty/bounty-1",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/local-bounty");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/local-bounty/active");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/app/local-bounty/creator/${CALLER.id}`,
    );
  });

  it("blocks edits while another deposit Payment for the bounty is active", async () => {
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "QUICK_PLANTING",
    });
    mocks.payment.findFirst.mockResolvedValue({ paymentId: "pay-active" });

    const result = await updateBountyHunt(baseUpdate({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error:
        "Another deposit payment is already in progress for this local bounty",
    });
    expect(mocks.localBounty.updateMany).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("blocks edits when trees already reference the Local Bounty", async () => {
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "QUICK_PLANTING",
    });
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.tree.count.mockResolvedValue(1);

    const result = await updateBountyHunt(baseUpdate({ totalBounty: 5 }));

    expect(result).toEqual({
      success: false,
      error: "This Local Bounty already has planted Trees and cannot be edited.",
    });
    expect(mocks.localBounty.updateMany).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("blocks edits whose end date has already passed", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));

      const tooOld = new Date(2026, 11, 27, 23, 59, 59);
      const past = await updateBountyHunt(
        baseUpdate({ startDate: tooOld, endDate: tooOld }),
      );
      expect(past).toEqual({
        success: false,
        error: "The past is not allowed",
      });
      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.localBounty.updateMany).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();

      const earlierToday = new Date(2026, 11, 28, 22, 0, 0);
      const earlierEnd = new Date(2026, 11, 28, 23, 0, 0);
      const expiredEnd = await updateBountyHunt(
        baseUpdate({ startDate: earlierToday, endDate: earlierEnd }),
      );
      expect(expiredEnd).toEqual({
        success: false,
        error: "End date must be in the future",
      });
      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.localBounty.updateMany).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries a P2034 serialization conflict and succeeds on a later attempt", async () => {
    const conflict = Object.assign(new Error("write conflict"), {
      code: "P2034",
    });
    mocks.transaction.mockRejectedValueOnce(conflict);
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "QUICK_PLANTING",
    });
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.localBounty.updateMany.mockResolvedValue({ count: 1 });

    const result = await updateBountyHunt(baseUpdate({ totalBounty: 5 }));

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.localBounty.updateMany).toHaveBeenCalledTimes(1);
  });

  it("blocks editing a funded or non-owned draft", async () => {
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: "pay-funded",
      mode: "QUICK_PLANTING",
    });
    const funded = await updateBountyHunt(baseUpdate({ totalBounty: 5 }));
    expect(funded).toEqual({
      success: false,
      error: "Only unfunded draft Local Bounties can be edited",
    });

    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: "someone-else",
      paymentId: null,
      mode: "QUICK_PLANTING",
    });
    const wrongOwner = await updateBountyHunt(baseUpdate({ totalBounty: 5 }));
    expect(wrongOwner).toEqual({
      success: false,
      error: "You can only edit Local Bounties you created",
    });
    expect(mocks.localBounty.updateMany).not.toHaveBeenCalled();
  });
});

describe("deleteBountyHunt lifecycle hardening", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          localBounty: mocks.localBounty,
          payment: mocks.payment,
          tree: mocks.tree,
          user: mocks.user,
        }),
    );
    mocks.localBounty.findUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
    });
  });

  it("blocks deletion while an active Payment exists", async () => {
    mocks.payment.findFirst.mockResolvedValue({ paymentId: "pay-active" });

    const result = await deleteBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
    });

    expect(result).toEqual({
      success: false,
      error:
        "Cannot delete this Local Bounty while a deposit payment is in progress",
    });
    expect(mocks.tree.count).not.toHaveBeenCalled();
    expect(mocks.localBounty.deleteMany).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it("blocks deletion when trees already reference the Local Bounty", async () => {
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.tree.count.mockResolvedValue(2);

    const result = await deleteBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
    });

    expect(result).toEqual({
      success: false,
      error:
        "This Local Bounty already has planted Trees and cannot be deleted.",
    });
    expect(mocks.localBounty.deleteMany).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it("retries a P2034 serialization conflict when deleting a draft", async () => {
    const conflict = Object.assign(new Error("write conflict"), {
      code: "P2034",
    });
    mocks.transaction.mockRejectedValueOnce(conflict);
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.tree.count.mockResolvedValue(0);
    mocks.localBounty.deleteMany.mockResolvedValue({ count: 1 });
    mocks.user.update.mockResolvedValue({ id: CALLER.id });

    const result = await deleteBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
    });

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(mocks.localBounty.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("refunds the creation stake when deleting an unfunded draft", async () => {
    mocks.payment.findFirst.mockResolvedValue(null);
    mocks.tree.count.mockResolvedValue(0);
    mocks.localBounty.deleteMany.mockResolvedValue({ count: 1 });
    mocks.user.update.mockResolvedValue({ id: CALLER.id });

    const result = await deleteBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
    });

    expect(result).toEqual({ success: true });
    expect(mocks.transaction.mock.calls[0][1]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(mocks.localBounty.deleteMany).toHaveBeenCalledWith({
      where: { id: "bounty-1", paymentId: null, creatorId: CALLER.id },
    });
    expect(mocks.user.update).toHaveBeenCalledWith({
      where: { id: CALLER.id },
      data: {
        points: { increment: localBountyLogicConfig.minCreatorPoints },
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/local-bounty");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/app/local-bounty/active");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/app/local-bounty/creator/${CALLER.id}`,
    );
  });
});
