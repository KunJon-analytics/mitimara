// CUTOVER-ONLY GENESIS MIGRATION — run once during the Release 2 cutover before
// live epoch settlement traffic. Idempotent: repeat runs create zero duplicate
// epochs, zero duplicate shares, and zero user updates.
import { pathToFileURL } from "node:url";

import { addDays } from "date-fns";

import { STARTER_POINTS, epochEconomyConfig } from "@/config/rules";
import { computePoolBudgetPi } from "@/lib/epochs/rules";
import { EPOCH_GENESIS_SOURCE_ID } from "@/lib/epochs/types";
import type {
  EpochPool,
  EpochShareSource,
  EpochShareStatus,
  EpochStatus,
} from "@/generated/prisma/enums";
import {
  policingRewardPot,
  referralRewardPot,
  treeRewardPot,
} from "@/lib/pots/constants";

const GENESIS_EPOCH_NUMBER = 1;
const GENESIS_SHARE_POINTS_PER_STEP = 3;
const GENESIS_MAX_SHARES = 100;
const EPOCH_POOL_NAMES: Readonly<Record<EpochPool, string>> = {
  WORK: treeRewardPot.name as string,
  POLICING: policingRewardPot.name as string,
  REFERRAL: referralRewardPot.name as string,
};

export type R2MigrationOptions = Readonly<{
  dryRun: boolean;
  now?: Date;
}>;

export type R2MigrationReport = Readonly<{
  dryRun: boolean;
  epochNumber: number;
  epochsCreated: number;
  epochId: string | null;
  epochExisted: boolean;
  budgets: Readonly<Record<EpochPool, number>>;
  usersScanned: number;
  usersActive: number;
  sharesCreated: number;
  sharesSkipped: number;
  usersUpdated: number;
  referralsBackfilled: number;
  warnings: string[];
}>;

type MigrationPot = Readonly<{
  name: string;
  balance: number;
}>;

type MigrationUser = Readonly<{
  id: string;
  points: number;
  referrer: string | null;
  referralActivatedAt: Date | null;
}>;

type MigrationTree = Readonly<{
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  archivedAt: Date | null;
}>;

type MigrationTreeVerification = Readonly<{
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
}>;

type MigrationMilestoneVerification = Readonly<{
  verifierId: string;
  treeIsAuthentic: boolean;
  rewardSettled: boolean;
  milestone: Readonly<{ status: string }> | null;
}>;

export type R2MigrationDb = Readonly<{
  pot: {
    findMany(args: unknown): Promise<unknown>;
  };
  user: {
    findMany(args: unknown): Promise<unknown>;
    update(args: unknown): Promise<unknown>;
  };
  tree: {
    findMany(args: unknown): Promise<unknown>;
  };
  treeVerification: {
    findMany(args: unknown): Promise<unknown>;
  };
  milestoneVerification: {
    findMany(args: unknown): Promise<unknown>;
  };
  rewardEpoch: {
    findUnique(args: unknown): Promise<unknown>;
    create(args: unknown): Promise<unknown>;
  };
  epochShare: {
    findMany(args: unknown): Promise<unknown>;
    create(args: unknown): Promise<unknown>;
  };
}>;

function toDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function incrementCount(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function isVerifiedAuthenticTree(tree: MigrationTree): boolean {
  return (
    tree.archivedAt === null &&
    tree.isAuthentic === true &&
    (tree.status === "ESTABLISHED" || tree.status === "MATURED")
  );
}

function isAccurateMilestoneVerification(
  verification: MigrationMilestoneVerification,
): boolean {
  if (verification.rewardSettled !== true || !verification.milestone) {
    return false;
  }
  const status = verification.milestone.status;
  if (status === "VERIFIED_AUTHENTIC") {
    return verification.treeIsAuthentic === true;
  }
  if (status === "VERIFIED_FAKE") {
    return verification.treeIsAuthentic === false;
  }
  return false;
}

export async function runR2EpochMigration(
  db: R2MigrationDb,
  options: R2MigrationOptions,
): Promise<R2MigrationReport> {
  const dryRun = options.dryRun === true;
  const now = options.now ? toDate(options.now) : new Date();
  const endsAt = addDays(now, epochEconomyConfig.epochDurationDays);

  const warnings: string[] = [];
  const potRows = (await db.pot.findMany({
    where: {
      name: { in: Object.values(EPOCH_POOL_NAMES) },
      isOpen: true,
    },
    select: { name: true, balance: true },
  })) as MigrationPot[];
  const balanceByName = new Map(
    potRows.map((row) => [row.name, row.balance]),
  );
  const budgets: Record<EpochPool, number> = { WORK: 0, POLICING: 0, REFERRAL: 0 };
  for (const pool of Object.keys(EPOCH_POOL_NAMES) as EpochPool[]) {
    const potName = EPOCH_POOL_NAMES[pool];
    if (!balanceByName.has(potName)) {
      warnings.push(`Open Pot "${potName}" not found; ${pool} budget set to 0.`);
    }
    budgets[pool] = computePoolBudgetPi(balanceByName.get(potName) ?? 0);
  }

  const existingEpoch = (await db.rewardEpoch.findUnique({
    where: { epochNumber: GENESIS_EPOCH_NUMBER },
    select: { id: true },
  })) as { id: string } | null;

  let epochId = existingEpoch?.id ?? null;
  let epochsCreated = 0;
  if (!existingEpoch) {
    epochsCreated = 1;
    if (!dryRun) {
      const created = (await db.rewardEpoch.create({
        data: {
          epochNumber: GENESIS_EPOCH_NUMBER,
          status: "OPEN" satisfies EpochStatus,
          startsAt: now,
          endsAt,
          workBudgetPi: budgets.WORK,
          policingBudgetPi: budgets.POLICING,
          referralBudgetPi: budgets.REFERRAL,
        },
        select: { id: true },
      })) as { id: string };
      epochId = created.id;
    }
  }

  const [
    users,
    trees,
    legacyVerifications,
    milestoneVerifications,
    existingGenesisShares,
  ] = (await Promise.all([
    db.user.findMany({
      select: {
        id: true,
        points: true,
        referrer: true,
        referralActivatedAt: true,
      },
    }),
    db.tree.findMany({
      select: {
        id: true,
        planterId: true,
        status: true,
        isAuthentic: true,
        archivedAt: true,
      },
    }),
    db.treeVerification.findMany({
      select: {
        id: true,
        treeId: true,
        verifierId: true,
        treeIsAuthentic: true,
      },
    }),
    db.milestoneVerification.findMany({
      select: {
        verifierId: true,
        treeIsAuthentic: true,
        rewardSettled: true,
        milestone: { select: { status: true } },
      },
    }),
    db.epochShare.findMany({
      where: {
        pool: "WORK",
        sourceType: "GENESIS_MIGRATION",
        sourceId: EPOCH_GENESIS_SOURCE_ID,
      },
      select: { userId: true },
    }),
  ])) as [
    MigrationUser[],
    MigrationTree[],
    MigrationTreeVerification[],
    MigrationMilestoneVerification[],
    ReadonlyArray<{ userId: string }>,
  ];

  const treesById = new Map(trees.map((tree) => [tree.id, tree]));
  const verifiedAuthenticTreesByUser = new Map<string, number>();
  for (const tree of trees) {
    if (isVerifiedAuthenticTree(tree)) {
      incrementCount(verifiedAuthenticTreesByUser, tree.planterId);
    }
  }

  const accurateLegacyVerificationsByUser = new Map<string, number>();
  for (const verification of legacyVerifications) {
    const tree = treesById.get(verification.treeId);
    if (
      tree &&
      tree.status === "MATURED" &&
      tree.isAuthentic === verification.treeIsAuthentic
    ) {
      incrementCount(
        accurateLegacyVerificationsByUser,
        verification.verifierId,
      );
    }
  }

  const accurateMilestoneVerificationsByUser = new Map<string, number>();
  for (const verification of milestoneVerifications) {
    if (isAccurateMilestoneVerification(verification)) {
      incrementCount(
        accurateMilestoneVerificationsByUser,
        verification.verifierId,
      );
    }
  }

  const existingGenesisUsers = new Set(
    existingGenesisShares.map((share) => share.userId),
  );

  let usersActive = 0;
  let sharesCreated = 0;
  let sharesSkipped = 0;
  let usersUpdated = 0;
  let referralsBackfilled = 0;

  for (const user of users) {
    const verifiedTrees = verifiedAuthenticTreesByUser.get(user.id) ?? 0;
    const hasVerifiedActivity =
      verifiedTrees > 0 ||
      (accurateLegacyVerificationsByUser.get(user.id) ?? 0) > 0 ||
      (accurateMilestoneVerificationsByUser.get(user.id) ?? 0) > 0;
    const points = Number.isFinite(user.points) ? user.points : 0;

    let shares = 0;
    if (points > STARTER_POINTS && hasVerifiedActivity) {
      shares = Math.min(
        GENESIS_MAX_SHARES,
        Math.floor(
          (points - STARTER_POINTS) / GENESIS_SHARE_POINTS_PER_STEP,
        ),
      );
    }

    if (shares > 0) {
      usersActive += 1;
      if (existingGenesisUsers.has(user.id)) {
        sharesSkipped += 1;
      } else {
        sharesCreated += 1;
        existingGenesisUsers.add(user.id);
        if (!dryRun) {
          if (!epochId) {
            throw new Error("Genesis epoch id is missing during share insert");
          }
          await db.epochShare.create({
            data: {
              epochId,
              userId: user.id,
              pool: "WORK" satisfies EpochPool,
              sourceType: "GENESIS_MIGRATION" satisfies EpochShareSource,
              sourceId: EPOCH_GENESIS_SOURCE_ID,
              shares,
              status: "ACTIVE" satisfies EpochShareStatus,
            },
            select: { id: true },
          });
        }
      }
    }

    const referrer = user.referrer?.trim() ?? "";
    if (
      verifiedTrees > 0 &&
      referrer.length > 0 &&
      user.referralActivatedAt === null
    ) {
      referralsBackfilled += 1;
      usersUpdated += 1;
      if (!dryRun) {
        await db.user.update({
          where: { id: user.id },
          data: { referralActivatedAt: now },
          select: { id: true },
        });
      }
    }
  }

  return {
    dryRun,
    epochNumber: GENESIS_EPOCH_NUMBER,
    epochsCreated,
    epochId,
    epochExisted: existingEpoch !== null,
    budgets,
    usersScanned: users.length,
    usersActive,
    sharesCreated,
    sharesSkipped,
    usersUpdated,
    referralsBackfilled,
    warnings,
  };
}

export type ParsedR2MigrationArgs = Readonly<{
  dryRun: boolean;
  help: boolean;
}>;

export function parseR2MigrationArgs(
  argv: readonly string[],
): ParsedR2MigrationArgs | null {
  let dryRun = true;
  let sawApply = false;
  let sawDryRun = false;
  let help = false;

  for (const arg of argv) {
    if (arg === "--apply") {
      sawApply = true;
      dryRun = false;
    } else if (arg === "--dry-run") {
      sawDryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else {
      return null;
    }
  }

  if (sawApply && sawDryRun) {
    return null;
  }

  return { dryRun, help };
}

const USAGE = `Usage: pnpm exec tsx scripts/migrate-r2-epochs.ts [--dry-run | --apply]

Creates RewardEpoch #1 with 25% pot budgets, mints one-time GENESIS_MIGRATION
EpochShare credits (up to 100 shares per active legacy User), and backfills
referralActivatedAt for already-verified referred Users.

  --dry-run  Plan and print the report without writing (default).
  --apply    Write the Genesis migration to the configured database.
  --help     Show this message.
`;

async function main(): Promise<number> {
  const parsed = parseR2MigrationArgs(process.argv.slice(2));
  if (!parsed) {
    console.error("Invalid arguments.");
    console.error(USAGE);
    return 1;
  }
  if (parsed.help) {
    console.log(USAGE);
    return 0;
  }

  const { prisma } = await import("@/lib/prisma");
  try {
    const report = await runR2EpochMigration(
      prisma as unknown as R2MigrationDb,
      {
        dryRun: parsed.dryRun,
        now: new Date(),
      },
    );
    console.log(JSON.stringify(report, null, 2));
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  process.argv[1].length > 0 &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  main()
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      console.error("R2 epoch migration failed:", error);
      process.exitCode = 1;
    });
}
