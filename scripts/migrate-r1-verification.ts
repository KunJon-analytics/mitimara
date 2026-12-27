// CUTOVER-ONLY BACKFILL — run once during the R1 cutover before live v2 traffic.
// Do NOT re-run trust seeding after v2 verification traffic starts; use
// --force-reseed-trust only if you intentionally need to overwrite v2 trust state.
import { pathToFileURL } from "node:url";

import { computeTrustTier } from "@/lib/trees/rules/trust";
import type {
  MilestoneStage,
  MilestoneStatus,
  TreeStatus,
  TrustTier,
} from "@/generated/prisma/enums";

const R1_LEGACY_VERIFICATION_STAKE = 3;
const R1_TRUST_SCORE_MIN = 20;
const R1_TRUST_SCORE_MAX = 85;
const R1_TRUST_SCORE_BASE = 40;
const R1_TRUST_VERIFIED_PLANTED_BONUS = 4;
const R1_TRUST_ACCURATE_VERIFICATION_BONUS = 2;
const R1_TRUST_FAKE_PLANTED_PENALTY = 15;

export type R1MigrationOptions = Readonly<{
  dryRun: boolean;
  now?: Date;
  forceReseedTrust?: boolean;
}>;

export type R1MigrationReport = Readonly<{
  dryRun: boolean;
  treesScanned: number;
  milestonesCreated: number;
  milestonesSkipped: number;
  mediaLinked: number;
  legacyVerificationsCopied: number;
  legacyVerificationsSkipped: number;
  usersScanned: number;
  usersUpdated: number;
  usersSkipped: number;
  pendingDrainSkipped: number;
  warnings: string[];
}>;

type MigrationTree = Readonly<{
  id: string;
  planterId: string;
  status: TreeStatus;
  isAuthentic: boolean;
  updatedAt: Date;
  dateVerified: Date | null;
}>;

type MigrationLegacyVerification = Readonly<{
  id: string;
  treeId: string;
  verifierId: string;
  treeIsAuthentic: boolean;
  additionalInfo: string | null;
  createdAt: Date;
}>;

type MigrationUser = Readonly<{
  id: string;
  createdAt: Date;
  stewardSuspendedUntil: Date | null;
  trustScore: number;
  trustTier: TrustTier;
  accurateVerifications: number;
  totalVerifications: number;
}>;

export type R1MigrationDb = Readonly<{
  tree: {
    findMany(args: unknown): Promise<unknown>;
  };
  treeVerification: {
    findMany(args: unknown): Promise<unknown>;
  };
  user: {
    findMany(args: unknown): Promise<unknown>;
    update(args: unknown): Promise<unknown>;
  };
  treeMilestone: {
    findUnique(args: unknown): Promise<unknown>;
    create(args: unknown): Promise<unknown>;
    count?(args: unknown): Promise<number>;
  };
  milestoneVerification: {
    findUnique(args: unknown): Promise<unknown>;
    create(args: unknown): Promise<unknown>;
  };
  media?: {
    updateMany?(args: unknown): Promise<{ count: number }>;
    count?(args: unknown): Promise<number>;
  };
  juryAssignment?: {
    count(args: unknown): Promise<number>;
  };
}>;

type PlannedMilestone =
  | Readonly<{
      kind: "create";
      status: MilestoneStatus;
      openedLocalAt: Date | null;
      verifiedAt: Date | null;
      legacyGrandfathered: boolean;
    }>
  | Readonly<{
      kind: "skip";
      reason: "pending_drain" | "unsupported" | "already_migrated";
      warning?: string;
    }>;

function toDate(value: Date | string): Date {
  return value instanceof Date ? new Date(value.getTime()) : new Date(value);
}

function planMilestoneForTree(tree: MigrationTree): PlannedMilestone {
  switch (tree.status) {
    case "PLANTED":
      return {
        kind: "create",
        status: "AWAITING_EVIDENCE",
        openedLocalAt: null,
        verifiedAt: null,
        legacyGrandfathered: false,
      };
    case "LISTED":
    case "VERIFYING":
      return {
        kind: "create",
        status: "OPEN_LOCAL",
        openedLocalAt: toDate(tree.updatedAt),
        verifiedAt: null,
        legacyGrandfathered: false,
      };
    case "MATURED": {
      const authenticated = tree.isAuthentic === true;
      return {
        kind: "create",
        status: authenticated ? "VERIFIED_AUTHENTIC" : "VERIFIED_FAKE",
        openedLocalAt: null,
        verifiedAt: tree.dateVerified
          ? toDate(tree.dateVerified)
          : toDate(tree.updatedAt),
        legacyGrandfathered: authenticated,
      };
    }
    case "VERIFIED":
      return {
        kind: "skip",
        reason: "pending_drain",
        warning: `Tree ${tree.id} is VERIFIED and must be drained by legacy verification-completed before R1 cutover; skipped.`,
      };
    case "ESTABLISHED":
      return {
        kind: "skip",
        reason: "already_migrated",
      };
    default:
      return {
        kind: "skip",
        reason: "unsupported",
        warning: `Tree ${tree.id} has status ${tree.status}; no R1 milestone mapping applied.`,
      };
  }
}

function clampSeededTrustScore(raw: number): number {
  return Math.min(
    R1_TRUST_SCORE_MAX,
    Math.max(R1_TRUST_SCORE_MIN, Math.round(raw)),
  );
}

export function seedR1TrustScore(input: Readonly<{
  verifiedPlanted: number;
  accurateVerifications: number;
  fakePlanted: number;
}>): number {
  const verifiedPlanted = Number.isFinite(input.verifiedPlanted)
    ? Math.max(0, input.verifiedPlanted)
    : 0;
  const accurateVerifications = Number.isFinite(input.accurateVerifications)
    ? Math.max(0, input.accurateVerifications)
    : 0;
  const fakePlanted = Number.isFinite(input.fakePlanted)
    ? Math.max(0, input.fakePlanted)
    : 0;

  return clampSeededTrustScore(
    R1_TRUST_SCORE_BASE +
      verifiedPlanted * R1_TRUST_VERIFIED_PLANTED_BONUS +
      accurateVerifications * R1_TRUST_ACCURATE_VERIFICATION_BONUS -
      fakePlanted * R1_TRUST_FAKE_PLANTED_PENALTY,
  );
}

export async function runR1VerificationMigration(
  db: R1MigrationDb,
  options: R1MigrationOptions,
): Promise<R1MigrationReport> {
  const dryRun = options.dryRun === true;
  const forceReseedTrust = options.forceReseedTrust === true;
  const now = options.now ? toDate(options.now) : new Date();

  const trees = (await db.tree.findMany({
    where: { archivedAt: null },
    select: {
      id: true,
      planterId: true,
      status: true,
      isAuthentic: true,
      updatedAt: true,
      dateVerified: true,
    },
  })) as MigrationTree[];

  const legacyVerifications = (await db.treeVerification.findMany({
    select: {
      id: true,
      treeId: true,
      verifierId: true,
      treeIsAuthentic: true,
      additionalInfo: true,
      createdAt: true,
    },
  })) as MigrationLegacyVerification[];

  const users = (await db.user.findMany({
    select: {
      id: true,
      createdAt: true,
      stewardSuspendedUntil: true,
      trustScore: true,
      trustTier: true,
      accurateVerifications: true,
      totalVerifications: true,
    },
  })) as MigrationUser[];

  const report = {
    dryRun,
    treesScanned: trees.length,
    milestonesCreated: 0,
    milestonesSkipped: 0,
    mediaLinked: 0,
    legacyVerificationsCopied: 0,
    legacyVerificationsSkipped: 0,
    usersScanned: users.length,
    usersUpdated: 0,
    usersSkipped: 0,
    pendingDrainSkipped: 0,
    warnings: [] as string[],
  };

  const votesByTree = new Map<string, MigrationLegacyVerification[]>();
  for (const verification of legacyVerifications) {
    const list = votesByTree.get(verification.treeId) ?? [];
    list.push(verification);
    votesByTree.set(verification.treeId, list);
  }

  async function linkLegacyMedia(
    treeId: string,
    milestoneId: string | null,
  ): Promise<void> {
    const where = {
      treeId,
      treeVerificationId: null,
      milestoneId: null,
    };
    if (dryRun) {
      if (db.media?.count) {
        report.mediaLinked += await db.media.count({ where });
      }
      return;
    }
    if (milestoneId === null || !db.media?.updateMany) {
      return;
    }
    const updated = await db.media.updateMany({
      where,
      data: { milestoneId },
    });
    report.mediaLinked += updated.count;
  }

  for (const tree of trees) {
    const plan = planMilestoneForTree(tree);
    if (plan.kind === "skip") {
      report.milestonesSkipped += 1;
      if (plan.reason === "pending_drain") {
        report.pendingDrainSkipped += 1;
      }
      if (plan.warning) {
        report.warnings.push(plan.warning);
      }
      if (plan.reason === "already_migrated") {
        const existingMilestone = (await db.treeMilestone.findUnique({
          where: { treeId_stage: { treeId: tree.id, stage: "PLANTING" } },
          select: { id: true },
        })) as { id: string } | null;
        if (existingMilestone) {
          await linkLegacyMedia(tree.id, existingMilestone.id);
        }
      }
      continue;
    }

    const existingMilestone = (await db.treeMilestone.findUnique({
      where: { treeId_stage: { treeId: tree.id, stage: "PLANTING" } },
      select: { id: true },
    })) as { id: string } | null;

    let milestoneId = existingMilestone?.id ?? null;
    if (existingMilestone) {
      report.milestonesSkipped += 1;
    } else {
      report.milestonesCreated += 1;
      if (!dryRun) {
        const created = (await db.treeMilestone.create({
          data: {
            treeId: tree.id,
            stage: "PLANTING" satisfies MilestoneStage,
            status: plan.status,
            openedLocalAt: plan.openedLocalAt,
            verifiedAt: plan.verifiedAt,
            legacyGrandfathered: plan.legacyGrandfathered,
            createdAt: now,
            updatedAt: now,
          },
          select: { id: true },
        })) as { id: string };
        milestoneId = created.id;
      }
    }

    await linkLegacyMedia(tree.id, milestoneId);

    if (plan.status !== "OPEN_LOCAL") {
      continue;
    }

    const treeVotes = votesByTree.get(tree.id) ?? [];
    for (const vote of treeVotes) {
      if (milestoneId) {
        const existingVerification =
          (await db.milestoneVerification.findUnique({
            where: {
              milestoneId_verifierId: {
                milestoneId,
                verifierId: vote.verifierId,
              },
            },
            select: { id: true },
          })) as { id: string } | null;
        if (existingVerification) {
          report.legacyVerificationsSkipped += 1;
          continue;
        }
      } else if (dryRun) {
        // No milestone exists yet in dry-run mode, so no copied vote can exist.
      }

      report.legacyVerificationsCopied += 1;
      if (!dryRun && milestoneId) {
        await db.milestoneVerification.create({
          data: {
            milestoneId,
            verifierId: vote.verifierId,
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: vote.treeIsAuthentic,
            stakeDebited: R1_LEGACY_VERIFICATION_STAKE,
            additionalInfo: vote.additionalInfo,
            rewardSettled: false,
            createdAt: toDate(vote.createdAt),
            updatedAt: toDate(vote.createdAt),
          },
          select: { id: true },
        });
      }
    }
  }

  const treesById = new Map(trees.map((tree) => [tree.id, tree]));
  const verifiedPlantedByUser = new Map<string, number>();
  const fakePlantedByUser = new Map<string, number>();
  for (const tree of trees) {
    if (
      tree.isAuthentic === true &&
      (tree.status === "MATURED" || tree.status === "ESTABLISHED")
    ) {
      verifiedPlantedByUser.set(
        tree.planterId,
        (verifiedPlantedByUser.get(tree.planterId) ?? 0) + 1,
      );
    }
    if (tree.status === "MATURED" && tree.isAuthentic === false) {
      fakePlantedByUser.set(
        tree.planterId,
        (fakePlantedByUser.get(tree.planterId) ?? 0) + 1,
      );
    }
  }

  const totalVerificationsByUser = new Map<string, number>();
  const accurateVerificationsByUser = new Map<string, number>();
  for (const verification of legacyVerifications) {
    const tree = treesById.get(verification.treeId);
    if (!tree || tree.status !== "MATURED") {
      continue;
    }
    totalVerificationsByUser.set(
      verification.verifierId,
      (totalVerificationsByUser.get(verification.verifierId) ?? 0) + 1,
    );
    if (verification.treeIsAuthentic === tree.isAuthentic) {
      accurateVerificationsByUser.set(
        verification.verifierId,
        (accurateVerificationsByUser.get(verification.verifierId) ?? 0) + 1,
      );
    }
  }

  const liveJuryAssignments = db.juryAssignment?.count
    ? await db.juryAssignment.count({ where: {} })
    : 0;
  const nonPlantingMilestones = db.treeMilestone.count
    ? await db.treeMilestone.count({
        where: { stage: { not: "PLANTING" } },
      })
    : 0;
  const hasLiveV2Rows =
    liveJuryAssignments > 0 || nonPlantingMilestones > 0;

  if (hasLiveV2Rows && !forceReseedTrust) {
    report.usersSkipped += users.length;
    report.warnings.push(
      `Skipped trust re-seeding for ${users.length} users because live v2 rows exist; pass --force-reseed-trust to override.`,
    );
  } else {
    for (const user of users) {
      const verifiedPlanted = verifiedPlantedByUser.get(user.id) ?? 0;
      const fakePlanted = fakePlantedByUser.get(user.id) ?? 0;
      const accurateVerifications =
        accurateVerificationsByUser.get(user.id) ?? 0;
      const totalVerifications = totalVerificationsByUser.get(user.id) ?? 0;

      if (
        !forceReseedTrust &&
        (user.totalVerifications > totalVerifications ||
          user.accurateVerifications > accurateVerifications)
      ) {
        report.usersSkipped += 1;
        continue;
      }

      const trustScore = seedR1TrustScore({
        verifiedPlanted,
        accurateVerifications,
        fakePlanted,
      });
      const trustTier = computeTrustTier({
        trustScore,
        accurateVerifications,
        totalVerifications,
        verifiedTrees: verifiedPlanted,
        accountCreatedAt: toDate(user.createdAt),
        stewardSuspendedUntil: user.stewardSuspendedUntil
          ? toDate(user.stewardSuspendedUntil)
          : null,
        now,
      });

      const unchanged =
        user.trustScore === trustScore &&
        user.trustTier === trustTier &&
        user.accurateVerifications === accurateVerifications &&
        user.totalVerifications === totalVerifications;

      if (unchanged) {
        report.usersSkipped += 1;
        continue;
      }

      report.usersUpdated += 1;
      if (!dryRun) {
        await db.user.update({
          where: { id: user.id },
          data: {
            trustScore,
            trustTier,
            accurateVerifications,
            totalVerifications,
          },
          select: { id: true },
        });
      }
    }
  }

  return report;
}

export type ParsedR1MigrationArgs = Readonly<{
  dryRun: boolean;
  help: boolean;
  forceReseedTrust: boolean;
}>;

export function parseR1MigrationArgs(
  argv: readonly string[],
): ParsedR1MigrationArgs | null {
  let dryRun = true;
  let sawApply = false;
  let sawDryRun = false;
  let help = false;
  let forceReseedTrust = false;

  for (const arg of argv) {
    if (arg === "--apply") {
      sawApply = true;
      dryRun = false;
    } else if (arg === "--dry-run") {
      sawDryRun = true;
    } else if (arg === "--force-reseed-trust") {
      forceReseedTrust = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else {
      return null;
    }
  }

  if (sawApply && sawDryRun) {
    return null;
  }

  return { dryRun, help, forceReseedTrust };
}

const USAGE = `Usage: pnpm exec tsx scripts/migrate-r1-verification.ts [--dry-run | --apply] [--force-reseed-trust]

Backfills MitiMara Release 1 TreeMilestone, MilestoneVerification, and User
trust fields from legacy Tree and TreeVerification rows.

  --dry-run            Plan and print the report without writing (default).
  --apply              Write the backfill to the configured database.
  --force-reseed-trust Override the cutover guard and re-seed trust even when
                       live v2 rows exist or users have higher v2 counters.
  --help               Show this message.
`;

async function main(): Promise<number> {
  const parsed = parseR1MigrationArgs(process.argv.slice(2));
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
    const report = await runR1VerificationMigration(
      prisma as unknown as R1MigrationDb,
      {
        dryRun: parsed.dryRun,
        now: new Date(),
        forceReseedTrust: parsed.forceReseedTrust,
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
      console.error("R1 verification migration failed:", error);
      process.exitCode = 1;
    });
}
