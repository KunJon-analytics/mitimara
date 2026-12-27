import { describe, expect, it } from "vitest";

import {
  parseR1MigrationArgs,
  runR1VerificationMigration,
  type R1MigrationDb,
} from "../migrate-r1-verification";

type UserRow = {
  id: string;
  createdAt: Date;
  stewardSuspendedUntil: Date | null;
  trustScore: number;
  trustTier: string;
  accurateVerifications: number;
  totalVerifications: number;
};

type TreeRow = {
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  updatedAt: Date;
  dateVerified: Date | null;
  archivedAt: Date | null;
};

type LegacyVerificationRow = {
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
  additionalInfo: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MilestoneRow = {
  id: string;
  treeId: string;
  stage: string;
  status: string;
  windowOpensAt: Date | null;
  windowClosesAt: Date | null;
  openedLocalAt: Date | null;
  escalatedJuryAt: Date | null;
  verifiedAt: Date | null;
  aiVerdict: string | null;
  aiConfidence: number | null;
  aiSummary: string | null;
  aiRawSignals: unknown;
  aiReuploadUsed: boolean;
  legacyGrandfathered: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MilestoneVerificationRow = {
  id: string;
  milestoneId: string;
  verifierId: string;
  channel: string;
  treeIsAuthentic: boolean;
  verifierLatitude: number | null;
  verifierLongitude: number | null;
  distanceMeters: number | null;
  stakeDebited: number;
  additionalInfo: string | null;
  rewardSettled: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MediaRow = {
  id: string;
  treeId: string;
  treeVerificationId: string | null;
  milestoneId: string | null;
  url?: string;
  type?: string;
};

type Seed = {
  users: UserRow[];
  trees: TreeRow[];
  verifications: LegacyVerificationRow[];
  media?: MediaRow[];
};

function createInMemoryR1Db(seed: Seed) {
  const users = structuredClone(seed.users);
  const trees = structuredClone(seed.trees);
  const treeVerifications = structuredClone(seed.verifications);
  const media = structuredClone(seed.media ?? []);
  const milestones: MilestoneRow[] = [];
  const milestoneVerifications: MilestoneVerificationRow[] = [];
  const juryAssignments: unknown[] = [];
  let milestoneSeq = 0;
  let voteSeq = 0;

  const db = {
    users,
    trees,
    treeVerifications,
    mediaRows: media,
    milestones,
    milestoneVerifications,
    juryAssignments,
    tree: {
      async findMany(args?: { where?: Record<string, unknown> }) {
        const archivedFilter = args?.where?.archivedAt;
        if (archivedFilter === null) {
          return trees.filter((tree) => tree.archivedAt === null);
        }
        return trees;
      },
    },
    treeVerification: {
      async findMany() {
        return treeVerifications;
      },
    },
    user: {
      async findMany() {
        return users;
      },
      async update(args: { where: { id: string }; data: Partial<UserRow> }) {
        const user = users.find((row) => row.id === args.where.id);
        if (!user) {
          throw new Error(`Missing user ${args.where.id}`);
        }
        Object.assign(user, args.data);
        return user;
      },
    },
    treeMilestone: {
      async findUnique(args: {
        where: { treeId_stage: { treeId: string; stage: string } };
      }) {
        const { treeId, stage } = args.where.treeId_stage;
        return (
          milestones.find(
            (row) => row.treeId === treeId && row.stage === stage,
          ) ?? null
        );
      },
      async create(args: { data: Partial<MilestoneRow> }) {
        const data = args.data;
        const row: MilestoneRow = {
          id: `ms-${++milestoneSeq}`,
          treeId: data.treeId ?? "",
          stage: data.stage ?? "PLANTING",
          status: data.status ?? "AWAITING_EVIDENCE",
          windowOpensAt: data.windowOpensAt ?? null,
          windowClosesAt: data.windowClosesAt ?? null,
          openedLocalAt: data.openedLocalAt ?? null,
          escalatedJuryAt: data.escalatedJuryAt ?? null,
          verifiedAt: data.verifiedAt ?? null,
          aiVerdict: data.aiVerdict ?? null,
          aiConfidence: data.aiConfidence ?? null,
          aiSummary: data.aiSummary ?? null,
          aiRawSignals: data.aiRawSignals ?? null,
          aiReuploadUsed: data.aiReuploadUsed ?? false,
          legacyGrandfathered: data.legacyGrandfathered ?? false,
          createdAt: data.createdAt ?? new Date(),
          updatedAt: data.updatedAt ?? new Date(),
        };
        milestones.push(row);
        return row;
      },
      async count(args?: { where?: { stage?: { not?: string } } }) {
        const notStage = args?.where?.stage?.not;
        if (notStage !== undefined) {
          return milestones.filter((row) => row.stage !== notStage).length;
        }
        return milestones.length;
      },
    },
    media: {
      async count(args: {
        where: {
          treeId: string;
          treeVerificationId: null;
          milestoneId: null;
        };
      }) {
        return media.filter(
          (row) =>
            row.treeId === args.where.treeId &&
            row.treeVerificationId === null &&
            row.milestoneId === null,
        ).length;
      },
      async updateMany(args: {
        where: {
          treeId: string;
          treeVerificationId: null;
          milestoneId: null;
        };
        data: { milestoneId: string };
      }) {
        let count = 0;
        for (const row of media) {
          if (
            row.treeId === args.where.treeId &&
            row.treeVerificationId === null &&
            row.milestoneId === null
          ) {
            row.milestoneId = args.data.milestoneId;
            count += 1;
          }
        }
        return { count };
      },
    },
    juryAssignment: {
      async count() {
        return juryAssignments.length;
      },
    },
    milestoneVerification: {
      async findUnique(args: {
        where: {
          milestoneId_verifierId: { milestoneId: string; verifierId: string };
        };
      }) {
        const { milestoneId, verifierId } =
          args.where.milestoneId_verifierId;
        return (
          milestoneVerifications.find(
            (row) =>
              row.milestoneId === milestoneId &&
              row.verifierId === verifierId,
          ) ?? null
        );
      },
      async create(args: { data: Partial<MilestoneVerificationRow> }) {
        const data = args.data;
        const row: MilestoneVerificationRow = {
          id: `mv-${++voteSeq}`,
          milestoneId: data.milestoneId ?? "",
          verifierId: data.verifierId ?? "",
          channel: data.channel ?? "LOCAL_PHYSICAL",
          treeIsAuthentic: data.treeIsAuthentic ?? false,
          verifierLatitude: data.verifierLatitude ?? null,
          verifierLongitude: data.verifierLongitude ?? null,
          distanceMeters: data.distanceMeters ?? null,
          stakeDebited: data.stakeDebited ?? 0,
          additionalInfo: data.additionalInfo ?? null,
          rewardSettled: data.rewardSettled ?? false,
          createdAt: data.createdAt ?? new Date(),
          updatedAt: data.updatedAt ?? new Date(),
        };
        milestoneVerifications.push(row);
        return row;
      },
    },
    snapshot() {
      return structuredClone({
        users,
        trees,
        treeVerifications,
        media,
        milestones,
        milestoneVerifications,
      });
    },
  };

  return db;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-27T12:00:00.000Z");

function isoDaysAgo(days: number, base: Date = NOW): Date {
  return new Date(base.getTime() - days * DAY_MS);
}

function baseUser(id: string, overrides: Partial<UserRow> = {}): UserRow {
  return {
    id,
    createdAt: isoDaysAgo(30),
    stewardSuspendedUntil: null,
    trustScore: 40,
    trustTier: "SEEDLING",
    accurateVerifications: 0,
    totalVerifications: 0,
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
    status: "PLANTED",
    isAuthentic: false,
    updatedAt: isoDaysAgo(10),
    dateVerified: null,
    archivedAt: null,
    ...overrides,
  };
}

function baseLegacyVote(
  id: string,
  treeId: string,
  verifierId: string,
  overrides: Partial<LegacyVerificationRow> = {},
): LegacyVerificationRow {
  return {
    id,
    treeId,
    verifierId,
    treeIsAuthentic: true,
    additionalInfo: null,
    createdAt: new Date("2026-01-05T00:00:00.000Z"),
    updatedAt: new Date("2026-01-05T00:00:00.000Z"),
    ...overrides,
  };
}

function createMixedSeed(): Seed {
  return {
    users: [
      baseUser("u_a"),
      baseUser("u_b", { createdAt: isoDaysAgo(20) }),
      baseUser("u_v"),
      baseUser("u_c"),
    ],
    trees: [
      baseTree("t_planted", "u_a", {
        status: "PLANTED",
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      }),
      baseTree("t_listed", "u_a", {
        status: "LISTED",
        updatedAt: new Date("2026-01-02T00:00:00.000Z"),
      }),
      baseTree("t_verifying", "u_b", {
        status: "VERIFYING",
        updatedAt: new Date("2026-01-03T00:00:00.000Z"),
      }),
      baseTree("t_auth", "u_a", {
        status: "MATURED",
        isAuthentic: true,
        dateVerified: new Date("2026-02-01T00:00:00.000Z"),
        updatedAt: new Date("2026-02-02T00:00:00.000Z"),
      }),
      baseTree("t_fake", "u_b", {
        status: "MATURED",
        isAuthentic: false,
        dateVerified: null,
        updatedAt: new Date("2026-02-03T00:00:00.000Z"),
      }),
      baseTree("t_verified_pending", "u_a", {
        status: "VERIFIED",
        isAuthentic: true,
        updatedAt: new Date("2026-02-04T00:00:00.000Z"),
      }),
      baseTree("t_c_auth1", "u_c", {
        status: "MATURED",
        isAuthentic: true,
        dateVerified: new Date("2026-02-05T00:00:00.000Z"),
        updatedAt: new Date("2026-02-06T00:00:00.000Z"),
      }),
      baseTree("t_c_auth2", "u_c", {
        status: "MATURED",
        isAuthentic: true,
        dateVerified: null,
        updatedAt: new Date("2026-02-07T00:00:00.000Z"),
      }),
    ],
    verifications: [
      baseLegacyVote("lv_listed", "t_listed", "u_v", {
        treeIsAuthentic: true,
        additionalInfo: "listed look",
        createdAt: new Date("2026-01-03T00:00:00.000Z"),
      }),
      baseLegacyVote("lv_verifying", "t_verifying", "u_c", {
        treeIsAuthentic: true,
        additionalInfo: "verifying look",
        createdAt: new Date("2026-01-04T00:00:00.000Z"),
      }),
      baseLegacyVote("lv_auth_v", "t_auth", "u_v", {
        treeIsAuthentic: true,
      }),
      baseLegacyVote("lv_fake_v", "t_fake", "u_v", {
        treeIsAuthentic: false,
      }),
      baseLegacyVote("lv_auth_c", "t_auth", "u_c", {
        treeIsAuthentic: true,
      }),
    ],
  };
}

function milestonesByTree(
  milestones: MilestoneRow[],
): Map<string, MilestoneRow[]> {
  const map = new Map<string, MilestoneRow[]>();
  for (const milestone of milestones) {
    const list = map.get(milestone.treeId) ?? [];
    list.push(milestone);
    map.set(milestone.treeId, list);
  }
  return map;
}

describe("runR1VerificationMigration", () => {
  it("plans all backfills on dry-run without writing anything", async () => {
    const db = createInMemoryR1Db(createMixedSeed());
    const before = db.snapshot();

    const report = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: true, now: NOW },
    );

    expect(db.snapshot()).toEqual(before);
    expect(report.dryRun).toBe(true);
    expect(report.treesScanned).toBe(8);
    expect(report.milestonesCreated).toBe(7);
    expect(report.milestonesSkipped).toBe(1);
    expect(report.legacyVerificationsCopied).toBe(2);
    expect(report.pendingDrainSkipped).toBe(1);
    expect(report.warnings.join("\n")).toContain("t_verified_pending");
    expect(report.usersUpdated).toBe(4);
  });

  it("backfills mixed legacy fixtures idempotently and preserves prior votes", async () => {
    const db = createInMemoryR1Db(createMixedSeed());

    const first = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(first.dryRun).toBe(false);
    expect(first.treesScanned).toBe(8);
    expect(first.milestonesCreated).toBe(7);
    expect(first.milestonesSkipped).toBe(1);
    expect(first.legacyVerificationsCopied).toBe(2);
    expect(first.legacyVerificationsSkipped).toBe(0);
    expect(first.pendingDrainSkipped).toBe(1);
    expect(first.usersUpdated).toBe(4);
    expect(first.warnings.join("\n")).toContain("t_verified_pending");

    // Exactly one milestone per migrated Tree, with exact single rows.
    expect(db.milestones).toHaveLength(7);
    const byTree = milestonesByTree(db.milestones);
    for (const [, list] of byTree) {
      expect(list).toHaveLength(1);
      expect(list[0].stage).toBe("PLANTING");
    }

    expect(byTree.get("t_planted")?.[0]).toMatchObject({
      status: "AWAITING_EVIDENCE",
      legacyGrandfathered: false,
      openedLocalAt: null,
      verifiedAt: null,
    });

    expect(byTree.get("t_listed")?.[0]).toMatchObject({
      status: "OPEN_LOCAL",
      legacyGrandfathered: false,
      openedLocalAt: new Date("2026-01-02T00:00:00.000Z"),
    });
    expect(byTree.get("t_verifying")?.[0]).toMatchObject({
      status: "OPEN_LOCAL",
      legacyGrandfathered: false,
      openedLocalAt: new Date("2026-01-03T00:00:00.000Z"),
    });

    expect(byTree.get("t_auth")?.[0]).toMatchObject({
      status: "VERIFIED_AUTHENTIC",
      legacyGrandfathered: true,
      verifiedAt: new Date("2026-02-01T00:00:00.000Z"),
    });
    expect(byTree.get("t_fake")?.[0]).toMatchObject({
      status: "VERIFIED_FAKE",
      legacyGrandfathered: false,
      verifiedAt: new Date("2026-02-03T00:00:00.000Z"),
    });
    expect(byTree.get("t_c_auth1")?.[0]).toMatchObject({
      status: "VERIFIED_AUTHENTIC",
      legacyGrandfathered: true,
      verifiedAt: new Date("2026-02-05T00:00:00.000Z"),
    });
    expect(byTree.get("t_c_auth2")?.[0]).toMatchObject({
      status: "VERIFIED_AUTHENTIC",
      legacyGrandfathered: true,
      verifiedAt: new Date("2026-02-07T00:00:00.000Z"),
    });
    expect(byTree.get("t_verified_pending")).toBeUndefined();

    // legacyGrandfathered is true ONLY for MATURED authentic Trees.
    for (const milestone of db.milestones) {
      const tree = db.trees.find((row) => row.id === milestone.treeId);
      const expected =
        tree?.status === "MATURED" && tree.isAuthentic === true;
      expect(milestone.legacyGrandfathered, milestone.treeId).toBe(expected);
    }

    // Legacy votes carry into MilestoneVerification with LOCAL_PHYSICAL + stake 3.
    expect(db.milestoneVerifications).toHaveLength(2);
    const listedMilestoneId = byTree.get("t_listed")?.[0].id;
    const verifyingMilestoneId = byTree.get("t_verifying")?.[0].id;
    const copiedListed = db.milestoneVerifications.find(
      (vote) => vote.milestoneId === listedMilestoneId,
    );
    const copiedVerifying = db.milestoneVerifications.find(
      (vote) => vote.milestoneId === verifyingMilestoneId,
    );
    expect(copiedListed).toMatchObject({
      verifierId: "u_v",
      channel: "LOCAL_PHYSICAL",
      stakeDebited: 3,
      treeIsAuthentic: true,
      additionalInfo: "listed look",
      rewardSettled: false,
      createdAt: new Date("2026-01-03T00:00:00.000Z"),
    });
    expect(copiedVerifying).toMatchObject({
      verifierId: "u_c",
      channel: "LOCAL_PHYSICAL",
      stakeDebited: 3,
      treeIsAuthentic: true,
      additionalInfo: "verifying look",
      rewardSettled: false,
      createdAt: new Date("2026-01-04T00:00:00.000Z"),
    });

    // Trust seeding: clamp(40 + verifiedPlanted*4 + accurateVerifications*2 - fakePlanted*15, 20, 85)
    const users = new Map(db.users.map((user) => [user.id, user]));
    expect(users.get("u_a")).toMatchObject({
      trustScore: 44,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
    });
    expect(users.get("u_b")).toMatchObject({
      trustScore: 25,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
    });
    expect(users.get("u_v")).toMatchObject({
      trustScore: 44,
      trustTier: "SEEDLING",
      accurateVerifications: 2,
      totalVerifications: 2,
    });
    expect(users.get("u_c")).toMatchObject({
      trustScore: 50,
      trustTier: "PLANTER",
      accurateVerifications: 1,
      totalVerifications: 1,
    });

    // Re-running on the same fixtures is 100% idempotent.
    const beforeRepeat = db.snapshot();
    const second = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: new Date(NOW.getTime() + 60_000) },
    );

    expect(db.snapshot()).toEqual(beforeRepeat);
    expect(db.milestones).toHaveLength(7);
    expect(db.milestoneVerifications).toHaveLength(2);
    expect(second.milestonesCreated).toBe(0);
    expect(second.milestonesSkipped).toBe(8);
    expect(second.legacyVerificationsCopied).toBe(0);
    expect(second.legacyVerificationsSkipped).toBe(2);
    expect(second.usersUpdated).toBe(0);
    expect(second.usersSkipped).toBe(4);
  });

  it("clamps seeded trust scores to 20..85 and computes trust tiers", async () => {
    const highTrees = Array.from({ length: 12 }, (_, index) =>
      baseTree(`hi_${index}`, "u_high", {
        status: "MATURED",
        isAuthentic: true,
        dateVerified: isoDaysAgo(40),
        updatedAt: isoDaysAgo(40),
      }),
    );
    const lowTrees = Array.from({ length: 3 }, (_, index) =>
      baseTree(`low_${index}`, "u_low", {
        status: "MATURED",
        isAuthentic: false,
        updatedAt: isoDaysAgo(40),
      }),
    );
    const db = createInMemoryR1Db({
      users: [
        baseUser("u_high", { createdAt: isoDaysAgo(60) }),
        baseUser("u_low", { createdAt: isoDaysAgo(60) }),
      ],
      trees: [...highTrees, ...lowTrees],
      verifications: [],
    });

    const report = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(report.milestonesCreated).toBe(15);
    const users = new Map(db.users.map((user) => [user.id, user]));
    expect(users.get("u_high")).toMatchObject({
      trustScore: 85,
      trustTier: "STEWARD",
      accurateVerifications: 0,
      totalVerifications: 0,
    });
    expect(users.get("u_low")).toMatchObject({
      trustScore: 20,
      trustTier: "RESTRICTED",
    });
  });

  it("skips archived trees when creating milestones", async () => {
    const db = createInMemoryR1Db({
      users: [baseUser("u_1")],
      trees: [
        baseTree("archived_auth", "u_1", {
          status: "MATURED",
          isAuthentic: true,
          archivedAt: isoDaysAgo(1),
        }),
        baseTree("active_listed", "u_1", { status: "LISTED" }),
      ],
      verifications: [],
    });

    const report = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );

    expect(report.treesScanned).toBe(1);
    expect(report.milestonesCreated).toBe(1);
    expect(db.milestones.map((row) => row.treeId)).toEqual(["active_listed"]);
  });

  it("links legacy planter media to the PLANTING milestone idempotently in dry-run and apply", async () => {
    const seed = {
      users: [baseUser("u_1")],
      trees: [
        baseTree("t_listed", "u_1", {
          status: "LISTED",
          updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        }),
      ],
      verifications: [],
      media: [
        {
          id: "m-legacy-1",
          treeId: "t_listed",
          treeVerificationId: null,
          milestoneId: null,
        },
        {
          id: "m-verification",
          treeId: "t_listed",
          treeVerificationId: "tv-1",
          milestoneId: null,
        },
        {
          id: "m-legacy-2",
          treeId: "t_listed",
          treeVerificationId: null,
          milestoneId: null,
        },
      ],
    };
    const dryDb = createInMemoryR1Db(seed);
    const dryReport = await runR1VerificationMigration(
      dryDb as unknown as R1MigrationDb,
      { dryRun: true, now: NOW },
    );
    expect(dryReport.mediaLinked).toBe(2);
    expect(dryDb.mediaRows.every((row) => row.milestoneId === null)).toBe(true);

    const db = createInMemoryR1Db(seed);
    const first = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );
    expect(first.mediaLinked).toBe(2);
    const listedMilestone = db.milestones.find(
      (row) => row.treeId === "t_listed",
    );
    expect(listedMilestone?.id).toBeDefined();
    const mediaById = new Map(db.mediaRows.map((row) => [row.id, row]));
    expect(mediaById.get("m-legacy-1")?.milestoneId).toBe(listedMilestone?.id);
    expect(mediaById.get("m-legacy-2")?.milestoneId).toBe(listedMilestone?.id);
    expect(mediaById.get("m-verification")?.milestoneId).toBeNull();

    const beforeRepeat = db.snapshot();
    const second = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: false, now: new Date(NOW.getTime() + 60_000) },
    );
    expect(second.mediaLinked).toBe(0);
    expect(db.snapshot()).toEqual(beforeRepeat);
  });

  it("treats ESTABLISHED trees as already-migrated without an unsupported warning", async () => {
    const db = createInMemoryR1Db({
      users: [baseUser("u_1")],
      trees: [
        baseTree("t_established", "u_1", {
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: isoDaysAgo(90),
        }),
      ],
      verifications: [],
    });
    const report = await runR1VerificationMigration(
      db as unknown as R1MigrationDb,
      { dryRun: true, now: NOW },
    );
    expect(report.treesScanned).toBe(1);
    expect(report.milestonesSkipped).toBe(1);
    expect(report.warnings.join("\n")).not.toContain("t_established");
    expect(report.warnings.join("\n")).not.toContain("no R1 milestone");
  });

  it("excludes VERIFYING-tree votes from totalVerifications", async () => {
    const db = createInMemoryR1Db({
      users: [baseUser("u_v"), baseUser("u_listed_only")],
      trees: [
        baseTree("t_verifying", "u_1", { status: "VERIFYING" }),
        baseTree("t_matured", "u_1", {
          status: "MATURED",
          isAuthentic: true,
          dateVerified: isoDaysAgo(20),
        }),
      ],
      verifications: [
        baseLegacyVote("lv_verifying", "t_verifying", "u_v"),
        baseLegacyVote("lv_matured", "t_matured", "u_v"),
        baseLegacyVote("lv_listed_only", "t_verifying", "u_listed_only"),
      ],
    });
    await runR1VerificationMigration(db as unknown as R1MigrationDb, {
      dryRun: false,
      now: NOW,
    });
    const users = new Map(db.users.map((user) => [user.id, user]));
    expect(users.get("u_v")).toMatchObject({
      totalVerifications: 1,
      accurateVerifications: 1,
    });
    expect(users.get("u_listed_only")).toMatchObject({
      totalVerifications: 0,
      accurateVerifications: 0,
    });
  });

  it("skips trust re-seeding for higher v2 counters and live v2 rows unless forced", async () => {
    const higherSeed = {
      users: [
        baseUser("u_v2", {
          totalVerifications: 7,
          accurateVerifications: 6,
          trustScore: 91,
          trustTier: "GUARDIAN",
        }),
      ],
      trees: [baseTree("t_matured", "u_1", {
        status: "MATURED",
        isAuthentic: true,
      })],
      verifications: [baseLegacyVote("lv_1", "t_matured", "u_v2")],
    };
    const guardedDb = createInMemoryR1Db(higherSeed);
    const guarded = await runR1VerificationMigration(
      guardedDb as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );
    expect(guarded.usersUpdated).toBe(0);
    expect(guarded.usersSkipped).toBe(1);
    expect(guardedDb.users[0]).toMatchObject({
      totalVerifications: 7,
      accurateVerifications: 6,
      trustScore: 91,
      trustTier: "GUARDIAN",
    });

    const forcedDb = createInMemoryR1Db(higherSeed);
    const forced = await runR1VerificationMigration(
      forcedDb as unknown as R1MigrationDb,
      { dryRun: false, now: NOW, forceReseedTrust: true },
    );
    expect(forced.usersUpdated).toBe(1);
    expect(forcedDb.users[0]).toMatchObject({
      totalVerifications: 1,
      accurateVerifications: 1,
    });

    const liveSeed = {
      users: [baseUser("u_1"), baseUser("u_2")],
      trees: [baseTree("t_listed", "u_1", { status: "LISTED" })],
      verifications: [],
    };
    const liveDb = createInMemoryR1Db(liveSeed);
    liveDb.juryAssignments.push({ id: "jury-live" });
    const skipped = await runR1VerificationMigration(
      liveDb as unknown as R1MigrationDb,
      { dryRun: false, now: NOW },
    );
    expect(skipped.usersUpdated).toBe(0);
    expect(skipped.usersSkipped).toBe(2);
    expect(skipped.warnings.join("\n")).toContain("Skipped trust re-seeding");

    const forcedLiveDb = createInMemoryR1Db(liveSeed);
    forcedLiveDb.juryAssignments.push({ id: "jury-live" });
    const forcedLive = await runR1VerificationMigration(
      forcedLiveDb as unknown as R1MigrationDb,
      { dryRun: false, now: NOW, forceReseedTrust: true },
    );
    expect(forcedLive.warnings.join("\n")).not.toContain(
      "Skipped trust re-seeding",
    );
    expect(forcedLive.usersSkipped + forcedLive.usersUpdated).toBe(2);
  });
});

describe("parseR1MigrationArgs", () => {
  it("defaults to dry-run and only allows writes with explicit --apply", () => {
    expect(parseR1MigrationArgs([])).toEqual({
      dryRun: true,
      help: false,
      forceReseedTrust: false,
    });
    expect(parseR1MigrationArgs(["--dry-run"])).toEqual({
      dryRun: true,
      help: false,
      forceReseedTrust: false,
    });
    expect(parseR1MigrationArgs(["--apply"])).toEqual({
      dryRun: false,
      help: false,
      forceReseedTrust: false,
    });
    expect(parseR1MigrationArgs(["--apply", "--force-reseed-trust"])).toEqual(
      {
        dryRun: false,
        help: false,
        forceReseedTrust: true,
      },
    );
    expect(parseR1MigrationArgs(["--apply", "--dry-run"])).toBeNull();
    expect(parseR1MigrationArgs(["--unknown"])).toBeNull();
    expect(parseR1MigrationArgs(["--help"])).toEqual({
      dryRun: true,
      help: true,
      forceReseedTrust: false,
    });
  });
});
