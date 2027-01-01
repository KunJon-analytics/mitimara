import { endOfDay, startOfDay } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const userFindUnique = vi.fn();
  const localBountyCount = vi.fn();
  const userUpdate = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    user: { findUnique: userFindUnique, update: userUpdate },
    localBounty: { count: localBountyCount },
    $transaction: transaction,
  };
  return {
    requireCaller: vi.fn(),
    userFindUnique,
    localBountyCount,
    userUpdate,
    transaction,
    prisma,
    revalidatePath: vi.fn(),
  };
});

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
  prisma: mocks.prisma,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { createBounty } from "@/actions/local-bounty/create-bounty";
import {
  MAX_LOCAL_BOUNTY_PI,
  localBountyLogicConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import {
  createBountySchema,
  formASchema,
  formBSchema,
  fromUtcCalendarDate,
  getCreateDefaultValues,
  toUtcNoonCalendarDate,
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

function persistedCreateDates() {
  const call = mocks.userUpdate.mock.calls[0]?.[0] as
    | {
        data: {
          createdBounties: {
            create: { startDate: Date; endDate: Date };
          };
        };
      }
    | undefined;
  return call?.data.createdBounties.create;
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

function parseDateSchemas(startDate: Date, endDate: Date) {
  return {
    create: createBountySchema.safeParse(baseParams({ startDate, endDate })),
    formB: formBSchema.safeParse({
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 5,
      startDate,
      endDate,
    }),
    update: updateBountySchema.safeParse({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 5,
      startDate,
      endDate,
    }),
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

  it("defaults sweepEmptyTranchesToGlobal to false and accepts explicit opt-in", () => {
    const defaultCreate = createBountySchema.safeParse(baseParams());
    expect(defaultCreate.success).toBe(true);
    if (defaultCreate.success) {
      expect(defaultCreate.data.sweepEmptyTranchesToGlobal).toBe(false);
    }

    const optedIn = createBountySchema.safeParse(
      baseParams({ sweepEmptyTranchesToGlobal: true }),
    );
    expect(optedIn.success).toBe(true);
    if (optedIn.success) {
      expect(optedIn.data.sweepEmptyTranchesToGlobal).toBe(true);
    }

    const formBDefault = formBSchema.safeParse({
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 10,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
    });
    expect(formBDefault.success).toBe(true);
    if (formBDefault.success) {
      expect(formBDefault.data.sweepEmptyTranchesToGlobal).toBe(false);
    }
    expect(getCreateDefaultValues().sweepEmptyTranchesToGlobal).toBe(false);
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

  it("accepts a UTC+8 client's today midnight and rejects its yesterday on a UTC server", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T02:00:00.000Z"));
      const todayMidnight = new Date("2026-12-28T16:00:00.000Z");
      const yesterdayMidnight = new Date("2026-12-27T16:00:00.000Z");

      const accepted = parseDateSchemas(todayMidnight, todayMidnight);
      expect(accepted.create.success).toBe(true);
      expect(accepted.formB.success).toBe(true);
      expect(accepted.update.success).toBe(true);

      const rejected = parseDateSchemas(yesterdayMidnight, yesterdayMidnight);
      for (const result of [
        rejected.create,
        rejected.formB,
        rejected.update,
      ]) {
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues.map((issue) => issue.message)).toContain(
            "The past is not allowed",
          );
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("accepts a UTC-5 client's today midnight and rejects its yesterday on a UTC server", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T03:00:00.000Z"));
      const todayMidnight = new Date("2026-12-28T05:00:00.000Z");
      const yesterdayMidnight = new Date("2026-12-27T05:00:00.000Z");

      const accepted = parseDateSchemas(todayMidnight, todayMidnight);
      expect(accepted.create.success).toBe(true);
      expect(accepted.formB.success).toBe(true);
      expect(accepted.update.success).toBe(true);

      const rejected = parseDateSchemas(yesterdayMidnight, yesterdayMidnight);
      for (const result of [
        rejected.create,
        rejected.formB,
        rejected.update,
      ]) {
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues.map((issue) => issue.message)).toContain(
            "The past is not allowed",
          );
        }
      }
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

  it("rejects bounties above MAX_LOCAL_BOUNTY_PI and amounts with more than 7 decimal places", () => {
    expect(MAX_LOCAL_BOUNTY_PI).toBe(100_000);

    for (const totalBounty of [100_000.01, 100_001]) {
      const createResult = createBountySchema.safeParse(
        baseParams({ totalBounty }),
      );
      expect(createResult.success, `create ${totalBounty}`).toBe(false);

      const formBResult = formBSchema.safeParse({
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty,
        startDate: new Date(Date.now() + 60_000),
        endDate: new Date(Date.now() + 86_400_000),
      });
      expect(formBResult.success, `formB ${totalBounty}`).toBe(false);

      const updateResult = updateBountySchema.safeParse({
        accessToken: "tok-1",
        id: "bounty-1",
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty,
        startDate: new Date(Date.now() + 60_000),
        endDate: new Date(Date.now() + 86_400_000),
      });
      expect(updateResult.success, `update ${totalBounty}`).toBe(false);
    }

    const tooPrecise = createBountySchema.safeParse(
      baseParams({ totalBounty: 1.00000001 }),
    );
    expect(tooPrecise.success).toBe(false);
    if (!tooPrecise.success) {
      expect(tooPrecise.error.issues.map((issue) => issue.message)).toContain(
        "Total bounty can have at most 7 decimal places.",
      );
    }

    const tooPreciseFormB = formBSchema.safeParse({
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 1.00000001,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
    });
    expect(tooPreciseFormB.success).toBe(false);

    const tooPreciseUpdate = updateBountySchema.safeParse({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 1.00000001,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
    });
    expect(tooPreciseUpdate.success).toBe(false);

    for (const totalBounty of [1.0000001, 99999.9999999]) {
      expect(
        createBountySchema.safeParse(baseParams({ totalBounty })).success,
        `create ${totalBounty}`,
      ).toBe(true);
      expect(
        formBSchema.safeParse({
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty,
          startDate: new Date(Date.now() + 60_000),
          endDate: new Date(Date.now() + 86_400_000),
        }).success,
        `formB ${totalBounty}`,
      ).toBe(true);
      expect(
        updateBountySchema.safeParse({
          accessToken: "tok-1",
          id: "bounty-1",
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty,
          startDate: new Date(Date.now() + 60_000),
          endDate: new Date(Date.now() + 86_400_000),
        }).success,
        `update ${totalBounty}`,
      ).toBe(true);
    }
  });

  it("rejects dates older than 24 hours and accepts today 00:00:00 for start and end dates", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
      const today = new Date(2026, 11, 29, 0, 0, 0);
      const tooOld = new Date(2026, 11, 27, 23, 59, 59);
      const later = new Date(2026, 11, 30, 12, 0, 0);

      expect(
        createBountySchema.safeParse(
          baseParams({ startDate: today, endDate: today }),
        ).success,
      ).toBe(true);
      expect(
        formBSchema.safeParse({
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty: 5,
          startDate: today,
          endDate: today,
        }).success,
      ).toBe(true);
      expect(
        updateBountySchema.safeParse({
          accessToken: "tok-1",
          id: "bounty-1",
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty: 5,
          startDate: today,
          endDate: today,
        }).success,
      ).toBe(true);

      const createPastStart = createBountySchema.safeParse(
        baseParams({ startDate: tooOld, endDate: later }),
      );
      expect(createPastStart.success).toBe(false);
      if (!createPastStart.success) {
        expect(createPastStart.error.issues.map((issue) => issue.message)).toContain(
          "The past is not allowed",
        );
      }
      const createPastEnd = createBountySchema.safeParse(
        baseParams({ startDate: today, endDate: tooOld }),
      );
      expect(createPastEnd.success).toBe(false);
      if (!createPastEnd.success) {
        expect(createPastEnd.error.issues.map((issue) => issue.message)).toContain(
          "The past is not allowed",
        );
      }

      for (const dates of [
        { startDate: tooOld, endDate: later },
        { startDate: today, endDate: tooOld },
      ]) {
        const formBResult = formBSchema.safeParse({
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty: 5,
          ...dates,
        });
        expect(formBResult.success).toBe(false);
        if (!formBResult.success) {
          expect(formBResult.error.issues.map((issue) => issue.message)).toContain(
            "The past is not allowed",
          );
        }

        const updateResult = updateBountySchema.safeParse({
          accessToken: "tok-1",
          id: "bounty-1",
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty: 5,
          ...dates,
        });
        expect(updateResult.success).toBe(false);
        if (!updateResult.success) {
          expect(updateResult.error.issues.map((issue) => issue.message)).toContain(
            "The past is not allowed",
          );
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows 1-day drives where start date equals end date", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
      const today = new Date(2026, 11, 29, 9, 0, 0);
      const future = new Date(2027, 0, 15, 9, 0, 0);

      for (const day of [today, future]) {
        expect(
          createBountySchema.safeParse(
            baseParams({ startDate: day, endDate: day }),
          ).success,
        ).toBe(true);
        expect(
          formBSchema.safeParse({
            title: "Park cleanup",
            description: "Plant trees together",
            totalBounty: 5,
            startDate: day,
            endDate: day,
          }).success,
        ).toBe(true);
        expect(
          updateBountySchema.safeParse({
            accessToken: "tok-1",
            id: "bounty-1",
            title: "Park cleanup",
            description: "Plant trees together",
            totalBounty: 5,
            startDate: day,
            endDate: day,
          }).success,
        ).toBe(true);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an end date before the start date with the inclusive range message", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
      const today = new Date(2026, 11, 29, 9, 0, 0);
      const tomorrow = new Date(2026, 11, 30, 9, 0, 0);

      const createResult = createBountySchema.safeParse(
        baseParams({ startDate: tomorrow, endDate: today }),
      );
      expect(createResult.success).toBe(false);
      if (!createResult.success) {
        expect(createResult.error.issues.map((issue) => issue.message)).toContain(
          "End date cannot be before start date",
        );
      }

      const formBResult = formBSchema.safeParse({
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty: 5,
        startDate: tomorrow,
        endDate: today,
      });
      expect(formBResult.success).toBe(false);
      if (!formBResult.success) {
        expect(formBResult.error.issues.map((issue) => issue.message)).toContain(
          "End date cannot be before start date",
        );
      }

      const updateResult = updateBountySchema.safeParse({
        accessToken: "tok-1",
        id: "bounty-1",
        title: "Park cleanup",
        description: "Plant trees together",
        totalBounty: 5,
        startDate: tomorrow,
        endDate: today,
      });
      expect(updateResult.success).toBe(false);
      if (!updateResult.success) {
        expect(updateResult.error.issues.map((issue) => issue.message)).toContain(
          "End date cannot be before start date",
        );
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("accepts radius 1000 km and rejects values above with the at-most message", () => {
    expect(
      createBountySchema.safeParse(baseParams({ radius: 1000 })).success,
    ).toBe(true);
    const createTooWide = createBountySchema.safeParse(
      baseParams({ radius: 1000.1 }),
    );
    expect(createTooWide.success).toBe(false);
    if (!createTooWide.success) {
      expect(createTooWide.error.issues.map((issue) => issue.message)).toContain(
        "Radius must be at most 1000 km.",
      );
    }

    const formABase = {
      accessToken: "tok-1",
      centerLatitude: 40.7128,
      centerLongitude: -74.006,
    };
    expect(
      formASchema.safeParse({ ...formABase, radius: 1000 }).success,
    ).toBe(true);
    const formATooWide = formASchema.safeParse({
      ...formABase,
      radius: 1000.1,
    });
    expect(formATooWide.success).toBe(false);
    if (!formATooWide.success) {
      expect(formATooWide.error.issues.map((issue) => issue.message)).toContain(
        "Radius must be at most 1000 km.",
      );
    }
  });

  it("round-trips stored UTC calendar day timestamps without ±1 day drift", () => {
    const storedInputs: Array<Date | string> = [
      new Date("2026-12-30T00:00:00.000Z"),
      "2026-12-30T00:00:00.000Z",
      new Date("2026-12-30T23:59:59.999Z"),
      "2026-12-30T23:59:59.999Z",
    ];

    for (const input of storedInputs) {
      const roundTripped = toUtcNoonCalendarDate(fromUtcCalendarDate(input));
      expect(roundTripped.toISOString()).toBe("2026-12-30T12:00:00.000Z");
    }
  });

  it("hydrates an untouched today-UTC draft after 12:00Z without rejecting it as past", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T18:00:00.000Z"));
      for (const stored of [
        "2026-12-29T00:00:00.000Z",
        "2026-12-29T23:59:59.999Z",
      ]) {
        const normalized = toUtcNoonCalendarDate(fromUtcCalendarDate(stored));
        expect(normalized.toISOString()).toBe("2026-12-29T12:00:00.000Z");

        const result = updateBountySchema.safeParse({
          accessToken: "tok-1",
          id: "bounty-1",
          title: "Park cleanup",
          description: "Plant trees together",
          totalBounty: 5,
          startDate: normalized,
          endDate: normalized,
        });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.startDate.toISOString()).toBe(
            "2026-12-29T12:00:00.000Z",
          );
          expect(result.data.endDate.toISOString()).toBe(
            "2026-12-29T12:00:00.000Z",
          );
        }
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns invalid dates without throwing for invalid date inputs", () => {
    const invalid = new Date("not-a-date");

    const fromInvalidDate = fromUtcCalendarDate(invalid);
    expect(Number.isNaN(fromInvalidDate.getTime())).toBe(true);
    const fromInvalidString = fromUtcCalendarDate("not-a-date");
    expect(Number.isNaN(fromInvalidString.getTime())).toBe(true);

    const toInvalidDate = toUtcNoonCalendarDate(new Date(Number.NaN));
    expect(Number.isNaN(toInvalidDate.getTime())).toBe(true);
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
    mocks.userFindUnique.mockResolvedValue({
      points: CALLER.points,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
    mocks.userUpdate.mockResolvedValue({
      createdBounties: [{ id: "bounty-1" }],
    });
    mocks.transaction.mockImplementation(
      async (
        fn: (tx: {
          user: {
            findUnique: typeof mocks.userFindUnique;
            update: typeof mocks.userUpdate;
          };
          localBounty: { count: typeof mocks.localBountyCount };
        }) => Promise<unknown>,
        options?: unknown,
      ) => {
        void options;
        return fn({
          user: {
            findUnique: mocks.userFindUnique,
            update: mocks.userUpdate,
          },
          localBounty: { count: mocks.localBountyCount },
        });
      },
    );
  });

  it("maps local calendar dates to UTC noon without drifting across day boundaries", () => {
    expect(
      toUtcNoonCalendarDate(new Date(2026, 11, 29, 0, 0, 0)).toISOString(),
    ).toBe("2026-12-29T12:00:00.000Z");
    expect(
      toUtcNoonCalendarDate(new Date(2026, 11, 29, 23, 59, 59)).toISOString(),
    ).toBe("2026-12-29T12:00:00.000Z");
    expect(
      toUtcNoonCalendarDate(new Date(2026, 11, 31, 23, 59, 59)).toISOString(),
    ).toBe("2026-12-31T12:00:00.000Z");
    expect(
      toUtcNoonCalendarDate(new Date(2027, 0, 1, 0, 0, 0)).toISOString(),
    ).toBe("2027-01-01T12:00:00.000Z");
  });

  it("persists a UTC+8 client's 1-day Dec 29 drive on 2026-12-29 (not Dec 28 or Dec 30)", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T02:00:00.000Z"));
      const normalized = toUtcNoonCalendarDate(new Date(2026, 11, 29, 0, 0, 0));
      expect(normalized.toISOString()).toBe("2026-12-29T12:00:00.000Z");

      const result = await createBounty(
        baseParams({ startDate: normalized, endDate: normalized }),
      );

      expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
      const persisted = persistedCreateDates();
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

  it("persists a UTC-5 client's Dec 30 date on 2026-12-30 (not Dec 31)", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-29T15:00:00.000Z"));
      const normalized = toUtcNoonCalendarDate(new Date(2026, 11, 30, 0, 0, 0));
      expect(normalized.toISOString()).toBe("2026-12-30T12:00:00.000Z");

      const result = await createBounty(
        baseParams({ startDate: normalized, endDate: normalized }),
      );

      expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
      const persisted = persistedCreateDates();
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

  it("defaults mode to SURVIVAL_ESCROW for bounties of 10 Pi or more and persists it", async () => {
    const result = await createBounty(baseParams({ totalBounty: 10 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: CALLER.id,
          points: { gte: localBountyLogicConfig.minCreatorPoints },
          trustScore: { gte: localBountyLogicConfig.minCreatorTrustScore },
          trustTier: { not: "RESTRICTED" },
        },
        data: expect.objectContaining({
          createdBounties: {
            create: expect.objectContaining({
              mode: "SURVIVAL_ESCROW",
              totalBounty: 10,
              sweepEmptyTranchesToGlobal: false,
              taxRateApplied: localBountyLogicConfig.tax,
              maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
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
              sweepEmptyTranchesToGlobal: false,
              taxRateApplied: localBountyLogicConfig.tax,
              maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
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

  it("forwards the first schema issue message for amount precision and past dates", async () => {
    const tooPrecise = await createBounty(
      baseParams({ totalBounty: 1.00000001 }),
    );
    expect(tooPrecise).toEqual({
      success: false,
      error: "Total bounty can have at most 7 decimal places.",
    });

    const pastDate = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      new Date().getDate() - 2,
      23,
      59,
      59,
    );
    const past = await createBounty(baseParams({ startDate: pastDate }));
    expect(past).toEqual({
      success: false,
      error: "The past is not allowed",
    });
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});
