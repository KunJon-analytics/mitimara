import { addDays } from "date-fns";
import { describe, expect, it } from "vitest";

import { STARTER_POINTS, epochEconomyConfig } from "@/config/rules";
import {
  policingRewardPot,
  referralRewardPot,
  treeRewardPot,
} from "@/lib/pots/constants";
import {
  parseR2MigrationArgs,
  runR2EpochMigration,
  type R2MigrationDb,
} from "../migrate-r2-epochs";

type PotRow = {
  name: string;
  balance: number;
  isOpen: boolean;
};

type UserRow = {
  id: string;
  points: number;
  referrer: string | null;
  referralActivatedAt: Date | null;
};

type TreeRow = {
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  archivedAt: Date | null;
};

type TreeVerificationRow = {
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
};

type MilestoneVerificationRow = {
  id: string;
  verifierId: string;
  treeIsAuthentic: boolean;
  rewardSettled: boolean;
  milestoneStatus: string;
};

type RewardEpochRow = {
  id: string;
  epochNumber: number;
  status: string;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
};

type EpochShareRow = {
  id: string;
  epochId: string;
  userId: string;
  pool: string;
  sourceType: string;
  sourceId: string;
  shares: number;
  status: string;
};

type Seed = {
  pots: PotRow[];
  users: UserRow[];
  trees?: TreeRow[];
  treeVerifications?: TreeVerificationRow[];
  milestoneVerifications?: MilestoneVerificationRow[];
  rewardEpochs?: RewardEpochRow[];
  epochShares?: EpochShareRow[];
};

function createInMemoryR2Db(seed: Seed) {
  const pots = structuredClone(seed.pots);
  const users = structuredClone(seed.users);
  const trees = structuredClone(seed.trees ?? []);
  const treeVerifications = structuredClone(seed.treeVerifications ?? []);
  const milestoneVerifications = structuredClone(
    seed.milestoneVerifications ?? [],
  );
  const rewardEpochs = structuredClone(seed.rewardEpochs ?? []);
  const epochShares = structuredClone(seed.epochShares ?? []);
  let epochSeq = rewardEpochs.length;
  let shareSeq = epochShares.length;

  const db = {
    pots,
    users,
    trees,
    treeVerifications,
    milestoneVerifications,
    rewardEpochs,
    epochShares,
    pot: {
      async findMany(args?: {
        where?: { name?: { in?: string[] }; isOpen?: boolean };
      }) {
        const names = args?.where?.name?.in;
        const isOpen = args?.where?.isOpen;
        return pots.filter(
          (row) =>
            (!names || names.includes(row.name)) &&
            (isOpen === undefined || row.isOpen === isOpen),
        );
      },
    },
    user: {
      async findMany() {
        return users;
      },
      async update(args: {
        where: { id: string };
        data: Partial<UserRow>;
      }) {
        const user = users.find((row) => row.id === args.where.id);
        if (!user) {
          throw new Error(`Missing user ${args.where.id}`);
        }
        Object.assign(user, args.data);
        return user;
      },
    },
    tree: {
      async findMany() {
        return trees;
      },
    },
    treeVerification: {
      async findMany() {
        return treeVerifications;
      },
    },
    milestoneVerification: {
      async findMany() {
        return milestoneVerifications.map((row) => ({
          verifierId: row.verifierId,
          treeIsAuthentic: row.treeIsAuthentic,
          rewardSettled: row.rewardSettled,
          milestone: { status: row.milestoneStatus },
        }));
      },
    },
    rewardEpoch: {
      async findUnique(args: {
        where: { epochNumber: number };
      }): Promise<{ id: string } | null> {
        const row = rewardEpochs.find(
          (epoch) => epoch.epochNumber === args.where.epochNumber,
        );
        return row ? { id: row.id } : null;
      },
      async create(args: {
        data: Omit<RewardEpochRow, "id">;
      }): Promise<{ id: string }> {
        if (
          rewardEpochs.some(
            (epoch) => epoch.epochNumber === args.data.epochNumber,
          )
        ) {
          throw new Error(
            `Duplicate epochNumber ${args.data.epochNumber}`,
          );
        }
        const row: RewardEpochRow = {
          id: `epoch-${++epochSeq}`,
          ...structuredClone(args.data),
        };
        rewardEpochs.push(row);
        return { id: row.id };
      },
    },
    epochShare: {
      async findMany(args?: {
        where?: {
          pool?: string;
          sourceType?: string;
          sourceId?: string;
        };
      }) {
        const where = args?.where;
        return epochShares.filter(
          (row) =>
            (!where?.pool || row.pool === where.pool) &&
            (!where?.sourceType || row.sourceType === where.sourceType) &&
            (!where?.sourceId || row.sourceId === where.sourceId),
        );
      },
      async create(args: {
        data: Omit<EpochShareRow, "id">;
      }): Promise<{ id: string }> {
        const duplicate = epochShares.some(
          (row) =>
            row.pool === args.data.pool &&
            row.sourceType === args.data.sourceType &&
            row.sourceId === args.data.sourceId &&
            row.userId === args.data.userId,
        );
        if (duplicate) {
          throw new Error("Unique constraint failed on genesis share");
        }
        const row: EpochShareRow = {
          id: `share-${++shareSeq}`,
          ...structuredClone(args.data),
        };
        epochShares.push(row);
        return { id: row.id };
      },
    },
    snapshot() {
      return structuredClone({
        pots,
        users,
        trees,
        treeVerifications,
        milestoneVerifications,
        rewardEpochs,
        epochShares,
      });
    },
  };

  return db;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-01-01T09:00:00.000Z");

function baseUser(id: string, overrides: Partial<UserRow> = {}): UserRow {
  return {
    id,
    points: STARTER_POINTS,
    referrer: null,
    referralActivatedAt: null,
    ...overrides,
  };
}

function baseTree(
  id: string,
  planterId: string,
  overrides: Partial<TreeRow> = {},
): TreeRow {
  return {
    id,
    planterId,
    status: "MATURED",
    isAuthentic: true,
    archivedAt: null,
    ...overrides,
  };
}

function basePots(): PotRow[] {
  return [
    { name: treeRewardPot.name as string, balance: 1000, isOpen: true },
    { name: policingRewardPot.name as string, balance: 40, isOpen: true },
    { name: referralRewardPot.name as string, balance: 4, isOpen: true },
  ];
}

function createGenesisSeed(): Seed {
  return {
    pots: basePots(),
    users: [
      baseUser("u_dormant", { points: 10 }),
      baseUser("u_dormant_trees", { points: 10 }),
      baseUser("u_active", { points: 340 }),
      baseUser("u_verifier", { points: 40 }),
      baseUser("u_ms", { points: 16 }),
      baseUser("u_other", { points: 10 }),
      baseUser("u_referred", {
        points: 19,
        referrer: "alice",
        referralActivatedAt: null,
      }),
      baseUser("u_ref_no_tree", {
        points: 50,
        referrer: "bob",
        referralActivatedAt: null,
      }),
      baseUser("u_ref_already", {
        points: 25,
        referrer: "carol",
        referralActivatedAt: new Date("2026-12-01T00:00:00.000Z"),
      }),
    ],
    trees: [
      baseTree("t_active_1", "u_active"),
      baseTree("t_active_2", "u_active"),
      baseTree("t_dormant", "u_dormant_trees"),
      baseTree("t_ignored_archived", "u_dormant_trees", {
        archivedAt: new Date("2026-12-20T00:00:00.000Z"),
      }),
      baseTree("t_verify", "u_other"),
      baseTree("t_referred", "u_referred"),
      baseTree("t_already", "u_ref_already"),
    ],
    treeVerifications: [
      {
        id: "tv_accurate",
        treeId: "t_verify",
        verifierId: "u_verifier",
        treeIsAuthentic: true,
      },
      {
        id: "tv_inaccurate",
        treeId: "t_verify",
        verifierId: "u_ref_no_tree",
        treeIsAuthentic: false,
      },
    ],
    milestoneVerifications: [
      {
        id: "mv_authentic",
        verifierId: "u_ms",
        treeIsAuthentic: true,
        rewardSettled: true,
        milestoneStatus: "VERIFIED_AUTHENTIC",
      },
      {
        id: "mv_unsettled",
        verifierId: "u_ref_no_tree",
        treeIsAuthentic: true,
        rewardSettled: false,
        milestoneStatus: "VERIFIED_AUTHENTIC",
      },
    ],
  };
}

describe("runR2EpochMigration", () => {
  it("plans epoch #1, genesis shares, and referral backfills on dry-run without writing", async () => {
    const db = createInMemoryR2Db(createGenesisSeed());
    const before = db.snapshot();

    const report = await runR2EpochMigration(
      db as unknown as R2MigrationDb,
      { dryRun: true, now: NOW },
    );

    expect(db.snapshot()).toEqual(before);
    expect(report.dryRun).toBe(true);
    expect(report.epochsCreated).toBe(1);
    expect(report.sharesCreated).toBe(5);
    expect(report.referralsBackfilled).toBe(1);
    expect(report.usersUpdated).toBe(1);
  });

  it("creates RewardEpoch #1 once with exact 25% budgets and idempotent Genesis shares", async () => {
    const db = createInMemoryR2Db(createGenesisSeed());

    const first = await runR2EpochMigration(
      db as unknown as R2MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(first.dryRun).toBe(false);
    expect(first.epochsCreated).toBe(1);
    expect(first.sharesCreated).toBe(5);
    expect(first.referralsBackfilled).toBe(1);
    expect(first.usersUpdated).toBe(1);
    expect(first.warnings).toEqual([]);

    // 25% of 1000 / 40 / 4 Pi pots.
    expect(first.budgets).toEqual({ WORK: 250, POLICING: 10, REFERRAL: 1 });
    expect(db.rewardEpochs).toHaveLength(1);
    expect(db.rewardEpochs[0]).toMatchObject({
      epochNumber: 1,
      status: "OPEN",
      startsAt: NOW,
      endsAt: addDays(NOW, epochEconomyConfig.epochDurationDays),
      workBudgetPi: 250,
      policingBudgetPi: 10,
      referralBudgetPi: 1,
    });

    const sharesByUser = new Map(
      db.epochShares.map((share) => [share.userId, share]),
    );
    expect(db.epochShares).toHaveLength(5);

    // Active User: min(100, floor((340 - 10) / 3)) === 100 shares.
    expect(sharesByUser.get("u_active")).toMatchObject({
      epochId: db.rewardEpochs[0].id,
      pool: "WORK",
      sourceType: "GENESIS_MIGRATION",
      sourceId: "genesis-v2",
      shares: 100,
      status: "ACTIVE",
    });
    // Active User keeps operational Ecosystem Points untouched.
    expect(
      db.users.find((user) => user.id === "u_active")?.points,
    ).toBe(340);

    // Active User with 1 accurate legacy verification: floor((40 - 10) / 3) === 10.
    expect(sharesByUser.get("u_verifier")).toMatchObject({ shares: 10 });

    // Active User with 1 accurate settled MilestoneVerification: floor((16 - 10) / 3) === 2.
    expect(sharesByUser.get("u_ms")).toMatchObject({ shares: 2 });

    // Referred User with >= 1 verified authentic Tree gets backfilled once.
    expect(sharesByUser.get("u_referred")).toMatchObject({ shares: 3 });
    expect(
      db.users.find((user) => user.id === "u_referred")
        ?.referralActivatedAt,
    ).toEqual(NOW);

    // Dormant Users (points <= 10 or no verified activity) get 0 shares.
    expect(sharesByUser.has("u_dormant")).toBe(false);
    expect(sharesByUser.has("u_dormant_trees")).toBe(false);
    expect(sharesByUser.has("u_other")).toBe(false);
    expect(sharesByUser.has("u_ref_no_tree")).toBe(false);
    // Already-activated referral is not overwritten.
    expect(sharesByUser.has("u_ref_already")).toBe(true);
    expect(
      db.users.find((user) => user.id === "u_ref_already")
        ?.referralActivatedAt,
    ).toEqual(new Date("2026-12-01T00:00:00.000Z"));

    // Second run is 100% idempotent: zero duplicate epochs/shares and zero updates.
    const beforeRepeat = db.snapshot();
    const second = await runR2EpochMigration(
      db as unknown as R2MigrationDb,
      { dryRun: false, now: new Date(NOW.getTime() + DAY_MS) },
    );

    expect(db.snapshot()).toEqual(beforeRepeat);
    expect(db.rewardEpochs).toHaveLength(1);
    expect(db.epochShares).toHaveLength(5);
    expect(second.epochsCreated).toBe(0);
    expect(second.sharesCreated).toBe(0);
    expect(second.referralsBackfilled).toBe(0);
    expect(second.usersUpdated).toBe(0);
    expect(second.sharesSkipped).toBe(5);
  });

  it("zeroes a pool budget below the 0.40 Pi active-pot floor", async () => {
    const db = createInMemoryR2Db({
      pots: [
        { name: treeRewardPot.name as string, balance: 0.39, isOpen: true },
        { name: policingRewardPot.name as string, balance: 0.4, isOpen: true },
        { name: referralRewardPot.name as string, balance: 0, isOpen: true },
      ],
      users: [],
    });

    const report = await runR2EpochMigration(
      db as unknown as R2MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(report.budgets).toEqual({ WORK: 0, POLICING: 0.1, REFERRAL: 0 });
    expect(db.rewardEpochs[0]).toMatchObject({
      workBudgetPi: 0,
      policingBudgetPi: 0.1,
      referralBudgetPi: 0,
    });
  });

  it("does not duplicate a pre-existing epoch #1 and only fills missing Genesis shares", async () => {
    const seed = createGenesisSeed();
    seed.rewardEpochs = [
      {
        id: "existing-epoch-1",
        epochNumber: 1,
        status: "OPEN",
        startsAt: NOW,
        endsAt: addDays(NOW, 28),
        workBudgetPi: 250,
        policingBudgetPi: 10,
        referralBudgetPi: 1,
      },
    ];
    seed.epochShares = [
      {
        id: "existing-share",
        epochId: "existing-epoch-1",
        userId: "u_active",
        pool: "WORK",
        sourceType: "GENESIS_MIGRATION",
        sourceId: "genesis-v2",
        shares: 100,
        status: "ACTIVE",
      },
    ];
    const db = createInMemoryR2Db(seed);

    const report = await runR2EpochMigration(
      db as unknown as R2MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(report.epochsCreated).toBe(0);
    expect(report.epochId).toBe("existing-epoch-1");
    expect(report.sharesCreated).toBe(4);
    expect(report.sharesSkipped).toBe(1);
    expect(db.rewardEpochs).toHaveLength(1);
    expect(db.epochShares).toHaveLength(5);
    expect(
      db.epochShares.find((share) => share.userId === "u_active")?.id,
    ).toBe("existing-share");
    expect(
      db.epochShares
        .filter((share) => share.userId !== "u_active")
        .every((share) => share.epochId === "existing-epoch-1"),
    ).toBe(true);
  });
});

describe("parseR2MigrationArgs", () => {
  it("defaults to dry-run and only allows writes with explicit --apply", () => {
    expect(parseR2MigrationArgs([])).toEqual({
      dryRun: true,
      help: false,
    });
    expect(parseR2MigrationArgs(["--dry-run"])).toEqual({
      dryRun: true,
      help: false,
    });
    expect(parseR2MigrationArgs(["--apply"])).toEqual({
      dryRun: false,
      help: false,
    });
    expect(parseR2MigrationArgs(["--apply", "--dry-run"])).toBeNull();
    expect(parseR2MigrationArgs(["--unknown"])).toBeNull();
    expect(parseR2MigrationArgs(["--help"])).toEqual({
      dryRun: true,
      help: true,
    });
    expect(parseR2MigrationArgs(["-h"])).toEqual({
      dryRun: true,
      help: true,
    });
  });
});
