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

type CreateOptions = {
  epochCreateRace?: boolean;
  shareCreateRaceFor?: string[];
};

type CallLog = {
  potFindMany: unknown[];
  userFindMany: unknown[];
  userUpdateMany: unknown[];
  treeFindMany: unknown[];
  treeVerificationFindMany: unknown[];
  milestoneVerificationFindMany: unknown[];
  rewardEpochFindUnique: unknown[];
  rewardEpochCreate: unknown[];
  epochShareFindMany: unknown[];
  epochShareCreate: unknown[];
};

function uniqueConstraintError(): Error {
  return Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
  });
}

function createInMemoryR2Db(seed: Seed, options: CreateOptions = {}) {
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
  let epochRacePending = options.epochCreateRace === true;
  let epochFindCount = 0;
  const raceShareUsers = new Set(options.shareCreateRaceFor ?? []);
  const calls: CallLog = {
    potFindMany: [],
    userFindMany: [],
    userUpdateMany: [],
    treeFindMany: [],
    treeVerificationFindMany: [],
    milestoneVerificationFindMany: [],
    rewardEpochFindUnique: [],
    rewardEpochCreate: [],
    epochShareFindMany: [],
    epochShareCreate: [],
  };

  const db = {
    pots,
    users,
    trees,
    treeVerifications,
    milestoneVerifications,
    rewardEpochs,
    epochShares,
    calls,
    pot: {
      async findMany(args?: {
        where?: { name?: { in?: string[] }; isOpen?: boolean };
      }) {
        calls.potFindMany.push(args);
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
      async findMany(args?: {
        where?: { OR?: Array<Record<string, unknown>> };
      }) {
        calls.userFindMany.push(args);
        const conditions = args?.where?.OR;
        if (!conditions) return users;
        return users.filter((user) =>
          conditions.some((condition) => {
            const pointsCond = condition.points as
              | { gt?: number }
              | undefined;
            if (
              typeof pointsCond?.gt === "number" &&
              user.points > pointsCond.gt
            ) {
              return true;
            }
            const referrerCond = condition.referrer as
              | { not?: unknown }
              | undefined;
            return (
              referrerCond?.not === null &&
              user.referrer !== null &&
              condition.referralActivatedAt === null &&
              user.referralActivatedAt === null
            );
          }),
        );
      },
      async updateMany(args: {
        where: { id: string; referralActivatedAt?: Date | null };
        data: { referralActivatedAt?: Date };
      }) {
        calls.userUpdateMany.push(args);
        let count = 0;
        for (const user of users) {
          if (user.id !== args.where.id) continue;
          if (
            args.where.referralActivatedAt !== undefined &&
            user.referralActivatedAt !== args.where.referralActivatedAt
          ) {
            continue;
          }
          if (args.data.referralActivatedAt !== undefined) {
            user.referralActivatedAt = args.data.referralActivatedAt;
          }
          count += 1;
        }
        return { count };
      },
    },
    tree: {
      async findMany(args?: {
        where?: {
          planterId?: { in?: string[] };
          archivedAt?: null;
          status?: { in?: string[] };
        };
      }) {
        calls.treeFindMany.push(args);
        const where = args?.where;
        return trees.filter((tree) => {
          if (
            where?.planterId?.in &&
            !where.planterId.in.includes(tree.planterId)
          ) {
            return false;
          }
          if (where?.archivedAt === null && tree.archivedAt !== null) {
            return false;
          }
          if (where?.status?.in && !where.status.in.includes(tree.status)) {
            return false;
          }
          return true;
        });
      },
    },
    treeVerification: {
      async findMany(args?: { where?: { verifierId?: { in?: string[] } } }) {
        calls.treeVerificationFindMany.push(args);
        const verifierIds = args?.where?.verifierId?.in;
        return treeVerifications
          .filter(
            (row) =>
              !verifierIds || verifierIds.includes(row.verifierId),
          )
          .map((row) => {
            const tree = trees.find((item) => item.id === row.treeId) ?? null;
            return {
              ...row,
              tree: tree
                ? { status: tree.status, isAuthentic: tree.isAuthentic }
                : null,
            };
          });
      },
    },
    milestoneVerification: {
      async findMany(args?: {
        where?: { verifierId?: { in?: string[] }; rewardSettled?: boolean };
      }) {
        calls.milestoneVerificationFindMany.push(args);
        const verifierIds = args?.where?.verifierId?.in;
        const rewardSettled = args?.where?.rewardSettled;
        return milestoneVerifications
          .filter(
            (row) =>
              (!verifierIds || verifierIds.includes(row.verifierId)) &&
              (rewardSettled === undefined ||
                row.rewardSettled === rewardSettled),
          )
          .map((row) => ({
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
      }): Promise<{ id: string; status: string } | null> {
        calls.rewardEpochFindUnique.push(args);
        epochFindCount += 1;
        if (epochRacePending && epochFindCount === 1) {
          return null;
        }
        const row = rewardEpochs.find(
          (epoch) => epoch.epochNumber === args.where.epochNumber,
        );
        return row ? { id: row.id, status: row.status } : null;
      },
      async create(args: {
        data: Omit<RewardEpochRow, "id">;
      }): Promise<{ id: string }> {
        calls.rewardEpochCreate.push(args);
        if (epochRacePending) {
          epochRacePending = false;
          const racedRow: RewardEpochRow = {
            id: "raced-epoch-1",
            ...structuredClone(args.data),
          };
          rewardEpochs.push(racedRow);
          throw uniqueConstraintError();
        }
        if (
          rewardEpochs.some(
            (epoch) => epoch.epochNumber === args.data.epochNumber,
          )
        ) {
          throw uniqueConstraintError();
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
          userId?: { in?: string[] };
          pool?: string;
          sourceType?: string;
          sourceId?: string;
        };
      }) {
        calls.epochShareFindMany.push(args);
        const where = args?.where;
        return epochShares.filter(
          (row) =>
            (!where?.userId?.in ||
              where.userId.in.includes(row.userId)) &&
            (!where?.pool || row.pool === where.pool) &&
            (!where?.sourceType || row.sourceType === where.sourceType) &&
            (!where?.sourceId || row.sourceId === where.sourceId),
        );
      },
      async create(args: {
        data: Omit<EpochShareRow, "id">;
      }): Promise<{ id: string }> {
        calls.epochShareCreate.push(args);
        if (raceShareUsers.has(args.data.userId)) {
          raceShareUsers.delete(args.data.userId);
          const row: EpochShareRow = {
            id: `share-${++shareSeq}`,
            ...structuredClone(args.data),
          };
          epochShares.push(row);
          throw uniqueConstraintError();
        }
        const duplicate = epochShares.some(
          (row) =>
            row.pool === args.data.pool &&
            row.sourceType === args.data.sourceType &&
            row.sourceId === args.data.sourceId &&
            row.userId === args.data.userId,
        );
        if (duplicate) {
          throw uniqueConstraintError();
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

  it("scopes candidate, tree, verification, existing-share, and referral update queries", async () => {
    const db = createInMemoryR2Db(createGenesisSeed());

    await runR2EpochMigration(db as unknown as R2MigrationDb, {
      dryRun: false,
      now: NOW,
    });

    const candidateIds = [
      "u_active",
      "u_verifier",
      "u_ms",
      "u_referred",
      "u_ref_no_tree",
      "u_ref_already",
    ];
    const userArgs = db.calls.userFindMany[0] as {
      where: { OR: Array<Record<string, unknown>> };
    };
    expect(userArgs.where.OR).toEqual([
      { points: { gt: STARTER_POINTS } },
      { referrer: { not: null }, referralActivatedAt: null },
    ]);

    const treeArgs = db.calls.treeFindMany[0] as {
      where: {
        planterId: { in: string[] };
        archivedAt: null;
        status: { in: string[] };
      };
    };
    expect(treeArgs.where.planterId.in).toEqual(candidateIds);
    expect(treeArgs.where.archivedAt).toBeNull();
    expect(treeArgs.where.status.in).toEqual(["ESTABLISHED", "MATURED"]);

    const treeVerificationArgs = db.calls
      .treeVerificationFindMany[0] as {
      where: { verifierId: { in: string[] } };
    };
    expect(treeVerificationArgs.where.verifierId.in).toEqual(candidateIds);

    const milestoneVerificationArgs = db.calls
      .milestoneVerificationFindMany[0] as {
      where: { verifierId: { in: string[] }; rewardSettled: boolean };
    };
    expect(milestoneVerificationArgs.where.verifierId.in).toEqual(
      candidateIds,
    );
    expect(milestoneVerificationArgs.where.rewardSettled).toBe(true);

    const shareArgs = db.calls.epochShareFindMany[0] as {
      where: {
        userId: { in: string[] };
        pool: string;
        sourceType: string;
        sourceId: string;
      };
    };
    expect(shareArgs.where.userId.in).toEqual(candidateIds);
    expect(shareArgs.where.pool).toBe("WORK");
    expect(shareArgs.where.sourceType).toBe("GENESIS_MIGRATION");
    expect(shareArgs.where.sourceId).toBe("genesis-v2");

    expect(db.calls.userUpdateMany).toEqual([
      {
        where: { id: "u_referred", referralActivatedAt: null },
        data: { referralActivatedAt: NOW },
      },
    ]);
  });

  it("recovers from concurrent epoch and share P2002 races without duplicates", async () => {
    const db = createInMemoryR2Db(createGenesisSeed(), {
      epochCreateRace: true,
      shareCreateRaceFor: ["u_active"],
    });

    const report = await runR2EpochMigration(db as unknown as R2MigrationDb, {
      dryRun: false,
      now: NOW,
    });

    expect(report.epochsCreated).toBe(0);
    expect(report.epochExisted).toBe(true);
    expect(report.epochId).toBe("raced-epoch-1");
    expect(report.warnings).toEqual([]);
    expect(db.rewardEpochs).toHaveLength(1);
    expect(db.rewardEpochs[0]?.id).toBe("raced-epoch-1");
    expect(db.epochShares).toHaveLength(5);
    expect(
      db.epochShares.filter((share) => share.userId === "u_active"),
    ).toHaveLength(1);
    expect(
      db.epochShares.find((share) => share.userId === "u_active")?.epochId,
    ).toBe("raced-epoch-1");
    expect(report.sharesCreated).toBe(4);
    expect(report.sharesSkipped).toBe(1);

    const beforeRepeat = db.snapshot();
    const second = await runR2EpochMigration(db as unknown as R2MigrationDb, {
      dryRun: false,
      now: new Date(NOW.getTime() + DAY_MS),
    });
    expect(second.epochsCreated).toBe(0);
    expect(second.sharesCreated).toBe(0);
    expect(second.sharesSkipped).toBe(5);
    expect(db.snapshot()).toEqual(beforeRepeat);
  });

  it("skips Genesis share insertion when Epoch #1 already exists with a non-OPEN status", async () => {
    const seed = createGenesisSeed();
    seed.rewardEpochs = [
      {
        id: "settled-epoch-1",
        epochNumber: 1,
        status: "SETTLED",
        startsAt: NOW,
        endsAt: addDays(NOW, 28),
        workBudgetPi: 250,
        policingBudgetPi: 10,
        referralBudgetPi: 1,
      },
    ];
    const db = createInMemoryR2Db(seed);

    const report = await runR2EpochMigration(db as unknown as R2MigrationDb, {
      dryRun: false,
      now: NOW,
    });

    expect(report.epochsCreated).toBe(0);
    expect(report.epochExisted).toBe(true);
    expect(report.epochId).toBe("settled-epoch-1");
    expect(report.sharesCreated).toBe(0);
    expect(report.sharesSkipped).toBe(5);
    expect(report.warnings.join("\n")).toContain("SETTLED");
    expect(report.warnings.join("\n")).toContain(
      "skipping Genesis share insertion",
    );
    expect(db.epochShares).toHaveLength(0);
    expect(db.calls.epochShareCreate).toHaveLength(0);
    expect(db.calls.epochShareFindMany).toHaveLength(0);
    expect(report.usersUpdated).toBe(1);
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
