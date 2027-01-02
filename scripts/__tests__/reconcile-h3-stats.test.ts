import { describe, expect, it } from "vitest";

import { indexTreeLocation } from "@/lib/geo/h3";
import type { H3CellStatsRow, H3StatsDb } from "@/lib/geo/stats";
import {
  parseReconcileArgs,
  resolveReconcileExitCode,
  runReconcileH3Stats,
} from "@/scripts/reconcile-h3-stats";

type FakeTree = {
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  h3Res6: string | null;
  h3Res7: string | null;
  h3Res8: string | null;
  h3Res9: string | null;
  latitude: number;
  longitude: number;
  archivedAt: Date | null;
  milestones: {
    stage: string;
    status: string;
    verifications: { verifierId: string }[];
  }[];
  verifications: { verifierId: string }[];
};

function createFakeDb(): H3StatsDb & {
  rows: Map<string, H3CellStatsRow>;
  upsertCalls: number;
  deleteCalls: number;
} {
  const h3 = indexTreeLocation(6.5244, 3.3792);
  const tree: FakeTree = {
    id: "tree-1",
    planterId: "planter-1",
    status: "ESTABLISHED",
    isAuthentic: true,
    h3Res6: h3.h3Res6,
    h3Res7: h3.h3Res7,
    h3Res8: h3.h3Res8,
    h3Res9: h3.h3Res9,
    latitude: 6.5244,
    longitude: 3.3792,
    archivedAt: null,
    milestones: [
      {
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        verifications: [{ verifierId: "verifier-1" }],
      },
    ],
    verifications: [],
  };
  const rows = new Map<string, H3CellStatsRow>();
  const state = {
    rows,
    upsertCalls: 0,
    deleteCalls: 0,
  };
  const db: H3StatsDb & {
    rows: Map<string, H3CellStatsRow>;
    upsertCalls: number;
    deleteCalls: number;
  } = {
    rows,
    upsertCalls: 0,
    deleteCalls: 0,
    tree: {
      async findMany() {
        return [tree];
      },
    },
    localBounty: {
      async findMany() {
        return [];
      },
    },
    h3CellStats: {
      async findMany() {
        return Array.from(rows.values()).map((row) => ({ ...row }));
      },
      async upsert(args: {
        where: {
          h3Index?: string;
          resolution?: number;
          h3Index_resolution?: { h3Index: string; resolution: number };
        };
        create?: Partial<H3CellStatsRow>;
        update?: Partial<H3CellStatsRow>;
      }) {
        state.upsertCalls += 1;
        db.upsertCalls = state.upsertCalls;
        const h3Index =
          args.where.h3Index_resolution?.h3Index ?? args.where.h3Index ?? "";
        const resolution = Number(
          args.where.h3Index_resolution?.resolution ?? args.where.resolution,
        );
        const key = `${resolution}:${h3Index}`;
        const existing = rows.get(key);
        const base: H3CellStatsRow = {
          h3Index,
          resolution,
          totalTrees: 0,
          pendingVerification: 0,
          verifiedPlantings: 0,
          survived90Days: 0,
          survived365Days: 0,
          activeBounties: 0,
          activeParticipants: 0,
          hexAdoptions: 0,
        };
        const row = existing
          ? { ...existing, ...(args.update ?? {}) }
          : { ...base, ...(args.create ?? {}) };
        rows.set(key, { ...base, ...row, h3Index, resolution });
        return rows.get(key);
      },
      async deleteMany(args: {
        where: { h3Index?: string; resolution?: number };
      }) {
        state.deleteCalls += 1;
        db.deleteCalls = state.deleteCalls;
        let count = 0;
        for (const [key, row] of rows) {
          if (
            row.h3Index === args.where.h3Index &&
            row.resolution === args.where.resolution
          ) {
            rows.delete(key);
            count += 1;
          }
        }
        return { count };
      },
    },
  };
  return db;
}

describe("parseReconcileArgs", () => {
  it("defaults to dry-run and accepts --apply / --dry-run", () => {
    expect(parseReconcileArgs([])).toEqual({ apply: false });
    expect(parseReconcileArgs(["--dry-run"])).toEqual({ apply: false });
    expect(parseReconcileArgs(["--apply"])).toEqual({ apply: true });
    expect(parseReconcileArgs(["--apply", "--dry-run"])).toEqual({
      apply: false,
    });
    expect(parseReconcileArgs(["--unknown"])).toBeNull();
  });
});

describe("runReconcileH3Stats", () => {
  it("performs zero writes in dry-run and reports missing cells", async () => {
    const db = createFakeDb();
    const logs: string[] = [];
    const summary = await runReconcileH3Stats(db, {
      apply: false,
      now: new Date("2027-01-01T12:00:00.000Z"),
      log: (line) => logs.push(line),
    });

    expect(summary.mode).toBe("dry-run");
    expect(summary.expectedCells).toBe(4);
    expect(summary.existingCells).toBe(0);
    expect(summary.missing).toBe(4);
    expect(summary.mismatched).toBe(0);
    expect(summary.stale).toBe(0);
    expect(summary.created).toBe(0);
    expect(summary.updated).toBe(0);
    expect(summary.deleted).toBe(0);
    expect(summary.diffs).toHaveLength(4);
    expect(db.upsertCalls).toBe(0);
    expect(db.deleteCalls).toBe(0);
    expect(db.rows.size).toBe(0);
    expect(logs.some((line) => line.includes("[dry-run]"))).toBe(true);
    expect(logs).toHaveLength(4);
    for (const line of logs) {
      expect(line).toContain("[dry-run] missing");
      expect(line).toContain('"totalTrees":1');
      expect(line).toContain("expected=");
      expect(line).toContain("actual=null");
    }
    expect(resolveReconcileExitCode(summary, false)).toBe(1);
    expect(resolveReconcileExitCode(summary, true)).toBe(0);
  });

  it("applies repairs on apply and converges to zero diffs on a repeat dry-run", async () => {
    const db = createFakeDb();
    const now = new Date("2027-01-01T12:00:00.000Z");
    const applied = await runReconcileH3Stats(db, {
      apply: true,
      now,
      log: () => undefined,
    });

    expect(applied.mode).toBe("apply");
    expect(applied.created).toBe(4);
    expect(applied.updated).toBe(0);
    expect(applied.deleted).toBe(0);
    expect(db.upsertCalls).toBe(4);
    expect(db.rows.size).toBe(4);
    for (const row of db.rows.values()) {
      expect(row.totalTrees).toBe(1);
      expect(row.verifiedPlantings).toBe(1);
      expect(row.activeParticipants).toBe(2);
    }

    const repeat = await runReconcileH3Stats(db, {
      apply: false,
      now,
      log: () => undefined,
    });
    expect(repeat.mode).toBe("dry-run");
    expect(repeat.expectedCells).toBe(4);
    expect(repeat.existingCells).toBe(4);
    expect(repeat.matched).toBe(4);
    expect(repeat.mismatched).toBe(0);
    expect(repeat.missing).toBe(0);
    expect(repeat.stale).toBe(0);
    expect(repeat.diffs).toEqual([]);
    expect(db.upsertCalls).toBe(4);
    expect(resolveReconcileExitCode(repeat, false)).toBe(0);
  });
});
