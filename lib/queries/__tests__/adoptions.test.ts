import { describe, expect, it, vi } from "vitest";

import {
  mapPublicAdoptionGuardians,
  queryHexPublicAdoptionSummary,
  queryTreePublicAdoptionSummary,
} from "@/lib/queries/adoptions";

function createAdoptionsDb(rows: {
  tree?: unknown[];
  hex?: unknown[];
}) {
  return {
    treeAdoption: {
      findMany: vi.fn().mockResolvedValue(rows.tree ?? []),
    },
    hexAdoption: {
      findMany: vi.fn().mockResolvedValue(rows.hex ?? []),
    },
  };
}

function lastArgs(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls[mock.mock.calls.length - 1]?.[0];
}

const EARLY = new Date("2027-01-01T10:00:00.000Z");
const MID = new Date("2027-01-01T11:00:00.000Z");
const LATE = new Date("2027-01-01T12:00:00.000Z");

describe("queryTreePublicAdoptionSummary", () => {
  it("queries only ACTIVE adoptions in deterministic order with safe public fields", async () => {
    const db = createAdoptionsDb({ tree: [] });

    await queryTreePublicAdoptionSummary(db, "tree-1");

    const args = lastArgs(db.treeAdoption.findMany);
    expect(args).toMatchObject({
      where: { treeId: "tree-1", status: "ACTIVE" },
      orderBy: [{ activatedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    expect(args.select).toEqual({
      id: true,
      amountPi: true,
      potSharePi: true,
      escrowSharePi: true,
      dedication: true,
      isAnonymous: true,
      activatedAt: true,
      adopter: { select: { username: true } },
    });
    const serializedSelect = JSON.stringify(args.select);
    expect(serializedSelect).not.toContain("uid");
    expect(serializedSelect).not.toContain("accessToken");
    expect(serializedSelect).not.toContain("adopterUserId");
  });

  it("maps guardians, masks anonymous adopters, and marks the earliest guardian", async () => {
    const db = createAdoptionsDb({
      tree: [
        {
          id: "adoption-1",
          amountPi: 2,
          potSharePi: 0.2,
          escrowSharePi: 1.8,
          dedication: "  For Mom  ",
          isAnonymous: true,
          activatedAt: EARLY,
          adopter: { username: "hidden-adopter" },
        },
        {
          id: "adoption-2",
          amountPi: 5,
          potSharePi: 0.5,
          escrowSharePi: 4.5,
          dedication: null,
          isAnonymous: false,
          activatedAt: MID,
          adopter: { username: " @alice " },
        },
        {
          id: "adoption-3",
          amountPi: 0.1,
          potSharePi: 0.01,
          escrowSharePi: 0.09,
          dedication: "   ",
          isAnonymous: false,
          activatedAt: LATE,
          adopter: { username: null },
        },
        {
          id: "adoption-4",
          amountPi: 0.2,
          potSharePi: 0.02,
          escrowSharePi: 0.18,
          dedication: "For the ridge",
          isAnonymous: false,
          activatedAt: LATE,
          adopter: { username: "bob" },
        },
      ],
    });

    const summary = await queryTreePublicAdoptionSummary(db, "tree-1");

    expect(summary.activeCount).toBe(4);
    expect(summary.totalBackedPi).toBe(7.3);
    expect(summary.totalSurvivalBonusPi).toBe(6.57);
    expect(summary.guardians).toEqual([
      {
        id: "adoption-1",
        displayName: "Anonymous Guardian",
        isFirstGuardian: true,
        amountPi: 2,
        dedication: "For Mom",
        activatedAt: EARLY.toISOString(),
      },
      {
        id: "adoption-2",
        displayName: "@alice",
        isFirstGuardian: false,
        amountPi: 5,
        dedication: null,
        activatedAt: MID.toISOString(),
      },
      {
        id: "adoption-3",
        displayName: "Pi Guardian",
        isFirstGuardian: false,
        amountPi: 0.1,
        dedication: null,
        activatedAt: LATE.toISOString(),
      },
      {
        id: "adoption-4",
        displayName: "@bob",
        isFirstGuardian: false,
        amountPi: 0.2,
        dedication: "For the ridge",
        activatedAt: LATE.toISOString(),
      },
    ]);
    expect(summary.guardians[0]?.displayName).not.toContain("hidden-adopter");
  });

  it("skips malformed rows defensively and returns zeros when empty", async () => {
    const db = createAdoptionsDb({
      tree: [null, { id: "" }, { id: "ok", amountPi: 1, escrowSharePi: 0.9 }],
    });

    const summary = await queryTreePublicAdoptionSummary(db, "tree-1");
    expect(summary.activeCount).toBe(1);
    expect(summary.guardians[0]).toMatchObject({
      id: "ok",
      displayName: "Pi Guardian",
      isFirstGuardian: true,
    });

    const emptyDb = createAdoptionsDb({});
    await expect(
      queryTreePublicAdoptionSummary(emptyDb, "missing"),
    ).resolves.toEqual({
      activeCount: 0,
      totalBackedPi: 0,
      totalSurvivalBonusPi: 0,
      guardians: [],
    });
  });
});

describe("queryHexPublicAdoptionSummary", () => {
  it("queries only ACTIVE badge-active hex adoptions with safe fields and ordering", async () => {
    const db = createAdoptionsDb({ hex: [] });

    await queryHexPublicAdoptionSummary(db, "8828308281fffff");

    const args = lastArgs(db.hexAdoption.findMany);
    expect(args).toMatchObject({
      where: {
        h3Res8: "8828308281fffff",
        status: "ACTIVE",
        badgeActive: true,
      },
      orderBy: [{ activatedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    expect(args.select).toEqual({
      id: true,
      amountPi: true,
      dedication: true,
      isAnonymous: true,
      activatedAt: true,
      adopter: { select: { username: true } },
    });
    const serializedSelect = JSON.stringify(args.select);
    expect(serializedSelect).not.toContain("uid");
    expect(serializedSelect).not.toContain("accessToken");
    expect(serializedSelect).not.toContain("adopterUserId");
  });

  it("sums backed Pi and applies the same anonymous/first-guardian rules", async () => {
    const db = createAdoptionsDb({
      hex: [
        {
          id: "hex-1",
          amountPi: 10,
          dedication: "Neighborhood canopy",
          isAnonymous: false,
          activatedAt: EARLY,
          adopter: { username: "carol" },
        },
        {
          id: "hex-2",
          amountPi: 5.5,
          dedication: null,
          isAnonymous: true,
          activatedAt: MID,
          adopter: { username: "dave" },
        },
        {
          id: "hex-3",
          amountPi: 20,
          dedication: "For the kids",
          isAnonymous: false,
          activatedAt: LATE,
          adopter: { username: null },
        },
      ],
    });

    const summary = await queryHexPublicAdoptionSummary(db, "8828308281fffff");

    expect(summary.activeCount).toBe(3);
    expect(summary.totalBackedPi).toBe(35.5);
    expect(summary.guardians).toEqual([
      {
        id: "hex-1",
        displayName: "@carol",
        isFirstGuardian: true,
        amountPi: 10,
        dedication: "Neighborhood canopy",
        activatedAt: EARLY.toISOString(),
      },
      {
        id: "hex-2",
        displayName: "Anonymous Guardian",
        isFirstGuardian: false,
        amountPi: 5.5,
        dedication: null,
        activatedAt: MID.toISOString(),
      },
      {
        id: "hex-3",
        displayName: "Pi Guardian",
        isFirstGuardian: false,
        amountPi: 20,
        dedication: "For the kids",
        activatedAt: LATE.toISOString(),
      },
    ]);
  });

  it("maps invalid rows defensively without exposing the adopter username", () => {
    const guardians = mapPublicAdoptionGuardians([
      {
        id: "g-1",
        amountPi: 1,
        isAnonymous: true,
        activatedAt: "2027-01-01T00:00:00.000Z",
        adopter: { username: "secret" },
      },
    ]);
    expect(guardians).toEqual([
      {
        id: "g-1",
        displayName: "Anonymous Guardian",
        isFirstGuardian: true,
        amountPi: 1,
        dedication: null,
        activatedAt: "2027-01-01T00:00:00.000Z",
      },
    ]);
  });
});
