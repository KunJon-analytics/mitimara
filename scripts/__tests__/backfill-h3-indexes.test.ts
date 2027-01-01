import { latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  parseBackfillArgs,
  runBackfillH3Indexes,
  type BackfillH3Db,
} from "@/scripts/backfill-h3-indexes";
import {
  RES_PRIVACY,
  RES_ZONE,
  indexTreeLocation,
} from "@/lib/geo/h3";

type TreeSourceRow = {
  id: string;
  latitude: number;
  longitude: number;
  h3Res6: string | null;
  h3Res7: string | null;
  h3Res8: string | null;
  h3Res9: string | null;
  h3Res10: string | null;
  status: string;
  isAuthentic: boolean;
  rewardClaimed: boolean;
  updatedAt: Date;
};

type MilestoneVerificationSourceRow = {
  id: string;
  verifierLatitude: number | null;
  verifierLongitude: number | null;
  verifierH3Res7: string | null;
  treeIsAuthentic: boolean;
  rewardSettled: boolean;
  distanceMeters: number | null;
  updatedAt: Date;
};

type LocalBountySourceRow = {
  id: string;
  radius: number;
  centerLatitude: number;
  centerLongitude: number;
  boundaryGeoJson: unknown;
  h3Coverage: string[];
  h3Resolution: number | null;
  totalBounty: number;
  bountyClaimed: number;
  updatedAt: Date;
};

type UpdateCall = {
  entity: "tree" | "milestoneVerification" | "localBounty";
  where: Record<string, unknown>;
  data: Record<string, unknown>;
};

type FakeDb = BackfillH3Db & {
  updateCalls: UpdateCall[];
  trees: TreeSourceRow[];
  verifications: MilestoneVerificationSourceRow[];
  bounties: LocalBountySourceRow[];
};

function createFakeDb(): FakeDb {
  const trees: TreeSourceRow[] = [
    {
      id: "tree-1",
      latitude: 6.5244,
      longitude: 3.3792,
      h3Res6: null,
      h3Res7: null,
      h3Res8: null,
      h3Res9: null,
      h3Res10: null,
      status: "VERIFIED",
      isAuthentic: true,
      rewardClaimed: true,
      updatedAt: new Date("2026-01-01T01:02:03.000Z"),
    },
    {
      id: "tree-2",
      latitude: 6.6,
      longitude: 3.4,
      h3Res6: null,
      h3Res7: null,
      h3Res8: null,
      h3Res9: latLngToCell(6.6, 3.4, RES_PRIVACY),
      h3Res10: null,
      status: "PLANTED",
      isAuthentic: false,
      rewardClaimed: false,
      updatedAt: new Date("2026-02-04T05:06:07.000Z"),
    },
  ];

  const verifications: MilestoneVerificationSourceRow[] = [
    {
      id: "mv-1",
      verifierLatitude: 6.5244,
      verifierLongitude: 3.3792,
      verifierH3Res7: null,
      treeIsAuthentic: true,
      rewardSettled: true,
      distanceMeters: 12,
      updatedAt: new Date("2026-03-05T04:03:02.000Z"),
    },
    {
      id: "mv-2",
      verifierLatitude: null,
      verifierLongitude: null,
      verifierH3Res7: null,
      treeIsAuthentic: false,
      rewardSettled: false,
      distanceMeters: null,
      updatedAt: new Date("2026-03-06T04:03:02.000Z"),
    },
  ];

  const bounties: LocalBountySourceRow[] = [
    {
      id: "bounty-small",
      radius: 5,
      centerLatitude: 6.5244,
      centerLongitude: 3.3792,
      boundaryGeoJson: null,
      h3Coverage: [],
      h3Resolution: null,
      totalBounty: 100,
      bountyClaimed: 25,
      updatedAt: new Date("2026-04-07T03:02:01.000Z"),
    },
    {
      id: "bounty-large",
      radius: 100,
      centerLatitude: 6.5244,
      centerLongitude: 3.3792,
      boundaryGeoJson: null,
      h3Coverage: [],
      h3Resolution: null,
      totalBounty: 200,
      bountyClaimed: 0,
      updatedAt: new Date("2026-04-08T03:02:01.000Z"),
    },
    {
      id: "bounty-polygon",
      radius: 1,
      centerLatitude: 6.5244,
      centerLongitude: 3.3792,
      boundaryGeoJson: {
        type: "Polygon",
        coordinates: [
          [
            [3.3742, 6.5194],
            [3.3842, 6.5194],
            [3.3842, 6.5294],
            [3.3742, 6.5294],
            [3.3742, 6.5194],
          ],
        ],
      },
      h3Coverage: [],
      h3Resolution: null,
      totalBounty: 50,
      bountyClaimed: 0,
      updatedAt: new Date("2026-04-09T03:02:01.000Z"),
    },
    {
      id: "bounty-malformed",
      radius: 3,
      centerLatitude: 6.5244,
      centerLongitude: 3.3792,
      boundaryGeoJson: {
        type: "Polygon",
        coordinates: [[[0, 0], [1, 0], [1, 1]]],
      },
      h3Coverage: [],
      h3Resolution: null,
      totalBounty: 10,
      bountyClaimed: 0,
      updatedAt: new Date("2026-04-10T03:02:01.000Z"),
    },
  ];

  const updateCalls: UpdateCall[] = [];

  function matchesWhere(
    row: Record<string, unknown>,
    where: Record<string, unknown>,
  ): boolean {
    if (where.id !== undefined && row.id !== where.id) return false;
    if (where.verifierH3Res7 === null && row.verifierH3Res7 !== null) {
      return false;
    }
    if (where.h3Resolution === null && row.h3Resolution !== null) {
      return false;
    }
    return true;
  }

  const db: FakeDb = {
    updateCalls,
    trees,
    verifications,
    bounties,
    tree: {
      async findMany() {
        return trees
          .filter(
            (row) =>
              row.h3Res6 === null ||
              row.h3Res7 === null ||
              row.h3Res8 === null ||
              row.h3Res9 === null ||
              row.h3Res10 === null,
          )
          .map((row) => ({
            id: row.id,
            latitude: row.latitude,
            longitude: row.longitude,
            h3Res6: row.h3Res6,
            h3Res7: row.h3Res7,
            h3Res8: row.h3Res8,
            h3Res9: row.h3Res9,
            h3Res10: row.h3Res10,
            updatedAt: row.updatedAt,
          }));
      },
      async updateMany(args) {
        updateCalls.push({
          entity: "tree",
          where: args.where,
          data: args.data,
        });
        let count = 0;
        for (const row of trees) {
          if (matchesWhere(row as unknown as Record<string, unknown>, args.where)) {
            Object.assign(row, args.data);
            count += 1;
          }
        }
        return { count };
      },
    },
    milestoneVerification: {
      async findMany() {
        return verifications
          .filter(
            (row) =>
              row.verifierH3Res7 === null &&
              row.verifierLatitude !== null &&
              row.verifierLongitude !== null,
          )
          .map((row) => ({
            id: row.id,
            verifierLatitude: row.verifierLatitude,
            verifierLongitude: row.verifierLongitude,
            updatedAt: row.updatedAt,
          }));
      },
      async updateMany(args) {
        updateCalls.push({
          entity: "milestoneVerification",
          where: args.where,
          data: args.data,
        });
        let count = 0;
        for (const row of verifications) {
          if (matchesWhere(row as unknown as Record<string, unknown>, args.where)) {
            Object.assign(row, args.data);
            count += 1;
          }
        }
        return { count };
      },
    },
    localBounty: {
      async findMany() {
        return bounties
          .filter((row) => row.h3Resolution === null && row.h3Coverage.length === 0)
          .map((row) => ({
            id: row.id,
            radius: row.radius,
            centerLatitude: row.centerLatitude,
            centerLongitude: row.centerLongitude,
            boundaryGeoJson: row.boundaryGeoJson,
            updatedAt: row.updatedAt,
          }));
      },
      async updateMany(args) {
        updateCalls.push({
          entity: "localBounty",
          where: args.where,
          data: args.data,
        });
        let count = 0;
        for (const row of bounties) {
          if (matchesWhere(row as unknown as Record<string, unknown>, args.where)) {
            Object.assign(row, args.data);
            count += 1;
          }
        }
        return { count };
      },
    },
  };

  return db;
}

describe("parseBackfillArgs", () => {
  it("defaults to dry-run and accepts --apply / --dry-run", () => {
    expect(parseBackfillArgs([])).toEqual({ apply: false });
    expect(parseBackfillArgs(["--dry-run"])).toEqual({ apply: false });
    expect(parseBackfillArgs(["--apply"])).toEqual({ apply: true });
    expect(parseBackfillArgs(["--apply", "--dry-run"])).toEqual({
      apply: false,
    });
    expect(parseBackfillArgs(["--wat"])).toBeNull();
  });
});

describe("runBackfillH3Indexes", () => {
  it("performs zero writes in dry-run and reports planned work", async () => {
    const db = createFakeDb();
    const logs: string[] = [];
    const summary = await runBackfillH3Indexes(db, {
      apply: false,
      log: (line) => logs.push(line),
    });

    expect(summary.mode).toBe("dry-run");
    expect(summary.trees.scanned).toBe(2);
    expect(summary.trees.planned).toBe(2);
    expect(summary.trees.updated).toBe(0);
    expect(summary.milestoneVerifications.scanned).toBe(1);
    expect(summary.milestoneVerifications.planned).toBe(1);
    expect(summary.milestoneVerifications.updated).toBe(0);
    expect(summary.localBounties.scanned).toBe(4);
    expect(summary.localBounties.planned).toBe(2);
    expect(summary.localBounties.updated).toBe(0);
    expect(summary.localBounties.skippedLargeRadius).toBe(1);
    expect(summary.localBounties.skippedMalformedBoundary).toBe(1);
    expect(summary.updated).toBe(0);
    expect(summary.failed).toBe(0);

    expect(db.updateCalls).toEqual([]);
    expect(db.trees.every((row) => row.h3Res10 === null)).toBe(true);
    expect(
      db.verifications.every((row) => row.verifierH3Res7 === null),
    ).toBe(true);
    expect(db.bounties.every((row) => row.h3Resolution === null)).toBe(true);
    expect(logs.some((line) => line.includes("[dry-run]"))).toBe(true);
  });

  it("backfills trees, verifications, and bounties without touching statuses or outcomes", async () => {
    const db = createFakeDb();
    const originalUpdatedAt = new Map<string, Date>();
    for (const row of db.trees) originalUpdatedAt.set(row.id, row.updatedAt);
    for (const row of db.verifications) {
      originalUpdatedAt.set(row.id, row.updatedAt);
    }
    for (const row of db.bounties) originalUpdatedAt.set(row.id, row.updatedAt);
    const summary = await runBackfillH3Indexes(db, {
      apply: true,
      log: () => undefined,
    });

    expect(summary.mode).toBe("apply");
    expect(summary.trees.updated).toBe(2);
    expect(summary.milestoneVerifications.updated).toBe(1);
    expect(summary.localBounties.updated).toBe(2);
    expect(summary.localBounties.skippedLargeRadius).toBe(1);
    expect(summary.localBounties.skippedMalformedBoundary).toBe(1);
    expect(summary.failed).toBe(0);

    // Tree H3 indexes populated from coordinates; historical fields untouched.
    const tree1 = db.trees[0];
    const expectedTree1 = indexTreeLocation(tree1.latitude, tree1.longitude);
    expect(tree1.h3Res6).toBe(expectedTree1.h3Res6);
    expect(tree1.h3Res7).toBe(expectedTree1.h3Res7);
    expect(tree1.h3Res8).toBe(expectedTree1.h3Res8);
    expect(tree1.h3Res9).toBe(expectedTree1.h3Res9);
    expect(tree1.h3Res10).toBe(expectedTree1.h3Res10);
    expect(tree1.status).toBe("VERIFIED");
    expect(tree1.isAuthentic).toBe(true);
    expect(tree1.rewardClaimed).toBe(true);

    const tree2 = db.trees[1];
    const expectedTree2 = indexTreeLocation(tree2.latitude, tree2.longitude);
    expect(tree2.h3Res6).toBe(expectedTree2.h3Res6);
    expect(tree2.h3Res10).toBe(expectedTree2.h3Res10);
    expect(tree2.status).toBe("PLANTED");
    expect(tree2.isAuthentic).toBe(false);
    expect(tree2.rewardClaimed).toBe(false);

    // Milestone verification gets Res-7 verifier cell; outcomes untouched.
    const mv1 = db.verifications[0];
    expect(mv1.verifierH3Res7).toBe(expectedTree1.h3Res7);
    expect(mv1.treeIsAuthentic).toBe(true);
    expect(mv1.rewardSettled).toBe(true);
    expect(mv1.distanceMeters).toBe(12);
    const mv2 = db.verifications[1];
    expect(mv2.verifierH3Res7).toBeNull();

    // Small circle bounty gets Res-8 coverage including its center cell.
    const small = db.bounties.find((b) => b.id === "bounty-small")!;
    expect(small.h3Resolution).toBe(RES_ZONE);
    expect(small.h3Coverage.length).toBeGreaterThan(0);
    expect(small.h3Coverage).toContain(
      latLngToCell(small.centerLatitude, small.centerLongitude, RES_ZONE),
    );
    expect(small.totalBounty).toBe(100);
    expect(small.bountyClaimed).toBe(25);

    // Polygon bounty gets coverage including its center point cell.
    const polygon = db.bounties.find((b) => b.id === "bounty-polygon")!;
    expect(polygon.h3Resolution).toBe(RES_ZONE);
    expect(polygon.h3Coverage).toContain(
      latLngToCell(6.5244, 3.3792, RES_ZONE),
    );

    // Large-radius and malformed boundaries remain untouched.
    const large = db.bounties.find((b) => b.id === "bounty-large")!;
    expect(large.h3Resolution).toBeNull();
    expect(large.h3Coverage).toEqual([]);
    const malformed = db.bounties.find((b) => b.id === "bounty-malformed")!;
    expect(malformed.h3Resolution).toBeNull();
    expect(malformed.h3Coverage).toEqual([]);

    // Safeguard 5: no update payload ever includes status/outcome fields.
    const forbiddenKeys = [
      "status",
      "isAuthentic",
      "rewardClaimed",
      "dateVerified",
      "treeIsAuthentic",
      "rewardSettled",
      "distanceMeters",
      "bountyClaimed",
      "totalBounty",
      "paymentId",
    ];
    for (const call of db.updateCalls) {
      for (const key of forbiddenKeys) {
        expect(call.data).not.toHaveProperty(key);
      }
    }

    for (const call of db.updateCalls) {
      if (call.entity === "tree") {
        expect(Object.keys(call.data).sort()).toEqual([
          "h3Res10",
          "h3Res6",
          "h3Res7",
          "h3Res8",
          "h3Res9",
          "updatedAt",
        ]);
      } else if (call.entity === "milestoneVerification") {
        expect(Object.keys(call.data).sort()).toEqual([
          "updatedAt",
          "verifierH3Res7",
        ]);
      } else {
        expect(Object.keys(call.data).sort()).toEqual([
          "h3Coverage",
          "h3Resolution",
          "updatedAt",
        ]);
      }
    }

    // Historical updatedAt is preserved verbatim in every update payload.
    expect(db.updateCalls.length).toBeGreaterThan(0);
    for (const call of db.updateCalls) {
      const id = String(call.where.id);
      expect(call.data.updatedAt).toEqual(originalUpdatedAt.get(id));
    }
    for (const row of db.trees) {
      expect(row.updatedAt).toEqual(originalUpdatedAt.get(row.id));
    }
    for (const row of db.verifications) {
      expect(row.updatedAt).toEqual(originalUpdatedAt.get(row.id));
    }
    for (const row of db.bounties) {
      expect(row.updatedAt).toEqual(originalUpdatedAt.get(row.id));
    }
  });

  it("is idempotent and reports zero pending updates on repeat runs", async () => {
    const db = createFakeDb();
    await runBackfillH3Indexes(db, { apply: true, log: () => undefined });
    const updateCountAfterFirst = db.updateCalls.length;

    const secondApply = await runBackfillH3Indexes(db, {
      apply: true,
      log: () => undefined,
    });
    expect(secondApply.trees.scanned).toBe(0);
    expect(secondApply.milestoneVerifications.scanned).toBe(0);
    expect(secondApply.trees.updated).toBe(0);
    expect(secondApply.milestoneVerifications.updated).toBe(0);
    // Only non-actionable rows remain: large-radius and malformed boundary.
    expect(secondApply.localBounties.scanned).toBe(2);
    expect(secondApply.localBounties.planned).toBe(0);
    expect(secondApply.localBounties.updated).toBe(0);
    expect(secondApply.localBounties.skippedLargeRadius).toBe(1);
    expect(secondApply.localBounties.skippedMalformedBoundary).toBe(1);
    expect(db.updateCalls.length).toBe(updateCountAfterFirst);

    const secondDryRun = await runBackfillH3Indexes(db, {
      apply: false,
      log: () => undefined,
    });
    expect(secondDryRun.planned).toBe(0);
    expect(secondDryRun.updated).toBe(0);
    expect(db.updateCalls.length).toBe(updateCountAfterFirst);
  });
});
